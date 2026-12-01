-- Phase P3.3: Clean up automated UX review test account & sample trip if present in production DB
-- Safely removes trip "Tokyo Winter 2026" created by ui.review.agent@gmail.com and the review user record

DO $$
DECLARE
  v_review_uid uuid;
BEGIN
  SELECT id INTO v_review_uid
  FROM auth.users
  WHERE lower(email) = 'ui.review.agent@gmail.com'
  LIMIT 1;

  IF v_review_uid IS NOT NULL THEN
    -- Delete child records for test trips owned by ui.review.agent@gmail.com
    DELETE FROM public.itinerary_items
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);

    DELETE FROM public.expenses
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);

    DELETE FROM public.trip_members
    WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid)
       OR user_id = v_review_uid;

    IF to_regclass('public.trip_shared_settings') IS NOT NULL THEN
      DELETE FROM public.trip_shared_settings
      WHERE trip_id IN (SELECT id FROM public.trips WHERE created_by = v_review_uid);
    END IF;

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
