// src/lib/tripMetadata.ts
import { supabase } from '@/lib/supabase';

export interface TripMetadataPayload {
  accommodations?: any[];
  flights?: any[];
  flight?: any;
  splits?: Record<string, string[]>;
  paymentMethods?: Record<string, string>;
  customCategories?: any[];
  categoryBudgets?: Record<string, number>;
  memberBudgets?: Record<string, number>;
  photos?: any[];
  settledTransfers?: Record<string, boolean>;
  fxRate?: number;
  checkedInSpots?: Record<string, boolean>;
  ticketsVault?: any[];
  customPlacePhotos?: Record<string, string>;
  stopMetaMap?: Record<string, any>;
  shoppingBag?: any[];
  trainBookings?: any[];
  sharedFunds?: any[];
  guardianMap?: Record<string, string>;
  livePresence?: Record<string, any>;
  packingChecklist?: any[];
  starredPlaces?: any[];
  deletedEntityIds?: Record<string, number>;
  sharePrivacy?: {
    hideDates?: boolean;
    hideLodging?: boolean;
    hideHotels?: boolean;
    allowPublicReadOnly?: boolean;
    inviteCode?: string;
    inviteEnabled?: boolean;
  };
}

const MAX_INLINE_BASE64_CHARS = 180_000;

function toTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function isCompletedStatus(item: Record<string, any>): boolean {
  return (
    item.status === 'bought' ||
    item.checked === true ||
    item.paymentStatus === 'paid'
  );
}

/**
 * ID-based Smart Merge for concurrent multi-device updates to metadata arrays
 * (shoppingBag, packingChecklist, ticketsVault, accommodations, flights).
 * Prevents Device B from clobbering an item Device A just checked off or updated,
 * while respecting explicit deletions tracked via `deletedIds` or intentional list removal.
 */
export function mergeMetadataEntityArray<T extends Record<string, any>>(
  existingArr: T[] | undefined,
  incomingArr: T[] | undefined,
  deletedIds?: Record<string, number>
): T[] {
  if (incomingArr === undefined) return existingArr || [];
  if (!Array.isArray(existingArr) || existingArr.length === 0) {
    return incomingArr.filter((it) => !(it?.id && deletedIds?.[String(it.id)]));
  }
  if (incomingArr.length === 0) return [];

  const existingById = new Map<string, T>();
  for (const item of existingArr) {
    if (item && item.id) {
      existingById.set(String(item.id), item);
    }
  }

  const incomingIds = new Set<string>();
  const mergedList: T[] = incomingArr
    .filter((item) => !(item?.id && deletedIds?.[String(item.id)]))
    .map((incomingItem) => {
      if (!incomingItem || !incomingItem.id) return incomingItem;
      const id = String(incomingItem.id);
      incomingIds.add(id);
      const existingItem = existingById.get(id);
      if (!existingItem) return incomingItem;

      const existingTs = toTimestampMs(
        existingItem.updatedAt ?? existingItem.boughtAt ?? existingItem.createdAt
      );
      const incomingTs = toTimestampMs(
        incomingItem.updatedAt ?? incomingItem.boughtAt ?? incomingItem.createdAt
      );

      // If existing remote record has a strictly newer timestamp, keep its newer fields
      if (existingTs > 0 && incomingTs > 0 && existingTs > incomingTs) {
        return { ...incomingItem, ...existingItem };
      }

      // If existing item was already marked completed (bought/checked) with a timestamp
      // and incoming item has NO updatedAt timestamp and is still uncompleted, preserve completed state
      if (
        isCompletedStatus(existingItem) &&
        !isCompletedStatus(incomingItem) &&
        existingTs > 0 &&
        incomingTs === 0
      ) {
        return { ...incomingItem, ...existingItem };
      }

      return { ...existingItem, ...incomingItem };
    });

  // Preserve newly created items on another device that carry an updatedAt/createdAt timestamp
  // and were not explicitly deleted
  for (const existingItem of existingArr) {
    if (!existingItem?.id) continue;
    const id = String(existingItem.id);
    if (incomingIds.has(id) || deletedIds?.[id]) continue;
    const existingTs = toTimestampMs(existingItem.updatedAt ?? existingItem.createdAt);
    if (existingTs > 0 && incomingArr.length >= existingArr.length) {
      mergedList.push(existingItem);
    }
  }

  return mergedList;
}

/**
 * Prevents `__meta_trip_data__` JSON row bloat by stripping oversized raw base64 blobs
 * (>180KB) from cloud metadata arrays while preserving normal URLs, local:// keys, and compact QRs.
 */
export function slimMetadataPayload(payload: TripMetadataPayload): TripMetadataPayload {
  const slimmed: TripMetadataPayload = { ...payload };

  if (Array.isArray(slimmed.ticketsVault)) {
    slimmed.ticketsVault = slimmed.ticketsVault.map((pass) => {
      if (
        pass &&
        typeof pass.qrCodeUrl === 'string' &&
        pass.qrCodeUrl.startsWith('data:image/') &&
        pass.qrCodeUrl.length > MAX_INLINE_BASE64_CHARS
      ) {
        const rest = { ...pass };
        delete rest.qrCodeUrl;
        return { ...rest, hasLargeLocalQr: true };
      }
      return pass;
    });
  }

  if (Array.isArray(slimmed.photos)) {
    slimmed.photos = slimmed.photos.map((photo) => {
      if (
        photo &&
        typeof photo.url === 'string' &&
        photo.url.startsWith('data:image/') &&
        photo.url.length > MAX_INLINE_BASE64_CHARS
      ) {
        return { ...photo, url: '' };
      }
      return photo;
    });
  }

  return slimmed;
}

// In-memory Mutex Queue per tripId to serialize concurrent writes and prevent race conditions
const tripSyncQueues = new Map<string, Promise<any>>();

/**
 * Universal Cloud Synchronizer for Trip Metadata (__meta_trip_data__)
 * Persists all non-relational trip states (splits, payment methods, budgets, vouchers, etc.)
 * safely into Supabase without clobbering each other using atomic queue serialization & ID-based Smart Merge.
 */
export async function syncTripMetadataToSupabase(
  tripId: string,
  updates: Partial<TripMetadataPayload>
): Promise<void> {
  if (!tripId) return;

  const previousTask = tripSyncQueues.get(tripId) || Promise.resolve();

  const currentTask = (async () => {
    try {
      await previousTask;
    } catch {}

    try {
      // Load existing shared settings from dedicated `public.trip_shared_settings` table (P1.1 & P1.5: zero `__meta_trip_data__` ghost rows!)
      const existingSettings = await fetchTripSharedSettingsFromDb(tripId);
      const payload: TripMetadataPayload = existingSettings ? { ...existingSettings } : {};

      const deletedEntityIds = updates.deletedEntityIds
        ? { ...(payload.deletedEntityIds || {}), ...updates.deletedEntityIds }
        : payload.deletedEntityIds;

      // Deep merge updates into payload with granular field & ID-based entity array preserving
      const merged: TripMetadataPayload = slimMetadataPayload({
        ...payload,
        ...updates,
        deletedEntityIds,
        splits: updates.splits ? { ...payload.splits, ...updates.splits } : payload.splits,
        paymentMethods: updates.paymentMethods
          ? { ...payload.paymentMethods, ...updates.paymentMethods }
          : payload.paymentMethods,
        categoryBudgets: updates.categoryBudgets
          ? { ...payload.categoryBudgets, ...updates.categoryBudgets }
          : payload.categoryBudgets,
        memberBudgets: updates.memberBudgets
          ? { ...payload.memberBudgets, ...updates.memberBudgets }
          : payload.memberBudgets,
        settledTransfers: updates.settledTransfers
          ? { ...payload.settledTransfers, ...updates.settledTransfers }
          : payload.settledTransfers,
        checkedInSpots: updates.checkedInSpots
          ? { ...payload.checkedInSpots, ...updates.checkedInSpots }
          : payload.checkedInSpots,
        ticketsVault:
          updates.ticketsVault !== undefined
            ? mergeMetadataEntityArray(payload.ticketsVault, updates.ticketsVault, deletedEntityIds)
            : payload.ticketsVault,
        accommodations:
          updates.accommodations !== undefined
            ? mergeMetadataEntityArray(payload.accommodations, updates.accommodations, deletedEntityIds)
            : payload.accommodations,
        flights:
          updates.flights !== undefined
            ? mergeMetadataEntityArray(payload.flights, updates.flights, deletedEntityIds)
            : payload.flights,
        flight: updates.flight !== undefined ? updates.flight : payload.flight,
        customPlacePhotos:
          updates.customPlacePhotos !== undefined
            ? { ...(payload.customPlacePhotos || {}), ...updates.customPlacePhotos }
            : payload.customPlacePhotos,
        stopMetaMap:
          updates.stopMetaMap !== undefined
            ? { ...(payload.stopMetaMap || {}), ...updates.stopMetaMap }
            : payload.stopMetaMap,
        shoppingBag:
          updates.shoppingBag !== undefined
            ? mergeMetadataEntityArray(payload.shoppingBag, updates.shoppingBag, deletedEntityIds)
            : payload.shoppingBag,
        packingChecklist:
          updates.packingChecklist !== undefined
            ? mergeMetadataEntityArray(payload.packingChecklist, updates.packingChecklist, deletedEntityIds)
            : payload.packingChecklist,
        starredPlaces:
          updates.starredPlaces !== undefined
            ? mergeMetadataEntityArray(payload.starredPlaces, updates.starredPlaces, deletedEntityIds)
            : payload.starredPlaces,
        trainBookings:
          updates.trainBookings !== undefined
            ? mergeMetadataEntityArray(payload.trainBookings, updates.trainBookings, deletedEntityIds)
            : payload.trainBookings,
        sharedFunds:
          updates.sharedFunds !== undefined ? updates.sharedFunds : payload.sharedFunds,
        guardianMap:
          updates.guardianMap !== undefined
            ? { ...(payload.guardianMap || {}), ...updates.guardianMap }
            : payload.guardianMap,
        livePresence:
          updates.livePresence !== undefined
            ? { ...(payload.livePresence || {}), ...updates.livePresence }
            : payload.livePresence,
        sharePrivacy:
          updates.sharePrivacy !== undefined
            ? { ...(payload.sharePrivacy || {}), ...updates.sharePrivacy }
            : payload.sharePrivacy,
      });

      const sharedTable = supabase.from('trip_shared_settings') as any;
      if (sharedTable && typeof sharedTable.upsert === 'function') {
        const fullPayload = {
          trip_id: tripId,
          expense_splits: merged.splits || {},
          payment_methods: merged.paymentMethods || {},
          settled_transfers: merged.settledTransfers || {},
          custom_categories: merged.customCategories || [],
          category_budgets: merged.categoryBudgets || {},
          member_budgets: merged.memberBudgets || {},
          accommodations: merged.accommodations || [],
          flights: merged.flights || [],
          starred_places: merged.starredPlaces || [],
          tickets_vault: merged.ticketsVault || [],
          packing_checklist: merged.packingChecklist || [],
          shopping_bag: merged.shoppingBag || [],
          share_privacy: merged.sharePrivacy || {},
          custom_place_photos: merged.customPlacePhotos || {},
          photos: merged.photos || [],
          checked_in_spots: merged.checkedInSpots || {},
          stop_meta_map: merged.stopMetaMap || {},
          train_bookings: merged.trainBookings || [],
          shared_funds: merged.sharedFunds || [],
          guardian_map: merged.guardianMap || {},
          deleted_entity_ids: merged.deletedEntityIds || {},
          fx_rate: merged.fxRate ?? null,
          updated_at: new Date().toISOString(),
        };

        const { error: upsertErr } = await sharedTable.upsert(fullPayload, { onConflict: 'trip_id' });
        if (upsertErr) {
          // Fallback to base P1.1 columns if P1.5 columns have not been applied yet
          await sharedTable.upsert(
            {
              trip_id: tripId,
              expense_splits: merged.splits || {},
              payment_methods: merged.paymentMethods || {},
              settled_transfers: merged.settledTransfers || {},
              custom_categories: merged.customCategories || [],
              category_budgets: merged.categoryBudgets || {},
              member_budgets: merged.memberBudgets || {},
              accommodations: merged.accommodations || [],
              flights: merged.flights || [],
              starred_places: merged.starredPlaces || [],
              tickets_vault: merged.ticketsVault || [],
              packing_checklist: merged.packingChecklist || [],
              shopping_bag: merged.shoppingBag || [],
              share_privacy: merged.sharePrivacy || {},
              fx_rate: merged.fxRate ?? null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'trip_id' }
          );
        }
      }
    } catch (err) {
      console.warn('Cloud metadata sync warning:', err);
    }
  })();

  tripSyncQueues.set(tripId, currentTask);
  return currentTask;
}

export async function fetchTripSharedSettingsFromDb(tripId: string): Promise<Partial<TripMetadataPayload> | null> {
  if (!tripId) return null;
  try {
    const sharedTable = supabase.from('trip_shared_settings') as any;
    if (!sharedTable || typeof sharedTable.select !== 'function') return null;
    const sel = sharedTable.select('*').eq('trip_id', tripId);
    const { data, error } = typeof sel.maybeSingle === 'function' ? await sel.maybeSingle() : await sel;
    if (error || !data) return null;
    return {
      splits: data.expense_splits || undefined,
      paymentMethods: data.payment_methods || undefined,
      settledTransfers: data.settled_transfers || undefined,
      customCategories: Array.isArray(data.custom_categories) && data.custom_categories.length > 0 ? data.custom_categories : undefined,
      categoryBudgets: data.category_budgets || undefined,
      memberBudgets: data.member_budgets || undefined,
      accommodations: Array.isArray(data.accommodations) && data.accommodations.length > 0 ? data.accommodations : undefined,
      flights: Array.isArray(data.flights) && data.flights.length > 0 ? data.flights : undefined,
      starredPlaces: Array.isArray(data.starred_places) ? data.starred_places : undefined,
      ticketsVault: Array.isArray(data.tickets_vault) && data.tickets_vault.length > 0 ? data.tickets_vault : undefined,
      packingChecklist: Array.isArray(data.packing_checklist) && data.packing_checklist.length > 0 ? data.packing_checklist : undefined,
      shoppingBag: Array.isArray(data.shopping_bag) && data.shopping_bag.length > 0 ? data.shopping_bag : undefined,
      sharePrivacy: data.share_privacy || undefined,
      customPlacePhotos: data.custom_place_photos || undefined,
      photos: Array.isArray(data.photos) && data.photos.length > 0 ? data.photos : undefined,
      checkedInSpots: data.checked_in_spots || undefined,
      stopMetaMap: data.stop_meta_map || undefined,
      trainBookings: Array.isArray(data.train_bookings) && data.train_bookings.length > 0 ? data.train_bookings : undefined,
      sharedFunds: Array.isArray(data.shared_funds) && data.shared_funds.length > 0 ? data.shared_funds : undefined,
      guardianMap: data.guardian_map || undefined,
      deletedEntityIds: data.deleted_entity_ids || undefined,
      fxRate: data.fx_rate ? Number(data.fx_rate) : undefined,
    };
  } catch {
    return null;
  }
}
