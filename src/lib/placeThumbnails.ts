// src/lib/placeThumbnails.ts
import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { deleteTripMedia } from '@/lib/mediaStorage';
import { syncTripMetadataToSupabase, fetchTripSharedSettingsFromDb } from '@/lib/tripMetadata';

export interface PlacePhotoCandidate {
  url: string;
  author?: string;
  placeName?: string;
}

export interface PlaceVisualMeta {
  imageUrl: string;
  hdImageUrl?: string;
  fallbackImageUrl?: string;
  gradient: string;
  emoji: string;
  tagLabel: string;
  categoryLabel: string;
  wikiQuery?: string;
  /** Photo source attribution ('google_places' | 'wikimedia_hd' | 'custom' | 'curated' | 'persisted' | 'illustration') */
  photoSource?: 'google_places' | 'wikimedia_hd' | 'custom' | 'curated' | 'persisted' | 'illustration';
  attributionText?: string;
  isCustomPhoto?: boolean;
  isLoading?: boolean;
}

export interface UsePlaceVisualMetaOptions {
  persistedImageUrl?: string | null;
  persistedSource?: string | null;
  persistedAttribution?: string | null;
  country?: string | null;
  enabled?: boolean;
}

type IllustrationTheme =
  | 'hotel'
  | 'dining'
  | 'transit'
  | 'nature'
  | 'culture'
  | 'shopping'
  | 'explore';

/**
 * Generates a crisp, country-agnostic universal category SVG background illustration (Data URI)
 * so every card always has a clean atmospheric background without leaking Japan photos into other countries (P1.5).
 */
export function buildCategoryIllustrationDataUrl(theme: IllustrationTheme): string {
  const palettes: Record<IllustrationTheme, { c1: string; c2: string; accent: string; motif: string }> = {
    hotel: {
      c1: '#0f2942',
      c2: '#134e4a',
      accent: '#5eead4',
      motif:
        '<rect x="140" y="64" width="56" height="96" rx="4" fill="#0f766e" opacity="0.55"/><rect x="206" y="46" width="68" height="114" rx="4" fill="#14b8a6" opacity="0.45"/><circle cx="315" cy="48" r="18" fill="#99f6e4" opacity="0.28"/>',
    },
    dining: {
      c1: '#431407',
      c2: '#9a3412',
      accent: '#fdba74',
      motif:
        '<circle cx="200" cy="108" r="44" fill="#fb923c" opacity="0.28"/><path d="M148 124 Q200 162 252 124 Z" fill="#fed7aa" opacity="0.38"/><circle cx="310" cy="52" r="20" fill="#fde68a" opacity="0.25"/>',
    },
    transit: {
      c1: '#081b36',
      c2: '#1d4ed8',
      accent: '#7dd3fc',
      motif:
        '<path d="M40 142 L360 142" stroke="#38bdf8" stroke-width="3" opacity="0.45"/><rect x="110" y="96" width="180" height="38" rx="16" fill="#38bdf8" opacity="0.32"/><circle cx="320" cy="48" r="22" fill="#bae6fd" opacity="0.24"/>',
    },
    nature: {
      c1: '#062c28',
      c2: '#0f766e',
      accent: '#6ee7b7',
      motif:
        '<path d="M0 165 L110 82 L195 148 L285 68 L400 165 Z" fill="#10b981" opacity="0.32"/><path d="M0 185 L150 112 L260 168 L400 118 L400 200 L0 200 Z" fill="#047857" opacity="0.48"/><circle cx="312" cy="50" r="20" fill="#a7f3d0" opacity="0.3"/>',
    },
    culture: {
      c1: '#1e1b4b',
      c2: '#4338ca',
      accent: '#c4b5fd',
      motif:
        '<path d="M120 96 L200 54 L280 96 Z" fill="#818cf8" opacity="0.38"/><rect x="142" y="96" width="116" height="64" rx="3" fill="#6366f1" opacity="0.32"/><circle cx="316" cy="48" r="18" fill="#e0e7ff" opacity="0.25"/>',
    },
    shopping: {
      c1: '#3b0764',
      c2: '#9d174d',
      accent: '#f9a8d4',
      motif:
        '<rect x="152" y="78" width="96" height="82" rx="10" fill="#f472b6" opacity="0.32"/><path d="M176 78 C176 52 224 52 224 78" stroke="#fbcfe8" stroke-width="5" fill="none" opacity="0.45"/><circle cx="310" cy="50" r="20" fill="#fce7f3" opacity="0.22"/>',
    },
    explore: {
      c1: '#081326',
      c2: '#1e3a8a',
      accent: '#4cd7f6',
      motif:
        '<path d="M0 148 C110 104 220 170 400 114 L400 200 L0 200 Z" fill="#2563eb" opacity="0.38"/><path d="M0 172 C140 138 260 188 400 146 L400 200 L0 200 Z" fill="#0ea5e9" opacity="0.28"/><circle cx="316" cy="52" r="22" fill="#7dd3fc" opacity="0.26"/>',
    },
  };

  const p = palettes[theme] || palettes.explore;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${p.c1}"/><stop offset="100%" stop-color="${p.c2}"/></linearGradient></defs><rect width="400" height="200" fill="url(#g)"/>${p.motif}<path d="M0 182 Q200 158 400 182 L400 200 L0 200 Z" fill="#020617" opacity="0.35"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface LandmarkRule {
  keywords: string[];
  imageUrl: string;
  gradient: string;
  emoji: string;
  tagLabel: string;
  wikiQuery?: string;
  photoSource?: 'curated' | 'illustration';
}

/**
 * Specific Landmarks & Universal Activity Categories (P1.5: zero wrong/duplicate stock photos,
 * zero Japan bias on generic/other-country stops).
 */
const SPECIFIC_ATTRACTION_THUMBNAILS: LandmarkRule[] = [
  // 1. Ine Funaya (Kyoto by the Sea)
  {
    keywords: ['ine', 'funaya', 'อิเนะ', 'หมู่บ้านชาวประมง', 'อ่าวอิเนะ', 'ine bay', 'ineura'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-cyan-700 via-teal-600 to-blue-800',
    emoji: '🛥️',
    tagLabel: 'Ine Funaya Bay',
    wikiQuery: 'Ine, Kyoto',
    photoSource: 'illustration',
  },
  // 2. Amanohashidate
  {
    keywords: ['amanohashidate', 'kasamatsu', 'viewland', 'อามาโนะฮาชิดาเตะ', 'สะพานสู่สรวงสวรรค์', 'มิยาสึ', 'miyazu'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-sky-600 via-cyan-600 to-teal-700',
    emoji: '🌲',
    tagLabel: 'Amanohashidate',
    wikiQuery: 'Amanohashidate',
    photoSource: 'illustration',
  },
  // 2.5 Kitahama / Nakanoshima Riverside
  {
    keywords: ['brooklyn roasting', 'kitahama', 'nakanoshima', 'คิตาฮามะ'],
    imageUrl: buildCategoryIllustrationDataUrl('dining'),
    gradient: 'from-amber-700 via-stone-700 to-slate-800',
    emoji: '☕',
    tagLabel: 'Kitahama Cafe',
    wikiQuery: 'Nakanoshima Park',
    photoSource: 'illustration',
  },
  // 2.8 Minoh Falls
  {
    keywords: ['minoh falls', 'น้ำตกมิโนะ', 'dainichi'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-emerald-700 via-teal-600 to-cyan-700',
    emoji: '🏞️',
    tagLabel: 'Minoh Falls',
    wikiQuery: 'Minoo Park',
    photoSource: 'illustration',
  },
  {
    keywords: ['ryuanji', 'hashimoto-tei', 'เรียวอันจิ', 'ฮาชิโมโตะ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-rose-700 via-amber-700 to-emerald-800',
    emoji: '🍁',
    tagLabel: 'Ryuan-ji Minoh',
    wikiQuery: 'Minoo, Osaka',
    photoSource: 'illustration',
  },
  // 3. Katsuo-ji Temple (Daruma Temple)
  {
    keywords: ['katsuoji', 'katsuo-ji', 'daruma', 'คัตสึโอจิ', 'วัดดารุมะ', 'ดารุมะ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-red-600 via-rose-600 to-orange-600',
    emoji: '🎯',
    tagLabel: 'Katsuo-ji Temple',
    wikiQuery: 'Katsuo-ji',
    photoSource: 'illustration',
  },
  // 3.5 Shirahige Shrine, Omihachiman, La Collina
  {
    keywords: ['shirahige', 'ชิราฮิเงะ', 'omi-takashima'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-sky-700 via-blue-700 to-indigo-800',
    emoji: '⛩️',
    tagLabel: 'Shirahige Shrine',
    wikiQuery: 'Shirahige Shrine',
    photoSource: 'illustration',
  },
  {
    keywords: ['omihachiman', 'hachiman-bori', 'โอมิฮาจิมัง'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-teal-700 via-emerald-700 to-slate-800',
    emoji: '🛶',
    tagLabel: 'Omihachiman Canal',
    wikiQuery: 'Omihachiman',
    photoSource: 'illustration',
  },
  {
    keywords: ['la collina', 'club harie', 'ลา คอลลิน่า'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-lime-700 via-emerald-700 to-teal-800',
    emoji: '🌿',
    tagLabel: 'La Collina',
    wikiQuery: 'La Collina Omihachiman',
    photoSource: 'illustration',
  },
  // 4. Uji & Byodo-in
  {
    keywords: ['uji', 'byodoin', 'byodo-in', 'อูจิ', 'อุจิ', 'เบียวโดอิน', 'nakamura tokichi', 'มัทฉะ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-emerald-700 via-green-600 to-teal-700',
    emoji: '🍵',
    tagLabel: 'Uji & Byodo-in',
    wikiQuery: 'Byōdō-in',
    photoSource: 'illustration',
  },
  // 5. Theme Park / USJ
  {
    keywords: ['usj', 'universal', 'nintendo', 'harry potter', 'ยูนิเวอร์แซล', 'disneyland', 'disneysea', 'everland', 'lotte world'],
    imageUrl: 'https://images.unsplash.com/photo-1613376023733-0a73315d9b06?auto=format&fit=crop&w=640&q=80',
    gradient: 'from-blue-600 via-indigo-600 to-purple-700',
    emoji: '🎢',
    tagLabel: 'Theme Park',
    photoSource: 'curated',
  },
  // 6. Universal Hotel & Check-in / Check-out (placed BEFORE district names so hotel stops never get misclassified)
  {
    keywords: ['hotel', 'check-in', 'check in', 'check-out', 'check out', 'เช็คอิน', 'เช็กอิน', 'เช็กเอาต์', 'เช็คเอาท์', 'ที่พัก', 'โรงแรม', 'ฝากกระเป๋า', 'hostel', 'ryokan', 'resort', 'รีสอร์ท'],
    imageUrl: buildCategoryIllustrationDataUrl('hotel'),
    gradient: 'from-teal-600 via-emerald-600 to-slate-700',
    emoji: '🏨',
    tagLabel: 'Hotel & Stay',
    photoSource: 'illustration',
  },
  // 7. Fushimi Inari Taisha
  {
    keywords: ['fushimi', 'inari', 'torii', 'ฟูชิมิ', 'อินาริ', 'เสาแดง', 'เสาโทริอิ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-red-600 via-orange-600 to-amber-600',
    emoji: '⛩️',
    tagLabel: 'Shrine & Temple',
    wikiQuery: 'Fushimi Inari-taisha',
    photoSource: 'illustration',
  },
  {
    keywords: ['saga toriimoto', 'otagi', 'nenbutsu'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-emerald-700 via-teal-700 to-stone-800',
    emoji: '🗿',
    tagLabel: 'Saga Toriimoto',
    wikiQuery: 'Otagi Nenbutsu-ji',
    photoSource: 'illustration',
  },
  {
    keywords: ['demachiyanagi', 'masugata', 'kamo river delta'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-sky-600 via-teal-600 to-emerald-700',
    emoji: '🌊',
    tagLabel: 'Demachiyanagi',
    wikiQuery: 'Demachiyanagi Station',
    photoSource: 'illustration',
  },
  {
    keywords: ['kifune', 'kibune', 'คิบุเนะ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-red-700 via-rose-700 to-emerald-900',
    emoji: '🏮',
    tagLabel: 'Kifune Shrine',
    wikiQuery: 'Kifune Shrine',
    photoSource: 'illustration',
  },
  // 8. Arashiyama
  {
    keywords: ['arashiyama', 'bamboo', 'togetsukyo', 'sagano', 'tenryuji', 'tenryu-ji', 'อาราชิยามะ', 'ป่าไผ่', 'สะพานโทเง็ตสึเคียว', 'รถไฟสายโรแมนติก', 'เทนริวจิ'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-emerald-600 via-teal-600 to-green-700',
    emoji: '🎋',
    tagLabel: 'Arashiyama',
    wikiQuery: 'Arashiyama',
    photoSource: 'illustration',
  },
  // 9. Kiyomizu-dera (Uses bundled local high-res autumn foliage photo uploaded by user)
  {
    keywords: ['kiyomizu', 'sannenzaka', 'ninenzaka', 'higashiyama', 'วัดน้ำใส', 'คิโยมิซุ', 'ซันเนนซากะ', 'นินเนนซากะ'],
    imageUrl: '/covers/kiyomizu-dera.jpg',
    gradient: 'from-amber-600 via-orange-600 to-rose-700',
    emoji: '🍁',
    tagLabel: 'Kiyomizu-dera',
    photoSource: 'curated',
  },
  // 10. Kinkaku-ji & Ginkaku-ji
  {
    keywords: ['kinkaku', 'golden pavilion', 'วัดทอง', 'คินคะคุจิ', 'ginkaku', 'วัดเงิน'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-amber-500 via-yellow-600 to-orange-700',
    emoji: '✨',
    tagLabel: 'Kinkaku-ji',
    wikiQuery: 'Kinkaku-ji',
    photoSource: 'illustration',
  },
  // 11. Namba Yasaka Shrine
  {
    keywords: ['namba yasaka', 'หัวสิงโต', 'นัมบะยาซากะ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-emerald-600 via-teal-600 to-slate-800',
    emoji: '🦁',
    tagLabel: 'Namba Yasaka',
    wikiQuery: 'Namba Yasaka Shrine',
    photoSource: 'illustration',
  },
  // 12a. Pontocho & Kamo River
  {
    keywords: ['pontocho', 'kamogawa', 'แม่น้ำคาโมะ', 'พอนโตะโจ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-amber-700 via-rose-700 to-slate-800',
    emoji: '🏮',
    tagLabel: 'Pontocho & Kamogawa',
    wikiQuery: 'Pontocho',
    photoSource: 'illustration',
  },
  // 12b. Gion / Yasaka / Hanamikoji
  {
    keywords: ['gion', 'yasaka', 'hanamikoji', 'กิออน', 'ยาซากะ', 'ฮานามิโคจิ'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-rose-600 via-amber-600 to-orange-700',
    emoji: '🏮',
    tagLabel: 'Gion District',
    wikiQuery: 'Gion',
    photoSource: 'illustration',
  },
  // 13. Dotonbori / Shinsaibashi / Namba
  {
    keywords: ['dotonbori', 'shinsaibashi', 'glico', 'โดทงโบริ', 'ชินไซบาชิ', 'กูลิโกะ', 'ป้ายกูลิโกะ', 'นัมบะ', 'namba'],
    imageUrl: buildCategoryIllustrationDataUrl('shopping'),
    gradient: 'from-rose-600 via-orange-500 to-amber-500',
    emoji: '🦀',
    tagLabel: 'Dotonbori & Namba',
    wikiQuery: 'Dōtonbori',
    photoSource: 'illustration',
  },
  // 14. Osaka Castle
  {
    keywords: ['osaka castle', 'ปราสาทโอซาก้า', 'osakajo'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-emerald-600 via-teal-600 to-cyan-700',
    emoji: '🏯',
    tagLabel: 'Osaka Castle',
    wikiQuery: 'Osaka Castle',
    photoSource: 'illustration',
  },
  // 15. Shinsekai & Tsutenkaku
  {
    keywords: ['shinsekai', 'tsutenkaku', 'harukas', 'abeno', 'tennoji', 'ชินเซไก', 'ซึเทนคาคุ', 'หอคอยซึเทนคาคุ', 'ฮารุคัส', 'เทนโนจิ'],
    imageUrl: buildCategoryIllustrationDataUrl('explore'),
    gradient: 'from-amber-600 via-rose-600 to-purple-700',
    emoji: '🗼',
    tagLabel: 'Shinsekai & Tsutenkaku',
    wikiQuery: 'Tsūtenkaku',
    photoSource: 'illustration',
  },
  // 16. Umeda
  {
    keywords: ['umeda', 'hep five', 'อุเมดะ', 'ชิงช้าสวรรค์แดง', 'lucua', 'whity umeda', 'hankyu umeda'],
    imageUrl: buildCategoryIllustrationDataUrl('shopping'),
    gradient: 'from-blue-600 via-indigo-600 to-slate-800',
    emoji: '🌆',
    tagLabel: 'Umeda Sky',
    wikiQuery: 'Umeda Sky Building',
    photoSource: 'illustration',
  },
  // 17. Kaiyukan Aquarium
  {
    keywords: ['kaiyukan', 'tempozan', 'aquarium', 'ไคยูคัง', 'พิพิธภัณฑ์สัตว์น้ำ', 'เทมโปซาน'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-blue-700 via-cyan-600 to-teal-600',
    emoji: '🦈',
    tagLabel: 'Kaiyukan Aquarium',
    wikiQuery: 'Osaka Aquarium Kaiyukan',
    photoSource: 'illustration',
  },
  // 18. Nara Park
  {
    keywords: ['nara', 'นารา', 'กวาง', 'todaiji', 'todai-ji', 'kasuga', 'วัดโทไดจิ', 'คาซึกะ'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-emerald-600 via-green-600 to-lime-600',
    emoji: '🦌',
    tagLabel: 'Nara Park',
    wikiQuery: 'Tōdai-ji',
    photoSource: 'illustration',
  },
  // 19. Kobe
  {
    keywords: ['kobe', 'harborland', 'meriken', 'nunobiki', 'arima', 'himeji', 'โกเบ', 'ฮาร์เบอร์แลนด์', 'อาริมะ', 'ฮิเมจิ'],
    imageUrl: buildCategoryIllustrationDataUrl('explore'),
    gradient: 'from-rose-600 via-indigo-600 to-slate-800',
    emoji: '⚓',
    tagLabel: 'Kobe Port',
    wikiQuery: 'Kobe Port Tower',
    photoSource: 'illustration',
  },
  // 20. Mt. Fuji / Kawaguchiko (ONLY when explicitly mentioned)
  {
    keywords: ['fuji', 'kawaguchiko', 'ฟูจิ', 'คาวากุจิโกะ', 'hakone', 'ฮาโกเน่', 'chureito'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-sky-600 via-blue-600 to-indigo-700',
    emoji: '🗻',
    tagLabel: 'Mt. Fuji',
    wikiQuery: 'Mount Fuji',
    photoSource: 'illustration',
  },
  // 21. Universal Food, Market & Cafe Category (works for ANY country)
  {
    keywords: ['kuromon', 'nishiki', 'kizu', 'tsukiji', 'market', 'ตลาด', 'ตลาดปลา', 'ramen', 'sushi', 'yakiniku', 'izakaya', 'ราเมง', 'ซูชิ', 'เนื้อย่าง', 'ร้านอาหาร', 'คาเฟ่', 'cafe', 'coffee', 'restaurant', 'bistro', 'bakery', 'มื้อ'],
    imageUrl: buildCategoryIllustrationDataUrl('dining'),
    gradient: 'from-orange-500 via-amber-500 to-rose-500',
    emoji: '🍜',
    tagLabel: 'Gourmet & Dining',
    photoSource: 'illustration',
  },
  // 22. Universal Shopping & Mall Category (works for ANY country)
  {
    keywords: ['rinku', 'outlet', 'donki', 'shopping', 'mall', 'uniqlo', 'gu', 'muji', 'aeon', 'ช้อปปิ้ง', 'ห้าง', 'เอาท์เล็ท', 'ตลาดนัด', 'department store'],
    imageUrl: buildCategoryIllustrationDataUrl('shopping'),
    gradient: 'from-pink-600 via-rose-500 to-amber-500',
    emoji: '🛍️',
    tagLabel: 'Shopping',
    photoSource: 'illustration',
  },
  // 23. Universal Airport, Flight & Train Category (works for ANY country)
  {
    keywords: ['airport', 'flight', 'station', 'train', 'shinkansen', 'subway', 'kansai', 'kix', 'narita', 'haneda', 'suvarnabhumi', 'incheon', 'สนามบิน', 'สุวรรณภูมิ', 'รถไฟ', 'เที่ยวบิน'],
    imageUrl: buildCategoryIllustrationDataUrl('transit'),
    gradient: 'from-blue-600 via-sky-600 to-cyan-600',
    emoji: '✈️',
    tagLabel: 'Airport & Flight',
    photoSource: 'illustration',
  },
  // 24. Universal Temple, Shrine, Palace, Museum & Culture Category (works for ANY country)
  {
    keywords: ['temple', 'shrine', 'palace', 'castle', 'museum', 'cathedral', 'church', 'วัด', 'ศาลเจ้า', 'พระราชวัง', 'ปราสาท', 'พิพิธภัณฑ์', 'เมืองเก่า'],
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-indigo-600 via-violet-600 to-slate-800',
    emoji: '🏛️',
    tagLabel: 'Culture & Heritage',
    photoSource: 'illustration',
  },
  // 25. Universal Park, Mountain, Beach, Lake & Viewpoint Category (works for ANY country)
  {
    keywords: ['park', 'garden', 'lake', 'beach', 'waterfall', 'mountain', 'viewpoint', 'observatory', 'สวน', 'ทะเลสาบ', 'ชายหาด', 'น้ำตก', 'ภูเขา', 'จุดชมวิว'],
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-emerald-600 via-teal-600 to-cyan-700',
    emoji: '🌿',
    tagLabel: 'Nature & Viewpoint',
    photoSource: 'illustration',
  },
];

/**
 * Universal Country-Agnostic Default Visuals (P1.5 #3: zero Osaka/Kyoto/Japan photos on generic or other-country stops!)
 */
const UNIVERSAL_DEFAULT_VISUALS: PlaceVisualMeta[] = [
  {
    imageUrl: buildCategoryIllustrationDataUrl('explore'),
    gradient: 'from-blue-600 via-indigo-600 to-slate-800',
    emoji: '🧭',
    tagLabel: 'Explore Stop',
    categoryLabel: 'Explore Stop',
    photoSource: 'illustration',
  },
  {
    imageUrl: buildCategoryIllustrationDataUrl('culture'),
    gradient: 'from-indigo-600 via-purple-600 to-slate-800',
    emoji: '✨',
    tagLabel: 'Highlight Stop',
    categoryLabel: 'Highlight Stop',
    photoSource: 'illustration',
  },
  {
    imageUrl: buildCategoryIllustrationDataUrl('nature'),
    gradient: 'from-emerald-600 via-teal-600 to-slate-800',
    emoji: '📍',
    tagLabel: 'City Stop',
    categoryLabel: 'City Stop',
    photoSource: 'illustration',
  },
];

const THAI_NOTE_IN_PARENS_REGEX =
  /[\u0E00-\u0E7F]|(?:\b(?:min|mins|hrs?|hours?|free|walk|near|optional|plan\s*b)\b)/i;

const GENERIC_NON_PLACE_ENGLISH_WORDS = new Set([
  'day',
  'plan',
  'trip',
  'and',
  'the',
  'from',
  'to',
  'icoca',
  'suica',
  'jr',
  'min',
  'mins',
  'hr',
  'hrs',
  'free',
  'taxi',
  'bus',
]);

/**
 * Extracts a clean search query from a raw itinerary `main_place` string (P1.5 #4):
 * - Zero hardcoded personal hotel or airline names
 * - Strips bracket tags `[...]`, trailing em-dash notes (` — แวะ...`), and descriptive parenthetical notes (`(ทำเลดี)`, `(ใกล้... เดิน 5 นาที)`)
 * - Preserves pure English place translations inside parentheses when the main title is Thai (e.g. `หมู่บ้านชาวประมงอิเนะ (Ine Funaya)` -> `Ine Funaya`)
 * - Strips leading Thai action verbs (`เดินทางไป`, `เช็กอินที่`, `ช้อปปิ้งห้าง`, etc.) and picks the FIRST primary place name
 */
export function extractAttractionSearchQuery(
  placeName?: string,
  city?: string,
  country?: string
): string {
  if (!placeName) return (city || country || '').trim();

  // 1. Remove bracket tags e.g. [ปรับใหม่], [ไฮไลต์]
  let text = placeName.replace(/\[[^\]]*\]/g, ' ').trim();

  // 2. Strip trailing em-dash / double-dash commentary e.g. " — แวะ UNIQLO / GU / MUJI..."
  text = text.split(/\s+(?:—|–|--)\s+/)[0].trim();

  // 3. Inspect parenthetical groups: keep pure English place translations like `(Ine Funaya)`,
  //    but strip descriptive notes containing Thai text or timing hints like `(ทำเลดี)` / `(ใกล้ที่พัก เดิน 5 นาที)`
  const englishTranslationsInParens: string[] = [];
  text = text
    .replace(/\(([^)]*)\)/g, (_, inner: string) => {
      const trimmedInner = inner.trim();
      if (
        trimmedInner.length >= 3 &&
        !THAI_NOTE_IN_PARENS_REGEX.test(trimmedInner) &&
        /[A-Za-z]{3,}/.test(trimmedInner)
      ) {
        englishTranslationsInParens.push(trimmedInner);
      }
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  // 4. Strip common Thai action prefixes
  text = text
    .replace(
      /^(?:ออกเดินทางแต่เช้ามืดไปวัดน้ำใส|ออกเดินทางแต่เช้ามืดไป|ออกเดินทางไป|เข้าเช็คอินและฝากกระเป๋าเดินทางที่โรงแรม|เข้าเช็กอินและฝากกระเป๋าเดินทางที่โรงแรม|เช็กอินเข้าที่พักโรงแรม|เช็คอินเข้าที่พักโรงแรม|เช็กอินเข้าที่พัก|เช็คอินเข้าที่พัก|เช็กเอาต์จากโรงแรม|เช็คเอาท์จากโรงแรม|เช็กเอาต์จาก|เช็คเอาท์จาก|เช็กอินที่|เช็คอินที่|ฝากกระเป๋าเดินทางที่|ฝากกระเป๋าที่|ช้อปปิ้งห้าง|ช้อปปิ้งที่|เดินเล่นย่านประวัติศาสตร์เกอิชา|เดินเล่นชมวิวสะพานไม้โบราณ|เดินรับลมหนาวเลียบ|นั่งรถไฟไป|เดินทางไป|เดินทางสู่|แวะเที่ยว|แวะชม|แวะ|เดินชม|เดินเล่น|เที่ยวชม|เที่ยว|ล่องเรือ|เช็กอิน|เช็คอิน|เช็กเอาต์|ช่วงเช้า|ช่วงบ่าย|ช่วงเย็น)\s*/gi,
      ''
    )
    .trim();

  // 5. Extract English proper place phrases from the cleaned primary title (in natural left-to-right order, NOT sorted by length!)
  const englishMatches = text.match(/[A-Za-z0-9][A-Za-z0-9\s&'.’-]{2,}/g);
  if (englishMatches && englishMatches.length > 0) {
    for (const rawPhrase of englishMatches) {
      const candidate = rawPhrase.replace(/[\s&/.,-]+$/g, '').trim();
      if (
        candidate.length >= 3 &&
        !/^\d+$/.test(candidate) &&
        !GENERIC_NON_PLACE_ENGLISH_WORDS.has(candidate.toLowerCase())
      ) {
        return candidate;
      }
    }
  }

  // 6. If the main title was Thai-only and had an English proper translation in parentheses, e.g. `หมู่บ้านชาวประมงอิเนะ (Ine Funaya)`
  if (englishTranslationsInParens.length > 0) {
    return englishTranslationsInParens[0];
  }

  // 7. Otherwise take the first concise Thai place segment (skip generic phrases like "เดินเล่นพักผ่อนตามอัธยาศัย")
  const firstSegment = text.split(/[,/•\n]/)[0].trim();
  if (/^(เดินเล่นพักผ่อน|พักผ่อนตามอัธยาศัย|อิสระตามอัธยาศัย)/.test(firstSegment)) {
    return '';
  }
  return firstSegment || (city || '').split(/->|→/)[0].trim();
}

function matchesKeyword(textLower: string, kw: string): boolean {
  if (!textLower || !kw) return false;
  if (/^[a-z0-9]+$/i.test(kw) && kw.length <= 4) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(textLower);
  }
  return textLower.includes(kw.toLowerCase());
}

export function getPlaceVisualMeta(placeName?: string, city?: string, index = 0): PlaceVisualMeta {
  const placeLower = (placeName || '').toLowerCase();
  const cityLower = (city || '').toLowerCase();

  for (const entry of SPECIFIC_ATTRACTION_THUMBNAILS) {
    if (entry.keywords.some((kw) => matchesKeyword(placeLower, kw))) {
      return {
        imageUrl: entry.imageUrl,
        gradient: entry.gradient,
        emoji: entry.emoji,
        tagLabel: entry.tagLabel,
        categoryLabel: entry.tagLabel,
        wikiQuery: entry.wikiQuery,
        photoSource: entry.photoSource || 'illustration',
      };
    }
  }

  for (const entry of SPECIFIC_ATTRACTION_THUMBNAILS) {
    if (entry.keywords.some((kw) => matchesKeyword(cityLower, kw))) {
      return {
        imageUrl: entry.imageUrl,
        gradient: entry.gradient,
        emoji: entry.emoji,
        tagLabel: entry.tagLabel,
        categoryLabel: entry.tagLabel,
        wikiQuery: entry.wikiQuery,
        photoSource: entry.photoSource || 'illustration',
      };
    }
  }

  return UNIVERSAL_DEFAULT_VISUALS[Math.abs(index) % UNIVERSAL_DEFAULT_VISUALS.length];
}

// ============================================================================
// Custom User-Uploaded / Pasted / URL Photo Overrides (Backed by DB columns & trip_shared_settings)
// Zero `__meta_trip_data__` ghost rows in `itinerary_items`!
// ============================================================================

const CUSTOM_PLACE_PHOTO_STORAGE_KEY = 'travel_tracker_custom_place_photos_v1';
export const CUSTOM_PHOTO_CHANGED_EVENT = 'custom-place-photo-changed';
const memoryCustomPhotoCache = new Map<string, string>();
let lastCustomPhotoRaw: string | null = null;
let lastCustomPhotoParsed: Record<string, string> = {};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getCustomPlacePhotoKey(placeName?: string, itemId?: string): string {
  if (itemId) return `item:${itemId}`;
  return `place:${(placeName || '').trim().toLowerCase()}`;
}

function readCustomPhotoMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_PLACE_PHOTO_STORAGE_KEY);
    if (raw === lastCustomPhotoRaw) {
      return lastCustomPhotoParsed;
    }
    lastCustomPhotoRaw = raw;
    lastCustomPhotoParsed = raw ? JSON.parse(raw) : {};
    return lastCustomPhotoParsed;
  } catch {
    return {};
  }
}

export function getCustomPlacePhoto(placeName?: string, itemId?: string): string | null {
  const itemKey = itemId ? `item:${itemId}` : '';
  const placeKey = placeName ? `place:${placeName.trim().toLowerCase()}` : '';

  if (itemKey && memoryCustomPhotoCache.has(itemKey)) {
    return memoryCustomPhotoCache.get(itemKey)!;
  }
  if (placeKey && memoryCustomPhotoCache.has(placeKey)) {
    return memoryCustomPhotoCache.get(placeKey)!;
  }

  const map = readCustomPhotoMap();
  if (itemKey && typeof map[itemKey] === 'string' && map[itemKey]) {
    memoryCustomPhotoCache.set(itemKey, map[itemKey]);
    return map[itemKey];
  }
  if (placeKey && typeof map[placeKey] === 'string' && map[placeKey]) {
    memoryCustomPhotoCache.set(placeKey, map[placeKey]);
    return map[placeKey];
  }
  return null;
}

const syncedTripIds = new Set<string>();
const inflightTripSync = new Map<string, Promise<void>>();
const persistedStopPhotoIds = new Set<string>();

export function hydrateCustomPlacePhotosFromMap(
  remoteMap?: Record<string, string> | null,
  tripId?: string
): void {
  if (typeof window === 'undefined' || !remoteMap || typeof remoteMap !== 'object') return;
  if (tripId) {
    syncedTripIds.add(tripId);
  }

  const localMap = readCustomPhotoMap();
  let changed = false;

  for (const [k, v] of Object.entries(remoteMap)) {
    if (typeof v === 'string' && v && localMap[k] !== v) {
      localMap[k] = v;
      memoryCustomPhotoCache.set(k, v);
      changed = true;
    }
  }

  if (changed) {
    try {
      localStorage.setItem(CUSTOM_PLACE_PHOTO_STORAGE_KEY, JSON.stringify(localMap));
    } catch {}
    window.dispatchEvent(new CustomEvent(CUSTOM_PHOTO_CHANGED_EVENT, { detail: { tripId } }));
  }
}

/**
 * Persists a resolved or custom photo directly onto `public.itinerary_items` (`image_url`, `image_source`, `image_attribution`)
 * so future page loads never need to re-query external APIs or create `__meta_trip_data__` ghost rows (P1.5 #1).
 */
export async function persistStopPhotoToDb(
  itemId?: string,
  photo?: { url: string | null; source?: string | null; attribution?: string | null }
): Promise<void> {
  if (!itemId || !UUID_REGEX.test(itemId)) return;
  try {
    const itinTable = supabase.from('itinerary_items') as any;
    if (!itinTable || typeof itinTable.update !== 'function') return;
    await itinTable
      .update({
        image_url: photo?.url ?? null,
        image_source: photo?.source ?? null,
        image_attribution: photo?.attribution ?? null,
      })
      .eq('id', itemId);
  } catch {
    // Graceful no-op if offline or before migration runs
  }
}

export async function persistTripCoverToDb(
  tripId?: string,
  photo?: { url: string | null; source?: string | null; attribution?: string | null }
): Promise<void> {
  if (!tripId || !UUID_REGEX.test(tripId)) return;
  try {
    const tripsTable = supabase.from('trips') as any;
    if (!tripsTable || typeof tripsTable.update !== 'function') return;
    await tripsTable
      .update({
        cover_image: photo?.url ?? null,
        cover_source: photo?.source ?? null,
        cover_attribution: photo?.attribution ?? null,
      })
      .eq('id', tripId);
  } catch {}
}

/**
 * Syncs custom place photos into `public.trip_shared_settings.custom_place_photos` (never `__meta_trip_data__`).
 */
export async function syncCustomPlacePhotosToSupabase(
  tripId: string,
  deletedKeys: string[] = []
): Promise<void> {
  if (!tripId || !UUID_REGEX.test(tripId)) return;
  try {
    const map = { ...readCustomPhotoMap() };
    const existingSettings = await fetchTripSharedSettingsFromDb(tripId);
    const mergedPhotos: Record<string, string> = {
      ...(existingSettings?.customPlacePhotos || {}),
      ...map,
    };
    for (const delKey of deletedKeys) {
      if (delKey) delete mergedPhotos[delKey];
    }
    await syncTripMetadataToSupabase(tripId, { customPlacePhotos: mergedPhotos });
  } catch {}
}

export async function loadCustomPlacePhotosFromSupabase(
  tripId?: string,
  force = false
): Promise<void> {
  if (!tripId || !UUID_REGEX.test(tripId) || typeof window === 'undefined') return;
  if (!force && syncedTripIds.has(tripId)) return;
  if (inflightTripSync.has(tripId)) return inflightTripSync.get(tripId)!;

  const p = (async () => {
    try {
      syncedTripIds.add(tripId);
      const settings = await fetchTripSharedSettingsFromDb(tripId);
      if (settings?.customPlacePhotos) {
        hydrateCustomPlacePhotosFromMap(settings.customPlacePhotos, tripId);
      }
    } catch {
      // ignore network errors offline
    } finally {
      inflightTripSync.delete(tripId);
    }
  })();

  inflightTripSync.set(tripId, p);
  return p;
}

export function setCustomPlacePhoto(
  placeName: string | undefined,
  imageUrlOrDataUrl: string | null,
  itemId?: string,
  tripId?: string
): void {
  const itemKey = itemId ? `item:${itemId}` : '';
  const placeKey = placeName ? `place:${placeName.trim().toLowerCase()}` : '';

  const map = readCustomPhotoMap();
  const deletedKeys: string[] = [];

  if (!imageUrlOrDataUrl) {
    const removedUrls: string[] = [];
    if (itemKey) {
      const prev = memoryCustomPhotoCache.get(itemKey) || map[itemKey];
      if (prev) removedUrls.push(prev);
      memoryCustomPhotoCache.delete(itemKey);
      delete map[itemKey];
      deletedKeys.push(itemKey);
    }
    if (placeKey) {
      const prev = memoryCustomPhotoCache.get(placeKey) || map[placeKey];
      if (prev) removedUrls.push(prev);
      memoryCustomPhotoCache.delete(placeKey);
      delete map[placeKey];
      deletedKeys.push(placeKey);
    }
    const remainingUrls = new Set(Object.values(map));
    removedUrls.forEach((oldUrl) => {
      if (!remainingUrls.has(oldUrl)) {
        deleteTripMedia({ urlOrPath: oldUrl }).catch(() => {});
      }
    });
  } else {
    if (itemKey) {
      memoryCustomPhotoCache.set(itemKey, imageUrlOrDataUrl);
      map[itemKey] = imageUrlOrDataUrl;
    }
    if (placeKey) {
      memoryCustomPhotoCache.set(placeKey, imageUrlOrDataUrl);
      map[placeKey] = imageUrlOrDataUrl;
    }
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_PLACE_PHOTO_STORAGE_KEY, JSON.stringify(map));
    } catch {}
    window.dispatchEvent(
      new CustomEvent(CUSTOM_PHOTO_CHANGED_EVENT, {
        detail: { placeName, itemId, tripId, imageUrl: imageUrlOrDataUrl },
      })
    );
  }

  // Persist directly to relational DB columns (P1.5 #1)
  if (itemId && UUID_REGEX.test(itemId)) {
    persistStopPhotoToDb(itemId, {
      url: imageUrlOrDataUrl,
      source: imageUrlOrDataUrl ? 'custom' : null,
      attribution: imageUrlOrDataUrl ? 'รูปที่คุณเลือกเอง' : null,
    }).catch(() => {});
  } else if (!itemId && tripId && UUID_REGEX.test(tripId)) {
    persistTripCoverToDb(tripId, {
      url: imageUrlOrDataUrl,
      source: imageUrlOrDataUrl ? 'custom' : null,
      attribution: imageUrlOrDataUrl ? 'รูปที่คุณเลือกเอง' : null,
    }).catch(() => {});
  }

  if (tripId && UUID_REGEX.test(tripId)) {
    syncCustomPlacePhotosToSupabase(tripId, deletedKeys).catch(() => {});
  }
}

export async function fetchGooglePlacesPhotoCandidates(
  query: string,
  city?: string,
  rawQuery = false
): Promise<PlacePhotoCandidate[]> {
  if (!query || typeof window === 'undefined' || typeof fetch !== 'function') return [];
  try {
    const cleanQ = rawQuery ? query.trim() : extractAttractionSearchQuery(query, city) || query;
    const res = await fetch(
      `/api/place-photo?q=${encodeURIComponent(cleanQ)}&city=${encodeURIComponent(
        city || ''
      )}&candidates=1&w=1200`
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data?.photos) && data.photos.length > 0) {
      return data.photos;
    }
    if (data?.photoUrl) {
      return [{ url: data.photoUrl, placeName: data.placeName, author: data.author }];
    }
  } catch {}
  return [];
}

export function buildStreetViewUrl(placeName?: string, city?: string): string {
  const cleanQuery = extractAttractionSearchQuery(placeName, city) || placeName || '';
  const cleanCity = (city || '').split(/->|→/)[0].trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${cleanQuery} ${cleanCity}`.trim()
  )}`;
}

export function compressImageFileToDataUrl(
  file: File | Blob,
  maxWidth = 1000,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      if (typeof document === 'undefined' || typeof Image === 'undefined') {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          let width = img.width || maxWidth;
          let height = img.height || Math.round(maxWidth * 0.625);
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed && compressed.length > 32 ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// Hybrid Real Place Photo Resolver with Bounded Concurrency (Max 3) & Valid 500px Wikimedia Card Steps
// ============================================================================

const PHOTO_CACHE_STORAGE_KEY = 'travel_tracker_real_place_photos_v6';
const LEGACY_PHOTO_CACHE_KEY_V5 = 'travel_tracker_real_place_photos_v5';
let purgedLegacyV5Cache = false;

export const WIKIMEDIA_VALID_STEPS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840] as const;

export function snapToValidWikimediaWidth(targetWidthPx: number, origWidth = 0): number {
  const capped = origWidth > 0 ? Math.min(targetWidthPx, origWidth) : targetWidthPx;
  let best = 330;
  for (const step of WIKIMEDIA_VALID_STEPS) {
    if (step <= capped) best = step;
  }
  return best;
}

export interface ResolvedPhotoRecord {
  url: string;
  hdUrl?: string;
  source: 'google_places' | 'wikimedia_hd';
  attribution?: string;
}

const memoryPhotoCache = new Map<string, ResolvedPhotoRecord>();
const negativePhotoCache = new Set<string>();
const inflightRequests = new Map<string, Promise<ResolvedPhotoRecord | null>>();
let lastPhotoCacheRaw: string | null = null;
let lastPhotoCacheParsed: Record<string, any> = {};

// Bounded concurrency queue (max 3 simultaneous lookups) to eliminate N+1 burst storms (P1.5 #5)
const MAX_CONCURRENT_PHOTO_LOOKUPS = 3;
let activePhotoLookups = 0;
const pendingLookupQueue: Array<() => void> = [];

function runWithPhotoConcurrency<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activePhotoLookups += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activePhotoLookups = Math.max(0, activePhotoLookups - 1);
          const next = pendingLookupQueue.shift();
          if (next) next();
        });
    };
    if (activePhotoLookups < MAX_CONCURRENT_PHOTO_LOOKUPS) {
      execute();
    } else {
      pendingLookupQueue.push(execute);
    }
  });
}

function readPhotoCacheStorageMap(): Record<string, any> {
  if (typeof window === 'undefined') return {};
  try {
    if (!purgedLegacyV5Cache) {
      purgedLegacyV5Cache = true;
      localStorage.removeItem(LEGACY_PHOTO_CACHE_KEY_V5);
    }
    const raw = localStorage.getItem(PHOTO_CACHE_STORAGE_KEY);
    if (raw === lastPhotoCacheRaw) {
      return lastPhotoCacheParsed;
    }
    lastPhotoCacheRaw = raw;
    lastPhotoCacheParsed = raw ? JSON.parse(raw) : {};
    return lastPhotoCacheParsed;
  } catch {
    return {};
  }
}

function loadCachedPhotoRecord(cacheKey: string): ResolvedPhotoRecord | null {
  if (memoryPhotoCache.has(cacheKey)) {
    return memoryPhotoCache.get(cacheKey)!;
  }
  if (typeof window === 'undefined') return null;
  try {
    const parsed = readPhotoCacheStorageMap();
    const entry = parsed?.[cacheKey];
    if (typeof entry === 'string' && entry) {
      const rec: ResolvedPhotoRecord = { url: entry, source: 'wikimedia_hd' };
      memoryPhotoCache.set(cacheKey, rec);
      return rec;
    }
    if (entry && typeof entry.url === 'string') {
      memoryPhotoCache.set(cacheKey, entry);
      return entry;
    }
  } catch {}
  return null;
}

const MAX_LOCAL_PHOTO_CACHE_ENTRIES = 200;

function saveCachedPhotoRecord(cacheKey: string, record: ResolvedPhotoRecord): void {
  memoryPhotoCache.set(cacheKey, record);
  if (typeof window === 'undefined') return;
  try {
    const current = { ...readPhotoCacheStorageMap() };
    delete current[cacheKey];
    current[cacheKey] = record;

    const keys = Object.keys(current);
    if (keys.length > MAX_LOCAL_PHOTO_CACHE_ENTRIES) {
      const excess = keys.length - MAX_LOCAL_PHOTO_CACHE_ENTRIES;
      for (let i = 0; i < excess; i++) {
        delete current[keys[i]];
      }
    }

    const serialized = JSON.stringify(current);
    lastPhotoCacheRaw = serialized;
    lastPhotoCacheParsed = current;
    localStorage.setItem(PHOTO_CACHE_STORAGE_KEY, serialized);
  } catch {}
}

/**
 * Resizes a Wikimedia thumbnail URL (e.g. `/320px-Dotonbori.jpg`) to an official Wikimedia `$wgThumbnailSteps` width
 * (`500` for card thumbnails, `1280` for HD Lightbox — avoids HTTP 400 on `thumb.wikimedia.org` for `640px`/`800px`).
 */
export function upscaleWikimediaThumbUrl(
  url: string,
  targetWidthPx = 1280,
  origWidth = 0
): string {
  if (!url) return url;
  const snappedWidth = snapToValidWikimediaWidth(targetWidthPx, origWidth);
  return url.replace(/\/(\d+)px-/g, (_, widthStr) => {
    const currentWidth = parseInt(widthStr, 10);
    return currentWidth !== snappedWidth ? `/${snappedWidth}px-` : `/${widthStr}px-`;
  });
}

export function normalizeWikimediaUrlSteps(url: string): string {
  if (!url || !url.toLowerCase().includes('wikimedia.org')) return url;
  return url.replace(/\/(\d+)px-/g, (full, widthStr) => {
    const w = parseInt(widthStr, 10);
    if (!Number.isFinite(w) || (WIKIMEDIA_VALID_STEPS as readonly number[]).includes(w)) {
      return full;
    }
    return `/${snapToValidWikimediaWidth(w)}px-`;
  });
}

export function sanitizeSavedPlacePhotoUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/place-photo?proxyUrl=')) {
    try {
      const qs = trimmed.split('?')[1] || '';
      const raw = new URLSearchParams(qs).get('proxyUrl');
      if (raw) {
        const fixedRaw = normalizeWikimediaUrlSteps(raw);
        return `/api/place-photo?proxyUrl=${encodeURIComponent(fixedRaw)}`;
      }
    } catch {}
    return trimmed;
  }
  return normalizeWikimediaUrlSteps(trimmed);
}

export function toProxiedPlaceImageUrl(url: string): string {
  if (!url || url.startsWith('/api/place-photo') || url.startsWith('data:')) return url;
  const normalized = normalizeWikimediaUrlSteps(url);
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase().endsWith('wikimedia.org')) {
      return `/api/place-photo?proxyUrl=${encodeURIComponent(normalized)}`;
    }
  } catch {}
  return normalized;
}

/**
 * Upgrades a 500px/640px card thumbnail URL to 1280px HD when opened inside `PlacePhotoLightboxModal` (P1.5 #5).
 */
export function toHighResPlaceImageUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('/api/place-photo?proxyUrl=')) {
    try {
      const qs = url.split('?')[1] || '';
      const raw = new URLSearchParams(qs).get('proxyUrl');
      if (raw) {
        const hdRaw = raw.replace(/\/(?:330|500|640|800|960)px-/g, '/1280px-');
        return toProxiedPlaceImageUrl(hdRaw);
      }
    } catch {}
  }
  return url
    .replace(/([?&]w=)(?:500|640)\b/, '$11200')
    .replace(/\/(?:330|500|640|800|960)px-/g, '/1280px-');
}

export function getResilientImageCandidates(visual: PlaceVisualMeta): string[] {
  const list: string[] = [];
  const pushUnique = (u?: string | null) => {
    if (u && !list.includes(u)) list.push(u);
  };

  const primary = sanitizeSavedPlacePhotoUrl(visual.imageUrl);
  pushUnique(primary);

  if (primary && primary.startsWith('/api/place-photo?proxyUrl=')) {
    try {
      const qs = primary.split('?')[1] || '';
      const params = new URLSearchParams(qs);
      const raw = params.get('proxyUrl');
      if (raw && /^https:\/\//i.test(raw)) {
        const normalizedRaw = normalizeWikimediaUrlSteps(raw);
        pushUnique(normalizedRaw);
        // Extra safety net: 330px standard Wikipedia summary thumbnail step
        if (/\/(?:500|960|1280)px-/.test(normalizedRaw)) {
          pushUnique(normalizedRaw.replace(/\/(?:500|960|1280)px-/g, '/330px-'));
        }
      }
    } catch {}
  }

  pushUnique(visual.fallbackImageUrl);
  return list;
}

async function queryGooglePlacesPhotoProxy(
  query: string,
  city?: string,
  country?: string
): Promise<ResolvedPhotoRecord | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const apiUrl = `/api/place-photo?q=${encodeURIComponent(query)}&city=${encodeURIComponent(
      city || ''
    )}&country=${encodeURIComponent(country || '')}&w=640`;
    const res = await fetch(apiUrl);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.photoUrl && /^(\/api\/place-photo|https?:\/\/)/i.test(data.photoUrl)) {
      return {
        url: sanitizeSavedPlacePhotoUrl(data.photoUrl),
        source: 'google_places',
        attribution: data.attribution || 'Google Maps',
      };
    }
  } catch {}
  return null;
}

function formatWikimediaCardThumb(
  rawUrl: string,
  origWidth = 0,
  origSourceUrl?: string
): { cardUrl: string; hdUrl: string } {
  const cardStep = snapToValidWikimediaWidth(500, origWidth);
  const hdStep = snapToValidWikimediaWidth(1280, origWidth);

  const cardRaw =
    origWidth > 0 && origWidth <= cardStep && origSourceUrl
      ? origSourceUrl
      : upscaleWikimediaThumbUrl(rawUrl, cardStep, origWidth);
  const hdRaw =
    origWidth > 0 && origWidth <= hdStep && origSourceUrl
      ? origSourceUrl
      : upscaleWikimediaThumbUrl(rawUrl, hdStep, origWidth);

  return {
    cardUrl: toProxiedPlaceImageUrl(cardRaw),
    hdUrl: toProxiedPlaceImageUrl(hdRaw),
  };
}

async function queryWikipediaRestSummary(
  title: string,
  lang: 'en' | 'th'
): Promise<{ cardUrl: string; hdUrl: string } | null> {
  if (!title || typeof fetch !== 'function') return null;
  try {
    const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title.replace(/\s+/g, '_')
    )}`;
    const res = await fetch(summaryUrl);
    if (!res.ok) return null;
    const data = await res.json();
    const rawThumb: string | undefined = data?.thumbnail?.source || data?.originalimage?.source;
    const origSource: string | undefined = data?.originalimage?.source;
    const origWidth = Number(data?.originalimage?.width || 0);
    if (
      rawThumb &&
      /^https?:\/\//i.test(rawThumb) &&
      !rawThumb.endsWith('.svg') &&
      !rawThumb.includes('Flag_of_')
    ) {
      return formatWikimediaCardThumb(rawThumb, origWidth, origSource);
    }
  } catch {}
  return null;
}

async function queryWikipediaThumbnail(
  query: string,
  lang: 'en' | 'th'
): Promise<{ cardUrl: string; hdUrl: string } | null> {
  if (!query || typeof fetch !== 'function') return null;
  try {
    const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=3&prop=pageimages&piprop=thumbnail|original&pithumbsize=500&format=json&origin=*`;
    const res = await fetch(searchUrl);
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages) return null;

    const pageList = Object.values(pages) as any[];
    pageList.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    for (const p of pageList) {
      const src: string | undefined = p?.thumbnail?.source;
      const origSource: string | undefined = p?.original?.source;
      const origW = Number(p?.original?.width || 0);
      if (src && /^https?:\/\//i.test(src) && !src.endsWith('.svg') && !src.includes('Flag_of_')) {
        // MediaWiki itself already computed a valid `<=500px` step URL in `src`!
        const hdRaw =
          origW > 0 && origW < 1280 && origSource
            ? origSource
            : upscaleWikimediaThumbUrl(src, 1280, origW);
        return {
          cardUrl: toProxiedPlaceImageUrl(src),
          hdUrl: toProxiedPlaceImageUrl(hdRaw),
        };
      }
    }
  } catch {}
  return null;
}

export async function fetchRealPlacePhotoRecord(
  placeName?: string,
  city?: string,
  explicitWikiQuery?: string,
  country?: string
): Promise<ResolvedPhotoRecord | null> {
  const extractedPlaceQuery = extractAttractionSearchQuery(placeName, city, country).trim();
  const cleanCity = (city || '')
    .split(/->|→|\/|,/)[0]
    .replace(/\(.*?\)/g, '')
    .trim();
  const baseQuery = (extractedPlaceQuery || explicitWikiQuery || cleanCity || '').trim();
  if (!baseQuery) return null;

  const cacheKey = `${baseQuery.toLowerCase()}|${(explicitWikiQuery || '').toLowerCase()}|${cleanCity.toLowerCase()}|${(country || '').toLowerCase()}`;
  const cached = loadCachedPhotoRecord(cacheKey);
  if (cached) {
    const healedUrl = sanitizeSavedPlacePhotoUrl(cached.url);
    return healedUrl === cached.url ? cached : { ...cached, url: healedUrl };
  }
  if (negativePhotoCache.has(cacheKey)) return null;

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey)!;
  }

  const promise = runWithPhotoConcurrency(async (): Promise<ResolvedPhotoRecord | null> => {
    try {
      const googleQuery = extractedPlaceQuery || explicitWikiQuery || baseQuery;
      const googleRecord = await queryGooglePlacesPhotoProxy(googleQuery, cleanCity, country);
      if (googleRecord) {
        saveCachedPhotoRecord(cacheKey, googleRecord);
        return googleRecord;
      }

      let wikiResult: { cardUrl: string; hdUrl: string } | null = null;

      // 1. Try specific extracted place name first so stops in the same area get distinct photos
      if (extractedPlaceQuery) {
        const isThaiQuery = /[\u0E00-\u0E7F]/.test(extractedPlaceQuery);
        if (isThaiQuery) {
          wikiResult =
            (cleanCity
              ? await queryWikipediaThumbnail(`${extractedPlaceQuery} ${cleanCity}`, 'th')
              : null) || (await queryWikipediaThumbnail(extractedPlaceQuery, 'th'));
        } else {
          wikiResult =
            (await queryWikipediaRestSummary(extractedPlaceQuery, 'en')) ||
            (await queryWikipediaThumbnail(extractedPlaceQuery, 'en')) ||
            (cleanCity
              ? await queryWikipediaThumbnail(`${extractedPlaceQuery} ${cleanCity}`, 'en')
              : null);
        }
      }

      // 2. Fallback to landmark rule's explicitWikiQuery (e.g. 'Gion', 'Arashiyama', 'Ine, Kyoto')
      if (
        !wikiResult &&
        explicitWikiQuery &&
        explicitWikiQuery.toLowerCase() !== extractedPlaceQuery.toLowerCase()
      ) {
        wikiResult =
          (await queryWikipediaRestSummary(explicitWikiQuery, 'en')) ||
          (await queryWikipediaThumbnail(explicitWikiQuery, 'en'));
      }

      // 3. Final fallback to city / station landmark (e.g. 'Kyoto Station' for boutique hotels nearby)
      if (!wikiResult && cleanCity && cleanCity.length >= 3) {
        const isThaiCity = /[\u0E00-\u0E7F]/.test(cleanCity);
        wikiResult = isThaiCity
          ? await queryWikipediaThumbnail(cleanCity, 'th')
          : (await queryWikipediaRestSummary(cleanCity, 'en')) ||
            (await queryWikipediaThumbnail(cleanCity, 'en'));
      }

      if (wikiResult) {
        const record: ResolvedPhotoRecord = {
          url: wikiResult.cardUrl,
          hdUrl: wikiResult.hdUrl,
          source: 'wikimedia_hd',
          attribution: 'Wikimedia Commons',
        };
        saveCachedPhotoRecord(cacheKey, record);
        return record;
      }

      negativePhotoCache.add(cacheKey);
      return null;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  });

  inflightRequests.set(cacheKey, promise);
  return promise;
}

export async function fetchRealPlacePhotoUrl(
  placeName?: string,
  city?: string,
  explicitWikiQuery?: string,
  country?: string
): Promise<string | null> {
  const rec = await fetchRealPlacePhotoRecord(placeName, city, explicitWikiQuery, country);
  return rec ? rec.url : null;
}

/**
 * Flicker-free React hook for place/hotel/trip cover visuals (P1.5):
 * - Priority 0: Custom user photo (`getCustomPlacePhoto`)
 * - Priority 1: Persisted DB `image_url` / `cover_image` or bundled `/covers/*` asset (0 network calls, 0 flicker)
 * - Priority 2: Cached real photo from memory / localStorage (0 flicker)
 * - Priority 3: While first-time lookup is running, returns `imageUrl: ''`, `isLoading: true` so the card displays
 *   a fixed-aspect Skeleton Shimmer instead of flashing an unrelated stock photo first!
 * - Priority 4: Once lookup completes with no photo (or offline), displays the universal category illustration graphic.
 */
export function usePlaceVisualMeta(
  placeName?: string,
  city?: string,
  index = 0,
  itemId?: string,
  tripId?: string,
  options?: UsePlaceVisualMetaOptions
): PlaceVisualMeta {
  const baseMeta = getPlaceVisualMeta(placeName, city, index);
  const rawPersistedUrl = (options?.persistedImageUrl || '').trim();
  const persistedUrl = sanitizeSavedPlacePhotoUrl(rawPersistedUrl);
  const country = (options?.country || '').trim();
  const enabled = options?.enabled !== false;

  const hasBundledLocalCover = baseMeta.imageUrl.startsWith('/covers/');
  const cleanCity = (city || '')
    .split(/->|→|\/|,/)[0]
    .replace(/\(.*?\)/g, '')
    .trim();
  const extractedQuery = extractAttractionSearchQuery(placeName, city, country).trim();
  const baseQuery =
    !hasBundledLocalCover && !persistedUrl
      ? (extractedQuery || baseMeta.wikiQuery || cleanCity || '').trim()
      : '';
  const currentCacheKey = baseQuery
    ? `${baseQuery.toLowerCase()}|${(baseMeta.wikiQuery || '').toLowerCase()}|${cleanCity.toLowerCase()}|${country.toLowerCase()}`
    : '';

  const [customPhoto, setCustomPhotoState] = useState<string | null>(null);
  const [resolvedState, setResolvedState] = useState<{
    cacheKey: string;
    record: ResolvedPhotoRecord | null;
    done: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const syncCustom = () => {
      const next = getCustomPlacePhoto(placeName, itemId);
      setCustomPhotoState((prev) => (prev === next ? prev : next));
    };
    queueMicrotask(() => {
      if (!cancelled) syncCustom();
    });
    if (tripId) {
      loadCustomPlacePhotosFromSupabase(tripId).catch(() => {});
    }
    if (typeof window !== 'undefined') {
      window.addEventListener(CUSTOM_PHOTO_CHANGED_EVENT, syncCustom);
      return () => {
        cancelled = true;
        window.removeEventListener(CUSTOM_PHOTO_CHANGED_EVENT, syncCustom);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [placeName, itemId, tripId]);

  useEffect(() => {
    if (
      rawPersistedUrl &&
      persistedUrl &&
      rawPersistedUrl !== persistedUrl &&
      itemId &&
      UUID_REGEX.test(itemId) &&
      !persistedStopPhotoIds.has(`heal:${itemId}`)
    ) {
      persistedStopPhotoIds.add(`heal:${itemId}`);
      persistStopPhotoToDb(itemId, {
        url: persistedUrl,
        source: options?.persistedSource || 'wikimedia_hd',
        attribution: options?.persistedAttribution || 'Wikimedia Commons',
      }).catch(() => {});
    }
  }, [rawPersistedUrl, persistedUrl, itemId, options?.persistedSource, options?.persistedAttribution]);

  useEffect(() => {
    if (customPhoto || persistedUrl || hasBundledLocalCover || !currentCacheKey || !enabled) return;
    let cancelled = false;

    const cached = loadCachedPhotoRecord(currentCacheKey);
    if (cached) {
      queueMicrotask(() => {
        if (!cancelled) {
          setResolvedState({ cacheKey: currentCacheKey, record: cached, done: true });
        }
      });
      if (itemId && UUID_REGEX.test(itemId) && !persistedStopPhotoIds.has(itemId)) {
        persistedStopPhotoIds.add(itemId);
        persistStopPhotoToDb(itemId, {
          url: cached.url,
          source: cached.source,
          attribution: cached.attribution,
        }).catch(() => {});
      }
      return () => {
        cancelled = true;
      };
    }

    if (negativePhotoCache.has(currentCacheKey)) {
      queueMicrotask(() => {
        if (!cancelled) {
          setResolvedState({ cacheKey: currentCacheKey, record: null, done: true });
        }
      });
      return () => {
        cancelled = true;
      };
    }

    fetchRealPlacePhotoRecord(placeName, city, baseMeta.wikiQuery, country).then((rec) => {
      if (cancelled) return;
      setResolvedState({ cacheKey: currentCacheKey, record: rec, done: true });
      if (rec && itemId && UUID_REGEX.test(itemId) && !persistedStopPhotoIds.has(itemId)) {
        persistedStopPhotoIds.add(itemId);
        persistStopPhotoToDb(itemId, {
          url: rec.url,
          source: rec.source,
          attribution: rec.attribution,
        }).catch(() => {});
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    placeName,
    city,
    baseMeta.wikiQuery,
    country,
    currentCacheKey,
    customPhoto,
    persistedUrl,
    hasBundledLocalCover,
    enabled,
    itemId,
  ]);

  if (customPhoto) {
    return {
      ...baseMeta,
      imageUrl: customPhoto,
      hdImageUrl: customPhoto,
      fallbackImageUrl: baseMeta.imageUrl,
      photoSource: 'custom',
      attributionText: 'รูปที่คุณเลือกเอง',
      isCustomPhoto: true,
      isLoading: false,
    };
  }

  if (persistedUrl) {
    return {
      ...baseMeta,
      imageUrl: persistedUrl,
      hdImageUrl: toHighResPlaceImageUrl(persistedUrl),
      fallbackImageUrl: baseMeta.imageUrl,
      photoSource: (options?.persistedSource as any) || 'persisted',
      attributionText: options?.persistedAttribution || undefined,
      isCustomPhoto: options?.persistedSource === 'custom',
      isLoading: false,
    };
  }

  if (hasBundledLocalCover) {
    return {
      ...baseMeta,
      hdImageUrl: baseMeta.imageUrl,
      fallbackImageUrl: buildCategoryIllustrationDataUrl('culture'),
      isLoading: false,
    };
  }

  const isForCurrentKey = resolvedState?.cacheKey === currentCacheKey;
  if (currentCacheKey && !isForCurrentKey) {
    // Still resolving real photo for the first time -> return empty imageUrl + isLoading: true (zero stock-photo flicker!)
    return {
      ...baseMeta,
      imageUrl: '',
      fallbackImageUrl: undefined,
      isLoading: true,
    };
  }

  if (isForCurrentKey && resolvedState?.record) {
    return {
      ...baseMeta,
      imageUrl: resolvedState.record.url,
      hdImageUrl: resolvedState.record.hdUrl || toHighResPlaceImageUrl(resolvedState.record.url),
      fallbackImageUrl: baseMeta.imageUrl,
      photoSource: resolvedState.record.source,
      attributionText: resolvedState.record.attribution,
      isCustomPhoto: false,
      isLoading: false,
    };
  }

  return {
    ...baseMeta,
    hdImageUrl: baseMeta.imageUrl,
    fallbackImageUrl: baseMeta.imageUrl,
    isLoading: false,
  };
}

export function triggerViewTransition(
  updateCallback: () => void,
  focusTarget?: HTMLElement | string | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    updateCallback();
    return;
  }

  const resolveTarget = (): HTMLElement | null => {
    if (!focusTarget) return null;
    if (typeof focusTarget === 'string') {
      return document.getElementById(focusTarget);
    }
    return focusTarget;
  };

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (prefersReducedMotion || typeof docWithVT.startViewTransition !== 'function') {
    updateCallback();
    const el = resolveTarget();
    if (el) {
      el.focus({ preventScroll: true });
    }
    return;
  }

  const transition = docWithVT.startViewTransition(() => {
    updateCallback();
  });

  if (transition?.finished) {
    transition.finished
      .then(() => {
        const el = resolveTarget();
        if (el) {
          el.focus({ preventScroll: true });
        }
      })
      .catch(() => {});
  }
}
