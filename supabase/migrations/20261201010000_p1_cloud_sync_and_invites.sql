-- ====================================================================
-- P1.1 & P1.2 MIGRATION: CENTRALIZED TRIP SHARED SETTINGS, CRYPTO INVITES & 3-TIER RBAC
-- Eliminates localStorage split-brain across devices and enforces owner/editor/viewer RLS
-- ====================================================================

-- 1. Add cryptographic invite columns to public.trips
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS invite_enabled BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS invite_default_role TEXT DEFAULT 'viewer',
  ADD COLUMN IF NOT EXISTS invite_updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Add multi-device split, payment_method, and historical FX columns to public.expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(12, 6),
  ADD COLUMN IF NOT EXISTS split_members JSONB DEFAULT '[]'::jsonb;

-- 3. Create centralized public.trip_shared_settings table for group budgets, splits, settlements, stays & stars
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
  fx_rate NUMERIC(12, 6),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.trip_shared_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view shared settings" ON public.trip_shared_settings;
CREATE POLICY "Trip members can view shared settings"
ON public.trip_shared_settings
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.trip_shared_settings.trip_id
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

DROP POLICY IF EXISTS "Owners and editors can upsert shared settings" ON public.trip_shared_settings;
CREATE POLICY "Owners and editors can upsert shared settings"
ON public.trip_shared_settings
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.trip_shared_settings.trip_id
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
    WHERE public.trips.id = public.trip_shared_settings.trip_id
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

-- 4. Enforce strict 3-tier RBAC (owner / editor / viewer) on expenses
-- Viewers can SELECT expenses, but ONLY owner / editor can INSERT / UPDATE / DELETE
DROP POLICY IF EXISTS "Members can insert expenses" ON public.expenses;
CREATE POLICY "Members can insert expenses"
ON public.expenses
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.expenses.trip_id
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

DROP POLICY IF EXISTS "Members can update expenses" ON public.expenses;
CREATE POLICY "Members can update expenses"
ON public.expenses
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.expenses.trip_id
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

DROP POLICY IF EXISTS "Members can delete expenses" ON public.expenses;
CREATE POLICY "Members can delete expenses"
ON public.expenses
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.trips
    WHERE public.trips.id = public.expenses.trip_id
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

REVOKE ALL ON public.trip_shared_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trip_shared_settings TO authenticated, service_role;
