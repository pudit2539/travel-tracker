-- ====================================================================
-- P4 MIGRATION: SECURE INVITE JOIN RPC & RLS HARDENING (idempotent)
-- 1) trip_members INSERT: no more self-insert with arbitrary role
-- 2) join_trip_by_invite_fn(): the ONLY path for outsiders to join (invite code only)
-- 3) DB-level brute-force limiter (works across serverless instances)
-- 4) trips: only owner may change created_by / invite_* columns
-- 5) profiles INSERT: force role='user', is_super_admin=false
-- ====================================================================

-- 1. trip_members INSERT: only trip owner / super admin may insert rows directly
DROP POLICY IF EXISTS "Users can join or add trip members" ON public.trip_members;
DROP POLICY IF EXISTS "Owners can add trip members" ON public.trip_members;
CREATE POLICY "Owners can add trip members"
ON public.trip_members
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_trip_owner_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- 2. Attempt log for invite brute-force limiting (no policies => unreachable from clients)
CREATE TABLE IF NOT EXISTS public.invite_join_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS invite_join_attempts_user_time_idx
  ON public.invite_join_attempts (user_id, attempted_at DESC);
ALTER TABLE public.invite_join_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invite_join_attempts FROM anon, authenticated;

-- 3. Join RPC. Returns jsonb {ok, code, ...} (never raises, so failed attempts are still logged)
CREATE OR REPLACE FUNCTION public.join_trip_by_invite_fn(p_invite_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := upper(btrim(COALESCE(p_invite_code, '')));
  v_trip public.trips%ROWTYPE;
  v_member_role TEXT;
  v_role TEXT;
  v_fail_count INT;
  v_oldest TIMESTAMPTZ;
  c_window CONSTANT INTERVAL := INTERVAL '5 minutes';
  c_max_fail CONSTANT INT := 8;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF length(v_code) < 6 OR length(v_code) > 64 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_code');
  END IF;

  -- keep the log small
  DELETE FROM public.invite_join_attempts
  WHERE user_id = v_uid AND attempted_at < NOW() - c_window;

  SELECT count(*), min(attempted_at) INTO v_fail_count, v_oldest
  FROM public.invite_join_attempts
  WHERE user_id = v_uid AND attempted_at >= NOW() - c_window;

  IF v_fail_count >= c_max_fail THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'rate_limited',
      'retry_after_sec', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_oldest + c_window - NOW())))::INT)
    );
  END IF;

  SELECT * INTO v_trip
  FROM public.trips
  WHERE upper(invite_code) = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.invite_join_attempts (user_id) VALUES (v_uid);
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;

  IF COALESCE(v_trip.invite_enabled, true) = false THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invite_disabled');
  END IF;

  -- never downgrade an existing owner / editor / viewer
  IF v_trip.created_by = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'trip_id', v_trip.id, 'trip_name', v_trip.name, 'role', 'owner', 'already_member', true);
  END IF;

  SELECT tm.role INTO v_member_role
  FROM public.trip_members tm
  WHERE tm.trip_id = v_trip.id AND tm.user_id = v_uid
  LIMIT 1;

  IF v_member_role IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'trip_id', v_trip.id, 'trip_name', v_trip.name, 'role', v_member_role, 'already_member', true);
  END IF;

  v_role := CASE WHEN v_trip.invite_default_role IN ('viewer', 'editor') THEN v_trip.invite_default_role ELSE 'viewer' END;

  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_trip.id, v_uid, v_role);

  RETURN jsonb_build_object('ok', true, 'trip_id', v_trip.id, 'trip_name', v_trip.name, 'role', v_role, 'already_member', false);
END;
$$;

REVOKE ALL ON FUNCTION public.join_trip_by_invite_fn(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_trip_by_invite_fn(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.join_trip_by_invite_fn(TEXT) TO authenticated;

-- 4. trips: owner-only columns guard (+ WITH CHECK on UPDATE policy)
CREATE OR REPLACE FUNCTION public.guard_trip_owner_columns_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- service role / SQL editor (no JWT user) is trusted
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF (
    NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.invite_code IS DISTINCT FROM OLD.invite_code
    OR NEW.invite_enabled IS DISTINCT FROM OLD.invite_enabled
    OR NEW.invite_default_role IS DISTINCT FROM OLD.invite_default_role
  )
  AND NOT (
    public.is_trip_owner_fn(OLD.id)
    OR public.is_current_user_super_admin_fn()
  ) THEN
    RAISE EXCEPTION 'Only the trip owner can change ownership or invite settings'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.invite_default_role IS NOT NULL AND NEW.invite_default_role NOT IN ('viewer', 'editor') THEN
    RAISE EXCEPTION 'invite_default_role must be viewer or editor' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_trip_owner_columns ON public.trips;
CREATE TRIGGER trg_guard_trip_owner_columns
BEFORE UPDATE ON public.trips
FOR EACH ROW
EXECUTE FUNCTION public.guard_trip_owner_columns_fn();

DROP POLICY IF EXISTS "Owners and editors can update trips" ON public.trips;
CREATE POLICY "Owners and editors can update trips"
ON public.trips
FOR UPDATE
TO authenticated
USING (
  public.can_edit_trip_fn(id)
  OR public.is_current_user_super_admin_fn()
)
WITH CHECK (
  public.can_edit_trip_fn(id)
  OR public.is_current_user_super_admin_fn()
);

-- 5. profiles INSERT: role must be 'user', never super admin
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (
  id = auth.uid()
  AND COALESCE(is_super_admin, false) = false
  AND COALESCE(role, 'user') = 'user'
);
