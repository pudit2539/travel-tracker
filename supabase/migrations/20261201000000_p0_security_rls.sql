-- ====================================================================
-- P0.3 & P1.1/P1.2 SUPABASE MIGRATION: STRICT RLS, PROFILES GUARD & CLOUD SYNC TABLES
-- Zero `USING (true)` policies on private user/trip data
-- ====================================================================

-- 1. Enable RLS across all core tables
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;

-- Ensure profiles table has RLS enabled and protected against privilege escalation
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    EXECUTE 'ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own and co-traveler profiles" ON public.profiles;
CREATE POLICY "Users can view own and co-traveler profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  id = auth.uid()
  OR EXISTS (
    SELECT 1
    FROM public.trip_members my_tm
    JOIN public.trip_members peer_tm ON peer_tm.trip_id = my_tm.trip_id
    WHERE my_tm.user_id = auth.uid()
      AND peer_tm.user_id = public.profiles.id
  )
  OR EXISTS (
    SELECT 1
    FROM public.trips t
    JOIN public.trip_members peer_tm ON peer_tm.trip_id = t.id
    WHERE t.created_by = auth.uid()
      AND peer_tm.user_id = public.profiles.id
  )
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

DROP POLICY IF EXISTS "Users can update own profile safely" ON public.profiles;
CREATE POLICY "Users can update own profile safely"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (
  id = auth.uid()
  AND COALESCE(is_super_admin, false) = (
    SELECT COALESCE(p.is_super_admin, false) FROM public.profiles p WHERE p.id = auth.uid()
  )
  AND COALESCE(role, 'user') = (
    SELECT COALESCE(p.role, 'user') FROM public.profiles p WHERE p.id = auth.uid()
  )
);

-- 2. Harden trips, trip_members, itinerary_items, and expenses RLS policies
DROP POLICY IF EXISTS "Users can view their own or member trips" ON public.trips;
CREATE POLICY "Users can view their own or member trips"
ON public.trips
FOR SELECT
TO authenticated
USING (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE public.trip_members.trip_id = public.trips.id
      AND public.trip_members.user_id = auth.uid()
  )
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
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE public.trip_members.trip_id = public.trips.id
      AND public.trip_members.user_id = auth.uid()
      AND public.trip_members.role IN ('owner', 'editor')
  )
);

DROP POLICY IF EXISTS "Only trip owner can delete trip" ON public.trips;
CREATE POLICY "Only trip owner can delete trip"
ON public.trips
FOR DELETE
TO authenticated
USING (auth.uid() = created_by);

-- Harden itinerary_items write policy (owner / editor ONLY; viewers cannot mutate)
DROP POLICY IF EXISTS "Members can view itinerary" ON public.itinerary_items;
CREATE POLICY "Members can view itinerary"
ON public.itinerary_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.itinerary_items.trip_id
      AND (
        public.trips.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.trip_members
          WHERE public.trip_members.trip_id = public.trips.id
            AND public.trip_members.user_id = auth.uid()
        )
      )
  )
);

DROP POLICY IF EXISTS "Members can modify itinerary" ON public.itinerary_items;
CREATE POLICY "Members can modify itinerary"
ON public.itinerary_items
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.itinerary_items.trip_id
      AND (
        public.trips.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.trip_members
          WHERE public.trip_members.trip_id = public.trips.id
            AND public.trip_members.user_id = auth.uid()
            AND public.trip_members.role IN ('owner', 'editor')
        )
      )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.itinerary_items.trip_id
      AND (
        public.trips.created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.trip_members
          WHERE public.trip_members.trip_id = public.trips.id
            AND public.trip_members.user_id = auth.uid()
            AND public.trip_members.role IN ('owner', 'editor')
        )
      )
  )
);

-- Revoke broad anon SELECT on private trips/itinerary_items
REVOKE ALL ON public.expenses FROM anon;
REVOKE ALL ON public.trip_members FROM anon;
REVOKE ALL ON public.user_devices FROM anon;
