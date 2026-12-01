-- ====================================================================
-- P0.3 SUPABASE MIGRATION: SELF-HEALING SCHEMA, RECURSION-SAFE RLS & PROFILES GUARD
-- Safe to run multiple times (idempotent)
-- ====================================================================

-- 0. Ensure required tables and columns exist before attaching RLS policies
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  avatar_id TEXT,
  role TEXT DEFAULT 'user',
  is_super_admin BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS avatar_id TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.user_devices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  browser TEXT,
  os TEXT,
  device_type TEXT DEFAULT 'desktop',
  ip_address TEXT,
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, device_id)
);

-- 1. Recursion-safe SECURITY DEFINER helper functions (prevents 42P17 infinite policy recursion)
CREATE OR REPLACE FUNCTION public.is_trip_member_fn(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = p_trip_id AND t.created_by = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.trip_members tm
    WHERE tm.trip_id = p_trip_id AND tm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit_trip_fn(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = p_trip_id AND t.created_by = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.trip_members tm
    WHERE tm.trip_id = p_trip_id
      AND tm.user_id = auth.uid()
      AND tm.role IN ('owner', 'editor')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_owner_fn(p_trip_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = p_trip_id AND t.created_by = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.trip_members tm
    WHERE tm.trip_id = p_trip_id
      AND tm.user_id = auth.uid()
      AND tm.role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.shares_trip_with_me_fn(p_other_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trip_members my_tm
    JOIN public.trip_members peer_tm ON peer_tm.trip_id = my_tm.trip_id
    WHERE my_tm.user_id = auth.uid()
      AND peer_tm.user_id = p_other_uid
  )
  OR EXISTS (
    SELECT 1
    FROM public.trips t
    JOIN public.trip_members peer_tm ON peer_tm.trip_id = t.id
    WHERE t.created_by = auth.uid()
      AND peer_tm.user_id = p_other_uid
  )
  OR EXISTS (
    SELECT 1
    FROM public.trips t
    JOIN public.trip_members my_tm ON my_tm.trip_id = t.id
    WHERE t.created_by = p_other_uid
      AND my_tm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_current_user_super_admin_fn()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT COALESCE(
    (SELECT p.is_super_admin FROM public.profiles p WHERE p.id = auth.uid()),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.get_current_user_profile_role_fn()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT COALESCE(
    (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()),
    'user'
  );
$$;

-- 2. Enable RLS across all core tables
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 3. Profiles RLS (prevents privilege escalation on is_super_admin / role)
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own and co-traveler profiles" ON public.profiles;
CREATE POLICY "Users can view own and co-traveler profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  id = auth.uid()
  OR public.shares_trip_with_me_fn(id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (
  id = auth.uid()
  AND COALESCE(is_super_admin, false) = false
  AND COALESCE(role, 'user') != 'superadmin'
);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile safely" ON public.profiles;
CREATE POLICY "Users can update own profile safely"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (
  id = auth.uid()
  AND COALESCE(is_super_admin, false) = public.is_current_user_super_admin_fn()
  AND COALESCE(role, 'user') = public.get_current_user_profile_role_fn()
);

-- 4. User Devices RLS
DROP POLICY IF EXISTS "Users can manage their own devices" ON public.user_devices;
CREATE POLICY "Users can manage their own devices"
ON public.user_devices
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 5. Trips RLS
DROP POLICY IF EXISTS "Users can view their own or member trips" ON public.trips;
CREATE POLICY "Users can view their own or member trips"
ON public.trips
FOR SELECT
TO authenticated
USING (
  auth.uid() = created_by
  OR public.is_trip_member_fn(id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Users can insert trips" ON public.trips;
CREATE POLICY "Users can insert trips"
ON public.trips
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "Owners and editors can update trips" ON public.trips;
CREATE POLICY "Owners and editors can update trips"
ON public.trips
FOR UPDATE
TO authenticated
USING (
  public.can_edit_trip_fn(id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Only trip owner can delete trip" ON public.trips;
CREATE POLICY "Only trip owner can delete trip"
ON public.trips
FOR DELETE
TO authenticated
USING (
  public.is_trip_owner_fn(id)
  OR public.is_current_user_super_admin_fn()
);

-- 6. Trip Members RLS
DROP POLICY IF EXISTS "Members can view trip members" ON public.trip_members;
CREATE POLICY "Members can view trip members"
ON public.trip_members
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR public.is_trip_member_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Users can join or add trip members" ON public.trip_members;
CREATE POLICY "Users can join or add trip members"
ON public.trip_members
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  OR public.is_trip_owner_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Owners can update member role" ON public.trip_members;
CREATE POLICY "Owners can update member role"
ON public.trip_members
FOR UPDATE
TO authenticated
USING (
  public.is_trip_owner_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Owners can remove members or user can leave" ON public.trip_members;
CREATE POLICY "Owners can remove members or user can leave"
ON public.trip_members
FOR DELETE
TO authenticated
USING (
  user_id = auth.uid()
  OR public.is_trip_owner_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- 7. Itinerary Items RLS (owner / editor ONLY can mutate; viewers read-only)
DROP POLICY IF EXISTS "Members can view itinerary" ON public.itinerary_items;
CREATE POLICY "Members can view itinerary"
ON public.itinerary_items
FOR SELECT
TO authenticated
USING (
  public.is_trip_member_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Members can modify itinerary" ON public.itinerary_items;
CREATE POLICY "Members can modify itinerary"
ON public.itinerary_items
FOR ALL
TO authenticated
USING (
  public.can_edit_trip_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
)
WITH CHECK (
  public.can_edit_trip_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- 8. Expenses SELECT RLS
DROP POLICY IF EXISTS "Members can view expenses" ON public.expenses;
CREATE POLICY "Members can view expenses"
ON public.expenses
FOR SELECT
TO authenticated
USING (
  public.is_trip_member_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- 9. Revoke broad anon access on private tables
REVOKE ALL ON public.expenses FROM anon;
REVOKE ALL ON public.trip_members FROM anon;
REVOKE ALL ON public.user_devices FROM anon;
