// src/lib/kansaiSeikoSeed.ts
import { supabase } from '@/lib/supabase';
import { ensureKansaiSeikoWatchStars } from '@/lib/starredPlaces';

const PLAN_SEED_PREFIX = 'travel_tracker_seiko_watch_plan_v1_';

function findDayLabel(
  itinerary: any[],
  patterns: RegExp[],
  fallbackTextPatterns?: RegExp[]
): string | null {
  for (const item of itinerary) {
    const label = String(item?.date_label || '').trim();
    if (!label || label === '__meta_trip_data__') continue;
    if (patterns.some((rx) => rx.test(label))) {
      return label;
    }
  }
  if (fallbackTextPatterns) {
    for (const item of itinerary) {
      const label = String(item?.date_label || '').trim();
      const hay = `${item?.main_place || ''} ${item?.city || ''}`;
      if (!label || label === '__meta_trip_data__') continue;
      if (fallbackTextPatterns.some((rx) => rx.test(hay))) {
        return label;
      }
    }
  }
  return null;
}

export function buildKansaiSeikoPlanAdditions(itinerary: any[]): Array<{
  date_label: string;
  time_slot: string;
  city: string;
  main_place: string;
  main_place_links: string[];
  food_recommendation: string;
  food_links: string[];
  transport_info: string;
  backup_plan: string;
  backup_links: string[];
  sort_order: number;
  matchTokens: string[];
}> {
  if (!Array.isArray(itinerary) || itinerary.length === 0) return [];

  const day7 = findDayLabel(
    itinerary,
    [/0?7[-/\s]?dec/i, /7\s*ธ\.?\s*ค\.?/],
    [/2nd\s*street/i, /byodoin/i, /uji/i, /kawaramachi/i]
  );
  const day9 = findDayLabel(
    itinerary,
    [/0?9[-/\s]?dec/i, /9\s*ธ\.?\s*ค\.?/],
    [/fushimi\s*inari/i, /osaka\s*castle/i, /quintessa/i]
  );
  const day11 = findDayLabel(
    itinerary,
    [/11[-/\s]?dec/i, /11\s*ธ\.?\s*ค\.?/],
    [/den\s*den\s*town/i, /tsuruhashi/i, /nara/i]
  );
  const day12 = findDayLabel(
    itinerary,
    [/12[-/\s]?dec/i, /12\s*ธ\.?\s*ค\.?/],
    [/kobe/i, /yodobashi.*umeda/i]
  );

  const candidates: Array<{
    date_label: string | null;
    time_slot: string;
    city: string;
    main_place: string;
    main_place_links: string[];
    food_recommendation: string;
    food_links: string[];
    transport_info: string;
    backup_plan: string;
    backup_links: string[];
    matchTokens: string[];
  }> = [
    {
      date_label: day7,
      time_slot: '15:30 - 17:30',
      city: 'Kyoto (Karasuma & Teramachi)',
      main_place: 'เดินหานาฬิกา Seiko มือสอง & วินเทจ: Big Moon Kyoto & Teramachi / KUOE Kyoto',
      main_place_links: [
        'https://www.google.com/maps/search/?api=1&query=Big+Moon+Kyoto+Karasuma',
        'https://www.google.com/maps/search/?api=1&query=KUOE+Kyoto+Teramachi',
      ],
      food_recommendation: 'งบ Seiko Automatic ≤ 10,000 บาท (~¥15,000-¥45,000): เช็ก Rank A/AB + พก Passport ทำ Tax-Free',
      food_links: [],
      transport_info: 'เดินเท้าต่อเนื่องจาก 2nd STREET Kyoto Shijo-Kawaramachi (3–8 นาที) ใกล้โรงแรม Hotel Musse',
      backup_plan: 'ร้านเสริมในเกียวโต: Komehyo Kyoto Shijo / Okura / Yodobashi Camera Multimedia Kyoto (หน้าสถานีเกียวโต มือหนึ่ง SBSA)',
      backup_links: [
        'https://www.google.com/maps/search/?api=1&query=Yodobashi+Camera+Multimedia+Kyoto',
      ],
      matchTokens: ['big moon', 'kuoe'],
    },
    {
      date_label: day9,
      time_slot: '17:30 - 19:00',
      city: 'Osaka (Shinsaibashi & America-Mura)',
      main_place: 'เดินล่าร้านนาฬิกา Seiko วินเทจ & ลดราคา: BB Amemura & Watch Warehouse TOKIA',
      main_place_links: [
        'https://www.google.com/maps/search/?api=1&query=FreeMarket+BB+Garage+Osaka',
        'https://www.google.com/maps/search/?api=1&query=TOKIA+Shinsaibashi+Osaka',
      ],
      food_recommendation: 'เทียบทั้ง Seiko วินเทจยุค 70s-90s (BB Amemura) และ Seiko 5 / Presage มือหนึ่งลดราคา (TOKIA)',
      food_links: [],
      transport_info: 'เดินเท้าจากโรงแรม Quintessa Hotel Osaka Shinsaibashi (3–6 นาที)',
      backup_plan: 'ร้านเสริมโซน Shinsaibashi: Komehyo Osaka Shinsaibashi (มือสองแท้ Rank A/B) & Seiko Boutique Midosuji (ลองทาบขนาดข้อมือ)',
      backup_links: [
        'https://www.google.com/maps/search/?api=1&query=Komehyo+Shinsaibashi',
      ],
      matchTokens: ['bb amemura', 'tokia'],
    },
    {
      date_label: day11,
      time_slot: '17:15 - 18:15',
      city: 'Osaka (Namba & Nippombashi)',
      main_place: 'ส่องตู้นาฬิกา Nippombashi & Bic Camera Namba (2F Watch Floor) — Seiko JDM มือหนึ่ง',
      main_place_links: [
        'https://www.google.com/maps/search/?api=1&query=Bic+Camera+Namba+Osaka',
      ],
      food_recommendation: 'เล็ง Seiko 5 Sports รหัส SBSA (JDM หน้าวันคันจิ) ~¥32,000-¥38,000 ใช้ Passport Tax-Free 10% + คูปองลดเพิ่ม 5-7%',
      food_links: [],
      transport_info: 'ทางผ่านตอนเดินจาก Den Den Town Nippombashi กลับโรงแรมย่าน Shinsaibashi',
      backup_plan: 'ตู้นาฬิกา Seiko มือสองในร้าน Recycle / Hobby ย่าน Nippombashi Den Den Town (¥8,000-¥25,000)',
      backup_links: [],
      matchTokens: ['bic camera namba'],
    },
    {
      date_label: day12,
      time_slot: '15:30 - 17:00',
      city: 'Osaka (Umeda)',
      main_place: 'WatchColle Umeda (มือสอง) & Yodobashi Camera Umeda 2F Watch Floor (มือหนึ่ง)',
      main_place_links: [
        'https://www.google.com/maps/search/?api=1&query=WatchColle+Osaka+Ekimae+Daiichi',
        'https://www.google.com/maps/search/?api=1&query=Yodobashi+Camera+Multimedia+Umeda',
      ],
      food_recommendation: 'เทียบราคา Seiko มือหนึ่ง Made in Japan ที่ Yodobashi 2F กับมือสอง/วินเทจที่ร้านอิสระ WatchColle (ตึก Osaka Ekimae Daiichi 1F)',
      food_links: [],
      transport_info: 'เดินจาก Yodobashi Camera Umeda ไปตึก Osaka Ekimae Daiichi เพียง 5–7 นาที',
      backup_plan: 'ร้านเสริม Umeda: Daimaru Umeda / Komehyo Umeda',
      backup_links: [],
      matchTokens: ['watchcolle'],
    },
  ];

  const baseOrder = itinerary.reduce((max, it) => Math.max(max, Number(it?.sort_order || 0)), itinerary.length);
  const results: ReturnType<typeof buildKansaiSeikoPlanAdditions> = [];

  candidates.forEach((cand, idx) => {
    if (!cand.date_label) return;
    const alreadyExists = itinerary.some((existing) => {
      const hay = `${existing?.main_place || ''} ${existing?.backup_plan || ''}`.toLowerCase();
      return cand.matchTokens.some((tok) => hay.includes(tok));
    });
    if (alreadyExists) return;

    results.push({
      date_label: cand.date_label,
      time_slot: cand.time_slot,
      city: cand.city,
      main_place: cand.main_place,
      main_place_links: cand.main_place_links,
      food_recommendation: cand.food_recommendation,
      food_links: cand.food_links,
      transport_info: cand.transport_info,
      backup_plan: cand.backup_plan,
      backup_links: cand.backup_links,
      sort_order: baseOrder + idx + 1,
      matchTokens: cand.matchTokens,
    });
  });

  return results;
}

export async function ensureKansaiSeikoWatchPlanAndStars(params: {
  tripId: string;
  tripData: any;
  itinerary: any[];
  canEdit: boolean;
}): Promise<any[]> {
  const { tripId, tripData, itinerary, canEdit } = params;
  if (typeof window === 'undefined' || !tripId) return itinerary;

  const contextStr = `${tripData?.name || ''} ${tripData?.destination || ''} ${itinerary
    .map((i) => `${i?.city || ''} ${i?.main_place || ''}`)
    .join(' ')}`.toLowerCase();

  const isKansaiTrip =
    (contextStr.includes('osaka') || contextStr.includes('โอซาก้า')) &&
    (contextStr.includes('kyoto') || contextStr.includes('เกียวโต'));

  if (!isKansaiTrip) return itinerary;

  // 1. Auto-star Kyoto & Osaka Seiko shops (runs once per trip via localStorage guard)
  ensureKansaiSeikoWatchStars(tripId);

  if (!canEdit) return itinerary;

  const planSeedKey = `${PLAN_SEED_PREFIX}${tripId}`;
  try {
    if (localStorage.getItem(planSeedKey) === '1') return itinerary;
  } catch {}

  const additions = buildKansaiSeikoPlanAdditions(itinerary);
  if (additions.length === 0) {
    try {
      localStorage.setItem(planSeedKey, '1');
    } catch {}
    return itinerary;
  }

  const rowsToInsert = additions.map((row) => ({
    trip_id: tripId,
    date_label: row.date_label,
    time_slot: row.time_slot,
    city: row.city,
    main_place: row.main_place,
    main_place_links: row.main_place_links,
    food_recommendation: row.food_recommendation,
    food_links: row.food_links,
    transport_info: row.transport_info,
    backup_plan: row.backup_plan,
    backup_links: row.backup_links,
    sort_order: row.sort_order,
  }));

  try {
    const { data: inserted, error } = await supabase
      .from('itinerary_items')
      .insert(rowsToInsert)
      .select();

    if (!error && Array.isArray(inserted) && inserted.length > 0) {
      try {
        localStorage.setItem(planSeedKey, '1');
      } catch {}
      return [...itinerary, ...inserted];
    }
  } catch (err) {
    console.warn('Kansai Seiko itinerary seed skipped:', err);
  }

  return itinerary;
}
