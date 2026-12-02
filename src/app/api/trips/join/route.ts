import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkInviteJoinRateLimit, normalizeInviteCodeInput } from '@/lib/inviteSecurity';

export type JoinRpcResult = {
  ok?: boolean;
  code?: string;
  trip_id?: string;
  trip_name?: string;
  role?: string;
  retry_after_sec?: number;
  already_member?: boolean;
};

/** Maps the `join_trip_by_invite_fn` RPC result to an HTTP response body + status. */
export function mapJoinRpcResult(
  data: JoinRpcResult | null
): { status: number; body: Record<string, unknown>; headers?: Record<string, string> } {
  if (data?.ok && data.trip_id) {
    return {
      status: 200,
      body: {
        success: true,
        tripId: data.trip_id,
        tripName: data.trip_name || 'ทริป',
        role: data.role || 'viewer',
      },
    };
  }
  switch (data?.code) {
    case 'rate_limited': {
      const retry = Math.max(1, Number(data.retry_after_sec) || 60);
      return {
        status: 429,
        headers: { 'Retry-After': String(retry) },
        body: {
          success: false,
          error: `กรอกรหัสเชิญผิดเกินจำนวนครั้งที่กำหนด กรุณารอ ${retry} วินาทีแล้วลองใหม่`,
        },
      };
    }
    case 'invite_disabled':
      return { status: 403, body: { success: false, error: 'เจ้าของทริประงับการเข้าร่วมด้วยรหัสเชิญชั่วคราว' } };
    case 'unauthenticated':
      return { status: 401, body: { success: false, error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' } };
    case 'invalid_code':
      return { status: 400, body: { success: false, error: 'กรุณากรอกรหัสเชิญเข้าร่วมทริปให้ครบถ้วน' } };
    default:
      return {
        status: 404,
        body: { success: false, error: 'ไม่พบทริปจากรหัสเชิญนี้ หรือรหัสเชิญถูกเพิกถอนแล้ว' },
      };
  }
}

export async function POST(req: NextRequest) {
  try {
    // First-line limiter (per instance). The authoritative limiter lives in the DB RPC.
    const clientIp =
      req.headers.get('x-real-ip')?.trim() ||
      req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ||
      'local';
    const rateCheck = checkInviteJoinRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `กรอกรหัสเชิญผิดเกินจำนวนครั้งที่กำหนด กรุณารอ ${rateCheck.retryAfterSec} วินาทีแล้วลองใหม่`,
        },
        { status: 429, headers: { 'Retry-After': String(rateCheck.retryAfterSec) } }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'กรุณาเข้าสู่ระบบก่อนเข้าร่วมทริป' },
        { status: 401 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: userRes, error: authErr } = await userClient.auth.getUser(token);
    if (authErr || !userRes?.user) {
      return NextResponse.json(
        { success: false, error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' },
        { status: 401 }
      );
    }

    let body: { code?: unknown } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const rawCode = normalizeInviteCodeInput(typeof body?.code === 'string' ? body.code : '');
    if (!rawCode || rawCode.length < 6 || rawCode.length > 64) {
      return NextResponse.json(
        { success: false, error: 'กรุณากรอกรหัสเชิญเข้าร่วมทริปให้ครบถ้วน' },
        { status: 400 }
      );
    }

    // Invite code only (trip UUIDs are NOT accepted). All checks happen inside the SECURITY DEFINER RPC.
    const upperCode = rawCode.toUpperCase();
    const { data, error } = await userClient.rpc('join_trip_by_invite_fn', {
      p_invite_code: upperCode,
    });

    if (error) {
      return NextResponse.json(
        { success: false, error: 'ไม่สามารถเข้าร่วมทริปได้ กรุณาลองใหม่อีกครั้ง' },
        { status: 500 }
      );
    }

    const mapped = mapJoinRpcResult(data as JoinRpcResult | null);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  } catch {
    return NextResponse.json(
      { success: false, error: 'เกิดข้อผิดพลาดในการเข้าร่วมทริป' },
      { status: 500 }
    );
  }
}
