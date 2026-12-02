import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rpc = vi.fn();
const getUser = vi.fn();
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser }, rpc, from: vi.fn() }),
}));

import { POST, mapJoinRpcResult } from '@/app/api/trips/join/route';
import { resetInviteRateLimiterForTests } from '@/lib/inviteSecurity';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf-8');

function req(body: unknown, token: string | null = 'tok') {
  return new Request('http://localhost/api/trips/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-real-ip': '1.2.3.4' },
    body: JSON.stringify(body),
  }) as any;
}

describe('POST /api/trips/join (RPC based)', () => {
  beforeEach(() => {
    rpc.mockReset();
    getUser.mockReset();
    resetInviteRateLimiterForTests();
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
  });

  it('rejects missing token with 401', async () => {
    const res = await POST(req({ code: 'ABCD-EFGH' }, null));
    expect(res.status).toBe(401);
  });

  it('rejects too short codes without calling the RPC', async () => {
    const res = await POST(req({ code: 'abc' }));
    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('calls join_trip_by_invite_fn with the uppercased code and never queries by trip UUID', async () => {
    rpc.mockResolvedValue({ data: { ok: true, trip_id: 't1', trip_name: 'Japan', role: 'viewer' }, error: null });
    const res = await POST(req({ code: 'abcd-efgh-jkmn-pqrs' }));
    expect(rpc).toHaveBeenCalledWith('join_trip_by_invite_fn', { p_invite_code: 'ABCD-EFGH-JKMN-PQRS' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, tripId: 't1', role: 'viewer' });
  });

  it('a UUID is just treated as an (unknown) code and returns 404', async () => {
    rpc.mockResolvedValue({ data: { ok: false, code: 'not_found' }, error: null });
    const res = await POST(req({ code: '123e4567-e89b-12d3-a456-426614174000' }));
    expect(res.status).toBe(404);
  });

  it('maps DB rate limit / disabled invite / rpc error', async () => {
    expect(mapJoinRpcResult({ ok: false, code: 'rate_limited', retry_after_sec: 42 })).toMatchObject({
      status: 429,
      headers: { 'Retry-After': '42' },
    });
    expect(mapJoinRpcResult({ ok: false, code: 'invite_disabled' }).status).toBe(403);
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const res = await POST(req({ code: 'ABCD-EFGH' }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('boom');
  });
});

describe('P4 SQL migration hardening', () => {
  const sql = read('supabase/migrations/20261202000000_p4_secure_join_and_rls_hardening.sql');
  const all = read('supabase/RUN_ALL_P0_TO_P3.sql');

  it('closes trip_members self-insert', () => {
    const block = sql.slice(sql.indexOf('CREATE POLICY "Owners can add trip members"'), sql.indexOf('-- 2.'));
    expect(block).toContain('is_trip_owner_fn(trip_id)');
    expect(block).not.toMatch(/user_id\s*=\s*auth\.uid\(\)/);
  });

  it('join RPC is SECURITY DEFINER, pinned search_path, authenticated-only, no owner role', () => {
    expect(sql).toMatch(/FUNCTION public\.join_trip_by_invite_fn[\s\S]*SECURITY DEFINER\s+SET search_path = public/);
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.join_trip_by_invite_fn(TEXT) TO authenticated');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.join_trip_by_invite_fn(TEXT) FROM anon');
    expect(sql).toContain("IN ('viewer', 'editor') THEN v_trip.invite_default_role ELSE 'viewer'");
    expect(sql).toContain('invite_enabled');
    expect(sql).not.toMatch(/p_invite_code::uuid|WHERE id = v_code/);
  });

  it('guards owner-only trip columns and forces profile role=user', () => {
    expect(sql).toContain('NEW.created_by IS DISTINCT FROM OLD.created_by');
    expect(sql).toContain('NEW.invite_code IS DISTINCT FROM OLD.invite_code');
    expect(sql).toContain('NEW.invite_enabled IS DISTINCT FROM OLD.invite_enabled');
    expect(sql).toContain('NEW.invite_default_role IS DISTINCT FROM OLD.invite_default_role');
    expect(sql).toContain("COALESCE(role, 'user') = 'user'");
  });

  it('DB-level brute force limiter exists and is not client reachable', () => {
    expect(sql).toContain('invite_join_attempts');
    expect(sql).toContain('REVOKE ALL ON public.invite_join_attempts FROM anon, authenticated');
  });

  it('RUN_ALL contains P4 and backfills shared settings before deleting ghost rows', () => {
    expect(all).toContain('join_trip_by_invite_fn');
    const ins = all.indexOf('INSERT INTO public.trip_shared_settings (\n        trip_id,');
    const del = all.indexOf("DELETE FROM public.itinerary_items\n  WHERE date_label = '__meta_trip_data__'");
    expect(ins).toBeGreaterThan(-1);
    expect(del).toBeGreaterThan(ins);
    expect(all).not.toContain('Users can join or add trip members" ON public.trip_members\nFOR INSERT\nTO authenticated\nWITH CHECK (\n  user_id = auth.uid()\n  OR public.is_trip_owner_fn(trip_id)\n  OR public.is_current_user_super_admin_fn()\n);\n\nDROP POLICY IF EXISTS "Owners can update');
  });
});
