// src/lib/starredPlaces.ts
import { syncTripMetadataToSupabase } from '@/lib/tripMetadata';

export type StarredPlaceKind = 'place' | 'food';

export interface StarredPlaceItem {
  id: string;
  name: string;
  kind: StarredPlaceKind;
  city?: string;
  note?: string;
  mapsUrl?: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_PREFIX = 'travel_tracker_starred_places_v1_';
export const STARRED_PLACES_UPDATED_EVENT = 'travel_tracker_starred_places_updated';

export function getStarredPlaces(tripId?: string): StarredPlaceItem[] {
  if (typeof window === 'undefined' || !tripId) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tripId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStarredPlaces(
  tripId: string | undefined,
  items: StarredPlaceItem[],
  options?: { skipRemoteSync?: boolean; deletedId?: string }
): StarredPlaceItem[] {
  if (!tripId) return items;
  if (typeof window !== 'undefined') {
    try {
      const key = `${STORAGE_PREFIX}${tripId}`;
      const serialized = JSON.stringify(items);
      if (localStorage.getItem(key) !== serialized) {
        localStorage.setItem(key, serialized);
      }
      window.dispatchEvent(new CustomEvent(STARRED_PLACES_UPDATED_EVENT, { detail: { tripId } }));
    } catch {}
  }
  if (!options?.skipRemoteSync) {
    void syncTripMetadataToSupabase(tripId, {
      starredPlaces: items,
      ...(options?.deletedId ? { deletedEntityIds: { [options.deletedId]: Date.now() } } : {}),
    });
  }
  return items;
}

export function isPlaceStarred(tripId: string | undefined, name: string): boolean {
  if (!tripId || !name) return false;
  const target = name.trim().toLowerCase();
  return getStarredPlaces(tripId).some((p) => p.name.trim().toLowerCase() === target);
}

export function toggleStarredPlace(
  tripId: string | undefined,
  input: {
    name: string;
    kind?: StarredPlaceKind;
    city?: string;
    note?: string;
    mapsUrl?: string;
  }
): { starred: boolean; items: StarredPlaceItem[] } {
  if (!tripId || !input.name.trim()) return { starred: false, items: [] };
  const current = getStarredPlaces(tripId);
  const cleanName = input.name.trim();
  const existing = current.find((p) => p.name.trim().toLowerCase() === cleanName.toLowerCase());

  if (existing) {
    const next = current.filter((p) => p.id !== existing.id);
    saveStarredPlaces(tripId, next, { deletedId: existing.id });
    return { starred: false, items: next };
  }

  const now = Date.now();
  const created: StarredPlaceItem = {
    id: `star-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    kind: input.kind || 'place',
    city: input.city?.trim() || undefined,
    note: input.note?.trim() || undefined,
    mapsUrl:
      input.mapsUrl?.trim() ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${cleanName} ${input.city || 'Japan'}`.trim()
      )}`,
    createdAt: now,
    updatedAt: now,
  };
  const next = [created, ...current];
  saveStarredPlaces(tripId, next);
  return { starred: true, items: next };
}

export function removeStarredPlace(tripId: string | undefined, id: string): StarredPlaceItem[] {
  if (!tripId) return [];
  const current = getStarredPlaces(tripId);
  const next = current.filter((p) => p.id !== id);
  return saveStarredPlaces(tripId, next, { deletedId: id });
}

export function hydrateStarredPlacesFromSupabase(tripId: string, remoteItems: unknown): boolean {
  if (typeof window === 'undefined' || !tripId || !Array.isArray(remoteItems)) return false;
  try {
    const key = `${STORAGE_PREFIX}${tripId}`;
    const serialized = JSON.stringify(remoteItems);
    if (localStorage.getItem(key) === serialized) return false;
    localStorage.setItem(key, serialized);
    window.dispatchEvent(new CustomEvent(STARRED_PLACES_UPDATED_EVENT, { detail: { tripId } }));
    return true;
  } catch {
    return false;
  }
}

export function subscribeStarredPlaces(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener(STARRED_PLACES_UPDATED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(STARRED_PLACES_UPDATED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export const KANSAI_SEIKO_WATCH_STARS: Array<{
  name: string;
  kind: StarredPlaceKind;
  city: string;
  note: string;
  mapsUrl: string;
}> = [
  {
    name: 'Big Moon Kyoto',
    kind: 'place',
    city: 'Kyoto (Karasuma / Nishiki)',
    note: 'มือสอง/วินเทจ 300+ เรือน (Seiko/Citizen, Tax-Free) • แนะนำใส่วันที่ 7 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Big+Moon+Kyoto+Karasuma',
  },
  {
    name: 'Teramachi & Shinkyogoku + KUOE Kyoto',
    kind: 'place',
    city: 'Kyoto (Shijo-Kawaramachi)',
    note: 'วินเทจในตรอก Teramachi + ร้าน KUOE เกียวโต (ใกล้ 2nd STREET) • แนะ 7 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=KUOE+Kyoto+Teramachi',
  },
  {
    name: 'Yodobashi Camera Multimedia Kyoto (โซนนาฬิกา)',
    kind: 'place',
    city: 'Kyoto (Kyoto Station)',
    note: 'Seiko 5 Sports SBSA มือหนึ่ง (Tax-Free + คูปอง 5-7%) • แนะ 5-6 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Yodobashi+Camera+Multimedia+Kyoto',
  },
  {
    name: 'FreeMarket BB Garage (BB Amemura) & TOKIA Shinsaibashi',
    kind: 'place',
    city: 'Osaka (Shinsaibashi / Amemura)',
    note: 'Seiko วินเทจยุค 70s-90s & มือหนึ่งลดราคา ≤ ¥45,000 • แนะ 9 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=TOKIA+Shinsaibashi+Osaka',
  },
  {
    name: 'Bic Camera Namba (ชั้น 2 Watch Floor)',
    kind: 'place',
    city: 'Osaka (Namba)',
    note: 'Seiko 5 Sports JDM SBSA มือหนึ่ง Tax-Free + คูปอง • ทางผ่าน Den Den Town 11 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Bic+Camera+Namba+Osaka',
  },
  {
    name: 'WatchColle Umeda & Yodobashi Umeda (2F)',
    kind: 'place',
    city: 'Osaka (Umeda)',
    note: 'WatchColle มือสอง/วินเทจ (Osaka Ekimae Daiichi 1F) + Yodobashi มือหนึ่ง • แนะ 12 ธ.ค.',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=WatchColle+Osaka+Ekimae+Daiichi',
  },
];

export function ensureKansaiSeikoWatchStars(tripId: string | undefined): StarredPlaceItem[] {
  if (typeof window === 'undefined' || !tripId) return [];
  const seedKey = `travel_tracker_seiko_watch_stars_v1_${tripId}`;
  try {
    if (localStorage.getItem(seedKey) === '1') {
      return getStarredPlaces(tripId);
    }
  } catch {}

  const current = getStarredPlaces(tripId);
  const existingNames = new Set(current.map((p) => p.name.trim().toLowerCase()));
  const now = Date.now();
  const additions: StarredPlaceItem[] = [];

  KANSAI_SEIKO_WATCH_STARS.forEach((shop, idx) => {
    if (!existingNames.has(shop.name.trim().toLowerCase())) {
      additions.push({
        id: `star-seiko-${now}-${idx}`,
        name: shop.name,
        kind: shop.kind,
        city: shop.city,
        note: shop.note,
        mapsUrl: shop.mapsUrl,
        createdAt: now + idx,
        updatedAt: now + idx,
      });
    }
  });

  const next = additions.length > 0 ? [...additions, ...current] : current;
  if (additions.length > 0) {
    saveStarredPlaces(tripId, next);
  }
  try {
    localStorage.setItem(seedKey, '1');
  } catch {}
  return next;
}
