import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkInviteJoinRateLimit, normalizeInviteCodeInput } from '@/lib/inviteSecurity';

export async function POST(req: NextRequest) {
  try {
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      'local';

    const rateCheck = checkInviteJoinRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `กรอกรหัสเชิญผิดเกินจำนวนครั้งที่กำหนด กรุณารอ ${rateCheck.retryAfterSec} วินาทีแล้วลองใหม่`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSec) },
        }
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
    const user = userRes?.user;
    if (authErr || !user) {
      return NextResponse.json(
        { success: false, error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const rawCode = normalizeInviteCodeInput(body?.code || '');
    if (!rawCode || rawCode.length < 6) {
      return NextResponse.json(
        { success: false, error: 'กรุณากรอกรหัสเชิญเข้าร่วมทริปให้ครบถ้วน' },
        { status: 400 }
      );
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCode);

    // Try lookup by cryptographic invite_code first, then fallback to metadata / trip UUID
    let matchedTrip: any = null;
    const upperCode = rawCode.toUpperCase();

    const { data: byInviteCol } = await userClient
      .from('trips')
      .select('id, name, created_by, invite_code, invite_enabled')
      .eq('invite_code', upperCode)
      .maybeSingle();

    if (byInviteCol) {
      matchedTrip = byInviteCol;
    } else if (isUuid) {
      const { data: byId } = await userClient
        .from('trips')
        .select('id, name, created_by, invite_code, invite_enabled')
        .eq('id', rawCode)
        .maybeSingle();
      if (byId) {
        matchedTrip = byId;
      }
    }

    if (!matchedTrip) {
      return NextResponse.json(
        { success: false, error: 'ไม่พบทริปจากรหัสเชิญนี้ หรือรหัสเชิญถูกเพิกถอนแล้ว' },
        { status: 404 }
      );
    }

    if (matchedTrip.invite_enabled === false) {
      return NextResponse.json(
        { success: false, error: 'เจ้าของทริประงับการเข้าร่วมด้วยรหัสเชิญชั่วคราว' },
        { status: 403 }
      );
    }

    // Also inspect __meta_trip_data__ sharePrivacy for revoked/rotated invite token
    const { data: metaRow } = await userClient
      .from('itinerary_items')
      .select('backup_plan')
      .eq('trip_id', matchedTrip.id)
      .eq('date_label', '__meta_trip_data__')
      .maybeSingle();

    if (metaRow?.backup_plan) {
      try {
        const meta = JSON.parse(metaRow.backup_plan);
        const sp = meta?.sharePrivacy;
        if (sp?.inviteEnabled === false) {
          return NextResponse.json(
            { success: false, error: 'รหัสเชิญของทริปนี้ถูกเพิกถอนแล้ว' },
            { status: 403 }
          );
        }
        if (sp?.inviteCode && !isUuid && String(sp.inviteCode).toUpperCase() !== upperCode) {
          return NextResponse.json(
            { success: false, error: 'รหัสเชิญนี้หมดอายุหรือถูกรีเซ็ตใหม่แล้ว' },
            { status: 403 }
          );
        }
      } catch {}
    }

    // Check existing membership so we never downgrade an existing owner/editor
    const { data: existingMember } = await userClient
      .from('trip_members')
      .select('id, role')
      .eq('trip_id', matchedTrip.id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!existingMember && matchedTrip.created_by !== user.id) {
      const { error: insertErr } = await userClient.from('trip_members').insert([
        {
          trip_id: matchedTrip.id,
          user_id: user.id,
          role: 'viewer',
        },
      ]);
      if (insertErr) {
        return NextResponse.json(
          { success: false, error: 'ไม่สามารถเข้าร่วมทริปได้: ' + insertErr.message },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      tripId: matchedTrip.id,
      tripName: matchedTrip.name || 'ทริป',
      role: existingMember?.role || (matchedTrip.created_by === user.id ? 'owner' : 'viewer'),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'เกิดข้อผิดพลาดในการเข้าร่วมทริป' },
      { status: 500 }
    );
  }
}
