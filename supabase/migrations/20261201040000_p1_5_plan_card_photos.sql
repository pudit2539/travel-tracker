-- ====================================================================
-- P1.5 MIGRATION: DEDICATED IMAGE COLUMNS ON ITINERARY_ITEMS & TRIPS
-- + AUTOMATIC MIGRATION & REMOVAL OF LEGACY `__meta_trip_data__` GHOST ROWS
-- ====================================================================

-- 1. Add dedicated photo columns to public.itinerary_items and public.trips
ALTER TABLE public.itinerary_items
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_source TEXT,
  ADD COLUMN IF NOT EXISTS image_attribution TEXT;

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS cover_image TEXT,
  ADD COLUMN IF NOT EXISTS cover_source TEXT,
  ADD COLUMN IF NOT EXISTS cover_attribution TEXT;

-- 2. Ensure public.trip_shared_settings holds all non-relational shared maps cleanly
ALTER TABLE public.trip_shared_settings
  ADD COLUMN IF NOT EXISTS custom_place_photos JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS photos JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS checked_in_spots JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS stop_meta_map JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS train_bookings JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shared_funds JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS guardian_map JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deleted_entity_ids JSONB DEFAULT '{}'::jsonb;

-- 3. Automatically migrate legacy `__meta_trip_data__` ghost rows into `trip_shared_settings`
--    and populate `itinerary_items.image_url` from any saved `customPlacePhotos`, then delete ghost rows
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

      -- Upsert shared settings from legacy ghost row if not yet migrated
      INSERT INTO public.trip_shared_settings (
        trip_id,
        expense_splits,
        payment_methods,
        settled_transfers,
        custom_categories,
        category_budgets,
        member_budgets,
        accommodations,
        flights,
        starred_places,
        tickets_vault,
        packing_checklist,
        shopping_bag,
        share_privacy,
        custom_place_photos,
        photos,
        checked_in_spots,
        stop_meta_map,
        train_bookings,
        shared_funds,
        guardian_map,
        fx_rate,
        updated_at
      )
      VALUES (
        r.trip_id,
        COALESCE(v_json->'splits', '{}'::jsonb),
        COALESCE(v_json->'paymentMethods', '{}'::jsonb),
        COALESCE(v_json->'settledTransfers', '{}'::jsonb),
        COALESCE(v_json->'customCategories', '[]'::jsonb),
        COALESCE(v_json->'categoryBudgets', '{}'::jsonb),
        COALESCE(v_json->'memberBudgets', '{}'::jsonb),
        COALESCE(v_json->'accommodations', '[]'::jsonb),
        COALESCE(v_json->'flights', '[]'::jsonb),
        COALESCE(v_json->'starredPlaces', '[]'::jsonb),
        COALESCE(v_json->'ticketsVault', '[]'::jsonb),
        COALESCE(v_json->'packingChecklist', '[]'::jsonb),
        COALESCE(v_json->'shoppingBag', '[]'::jsonb),
        COALESCE(v_json->'sharePrivacy', '{}'::jsonb),
        v_photos,
        COALESCE(v_json->'photos', '[]'::jsonb),
        COALESCE(v_json->'checkedInSpots', '{}'::jsonb),
        COALESCE(v_json->'stopMetaMap', '{}'::jsonb),
        COALESCE(v_json->'trainBookings', '[]'::jsonb),
        COALESCE(v_json->'sharedFunds', '[]'::jsonb),
        COALESCE(v_json->'guardianMap', '{}'::jsonb),
        CASE WHEN jsonb_typeof(v_json->'fxRate') = 'number' THEN (v_json->>'fxRate')::numeric ELSE NULL END,
        NOW()
      )
      ON CONFLICT (trip_id) DO UPDATE SET
        custom_place_photos = COALESCE(public.trip_shared_settings.custom_place_photos, '{}'::jsonb) || EXCLUDED.custom_place_photos,
        checked_in_spots = COALESCE(public.trip_shared_settings.checked_in_spots, '{}'::jsonb) || EXCLUDED.checked_in_spots,
        stop_meta_map = COALESCE(public.trip_shared_settings.stop_meta_map, '{}'::jsonb) || EXCLUDED.stop_meta_map;

      -- Copy item-level and place-level custom photos onto real `itinerary_items.image_url` columns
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
      -- Skip malformed JSON safely
      NULL;
    END;
  END LOOP;

  -- Remove all legacy `__meta_trip_data__` ghost rows from `itinerary_items`
  DELETE FROM public.itinerary_items
  WHERE date_label = '__meta_trip_data__';
END $$;
