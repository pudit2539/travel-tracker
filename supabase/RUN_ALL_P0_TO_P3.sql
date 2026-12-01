-- ====================================================================
-- ALL-IN-ONE SUPABASE MIGRATION (P0 -> P1 -> P2 -> P3)
-- วิธีใช้: คัดลอกไฟล์นี้ทั้งหมดไปวางใน Supabase SQL Editor แล้วกด Run ครั้งเดียวจบ
-- รองรับการรันซ้ำได้ปลอดภัย (Idempotent) ไม่ทำให้ข้อมูลทริปเดิมหาย
-- ====================================================================

-- ==================== PART 1 (P0.3): PROFILES, DEVICES & RECURSION-SAFE RLS ====================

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

ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "Users can manage their own devices" ON public.user_devices;
CREATE POLICY "Users can manage their own devices"
ON public.user_devices
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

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

DROP POLICY IF EXISTS "Members can view expenses" ON public.expenses;
CREATE POLICY "Members can view expenses"
ON public.expenses
FOR SELECT
TO authenticated
USING (
  public.is_trip_member_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- ==================== PART 2 (P1.1 & P1.2): CLOUD SYNC TABLE, INVITES & 3-TIER RBAC ====================

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS invite_enabled BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS invite_default_role TEXT DEFAULT 'viewer',
  ADD COLUMN IF NOT EXISTS invite_updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS cover_image TEXT,
  ADD COLUMN IF NOT EXISTS cover_source TEXT,
  ADD COLUMN IF NOT EXISTS cover_attribution TEXT;

ALTER TABLE public.itinerary_items
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_source TEXT,
  ADD COLUMN IF NOT EXISTS image_attribution TEXT;

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(12, 6),
  ADD COLUMN IF NOT EXISTS split_members JSONB DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.trip_shared_settings (
  trip_id UUID PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
  expense_splits JSONB DEFAULT '{}'::jsonb,
  payment_methods JSONB DEFAULT '{}'::jsonb,
  settled_transfers JSONB DEFAULT '{}'::jsonb,
  custom_categories JSONB DEFAULT '[]'::jsonb,
  category_budgets JSONB DEFAULT '{}'::jsonb,
  member_budgets JSONB DEFAULT '{}'::jsonb,
  accommodations JSONB DEFAULT '[]'::jsonb,
  flights JSONB DEFAULT '[]'::jsonb,
  starred_places JSONB DEFAULT '[]'::jsonb,
  tickets_vault JSONB DEFAULT '[]'::jsonb,
  packing_checklist JSONB DEFAULT '[]'::jsonb,
  shopping_bag JSONB DEFAULT '[]'::jsonb,
  share_privacy JSONB DEFAULT '{}'::jsonb,
  custom_place_photos JSONB DEFAULT '{}'::jsonb,
  photos JSONB DEFAULT '[]'::jsonb,
  checked_in_spots JSONB DEFAULT '{}'::jsonb,
  stop_meta_map JSONB DEFAULT '{}'::jsonb,
  train_bookings JSONB DEFAULT '[]'::jsonb,
  shared_funds JSONB DEFAULT '[]'::jsonb,
  guardian_map JSONB DEFAULT '{}'::jsonb,
  deleted_entity_ids JSONB DEFAULT '{}'::jsonb,
  fx_rate NUMERIC(12, 6),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.trip_shared_settings
  ADD COLUMN IF NOT EXISTS custom_place_photos JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS photos JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS checked_in_spots JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS stop_meta_map JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS train_bookings JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shared_funds JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS guardian_map JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deleted_entity_ids JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.trip_shared_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view shared settings" ON public.trip_shared_settings;
CREATE POLICY "Trip members can view shared settings"
ON public.trip_shared_settings
FOR SELECT
TO authenticated
USING (
  public.is_trip_member_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Owners and editors can upsert shared settings" ON public.trip_shared_settings;
CREATE POLICY "Owners and editors can upsert shared settings"
ON public.trip_shared_settings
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

DROP POLICY IF EXISTS "Members can insert expenses" ON public.expenses;
DROP POLICY IF EXISTS "Members can manage expenses" ON public.expenses;
CREATE POLICY "Members can insert expenses"
ON public.expenses
FOR INSERT
TO authenticated
WITH CHECK (
  public.can_edit_trip_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Members can update expenses" ON public.expenses;
CREATE POLICY "Members can update expenses"
ON public.expenses
FOR UPDATE
TO authenticated
USING (
  public.can_edit_trip_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

DROP POLICY IF EXISTS "Members can delete expenses" ON public.expenses;
CREATE POLICY "Members can delete expenses"
ON public.expenses
FOR DELETE
TO authenticated
USING (
  public.can_edit_trip_fn(trip_id)
  OR public.is_current_user_super_admin_fn()
);

-- ==================== PART 3 (P2.2): DECIMAL PRECISION FOR CURRENCY ====================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'trips' AND column_name = 'total_budget'
  ) THEN
    ALTER TABLE public.trips
      ALTER COLUMN total_budget TYPE NUMERIC(12, 2) USING ROUND(COALESCE(total_budget, 0)::numeric, 2);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'amount'
  ) THEN
    ALTER TABLE public.expenses
      ALTER COLUMN amount TYPE NUMERIC(12, 2) USING ROUND(COALESCE(amount, 0)::numeric, 2);
  END IF;
END $$;

-- ==================== PART 3.5 (P1.5): MIGRATE & PURGE LEGACY `__meta_trip_data__` GHOST ROWS ====================

DO $$
DECLARE
  r RECORD;
  v_json JSONB;
  v_photos JSONB;
BEGIN
  FOR r IN
    SELECT id, trip_id, backup_plan
    FROM public.itinerary_items
    WHERE date_label = '__meta_trip_data__'
      AND backup_plan IS NOT NULL
  LOOP
    BEGIN
      v_json := r.backup_plan::jsonb;
      v_photos := COALESCE(v_json->'customPlacePhotos', '{}'::jsonb);

      IF jsonb_typeof(v_photos) = 'object' THEN
        UPDATE public.itinerary_items it
        SET
          image_url = COALESCE(
            v_photos->>('item:' || it.id::text),
            v_photos->>('place:' || lower(trim(it.main_place)))
          ),
          image_source = 'custom',
          image_attribution = 'รูปที่คุณเลือกเอง'
        WHERE it.trip_id = r.trip_id
          AND it.date_label IS DISTINCT FROM '__meta_trip_data__'
          AND it.image_url IS NULL
          AND (
            v_photos ? ('item:' || it.id::text)
            OR (it.main_place IS NOT NULL AND v_photos ? ('place:' || lower(trim(it.main_place))))
          );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  DELETE FROM public.itinerary_items
  WHERE date_label = '__meta_trip_data__';
END $$;

-- ==================== PART 4: GRANTS & REVIEW TEST ACCOUNT CLEANUP ====================

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
REVOKE ALL ON public.expenses FROM anon;
REVOKE ALL ON public.trip_members FROM anon;
REVOKE ALL ON public.user_devices FROM anon;
REVOKE ALL ON public.trip_shared_settings FROM anon;

DO $$
DECLARE
  v_review_uid uuid;
BEGIN
  SELECT id INTO v_review_uid
  FROM auth.users
  WHERE lower(email) = 'ui.review.agent@gmail.com'
  LIMIT 1;

  IF v_review_uid IS NOT NULL THEN
    DELETE FROM public.itinerary_items
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);

    DELETE FROM public.expenses
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);

    DELETE FROM public.trip_members
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid)
       OR user_id = v_review_uid;

    DELETE FROM public.trip_shared_settings
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);

    DELETE FROM public.trips
    WHERE created_by = v_review_uid;

    DELETE FROM public.user_devices
    WHERE user_id = v_review_uid;

    DELETE FROM public.profiles
    WHERE id = v_review_uid;

    DELETE FROM auth.users
    WHERE id = v_review_uid;
  END IF;
END $$;
