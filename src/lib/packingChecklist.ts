import { syncTripMetadataToSupabase } from '@/lib/tripMetadata';

export type PackingCategory = 'docs' | 'tech' | 'health' | 'cloth' | 'essentials' | 'custom';

export interface ChecklistItem {
  id: string;
  category: PackingCategory;
  title: string;
  checked: boolean;
  isAiSuggested?: boolean;
  weatherTag?: string;
  assignee?: string;
  updatedAt?: number;
}

export interface PackingTripContext {
  country?: string;
  name?: string;
  city?: string;
}

function resolveImmigrationDocTitle(ctx?: PackingTripContext): string {
  const hay = `${ctx?.country || ''} ${ctx?.name || ''} ${ctx?.city || ''}`.toLowerCase();
  if (
    hay.includes('japan') ||
    hay.includes('ญี่ปุ่น') ||
    hay.includes('osaka') ||
    hay.includes('kyoto') ||
    hay.includes('tokyo') ||
    hay.includes('โอซาก้า') ||
    hay.includes('เกียวโต') ||
    hay.includes('โตเกียว') ||
    hay.includes('ฟุกุโอกะ') ||
    hay.includes('ฮอกไกโด')
  ) {
    return 'ลงทะเบียน Visit Japan Web (แคป QR Code ตม. & ศุลกากร)';
  }
  if (hay.includes('korea') || hay.includes('เกาหลี') || hay.includes('seoul') || hay.includes('โซล')) {
    return 'ลงทะเบียน K-ETA / ใบ ตม. ออนไลน์เกาหลี (ตามเงื่อนไขล่าสุด)';
  }
  if (hay.includes('taiwan') || hay.includes('ไต้หวัน') || hay.includes('taipei') || hay.includes('ไทเป')) {
    return 'กรอกใบ ตม. ออนไลน์ Taiwan Arrival Card ล่วงหน้า';
  }
  if (hay.includes('singapore') || hay.includes('สิงคโปร์')) {
    return 'กรอก SG Arrival Card ล่วงหน้าไม่เกิน 3 วันก่อนเดินทาง';
  }
  if (hay.includes('china') || hay.includes('จีน') || hay.includes('shanghai') || hay.includes('beijing')) {
    return 'เตรียมแอป Alipay / WeChat Pay ผูกบัตร & เอกสารเข้าเมืองจีน';
  }
  return 'ลงทะเบียนใบ ตม. ออนไลน์ / เอกสารวีซ่าประเทศปลายทาง (ถ้ามี)';
}

function resolveTransitCardTitle(ctx?: PackingTripContext): string {
  const hay = `${ctx?.country || ''} ${ctx?.name || ''} ${ctx?.city || ''}`.toLowerCase();
  if (
    hay.includes('japan') ||
    hay.includes('ญี่ปุ่น') ||
    hay.includes('osaka') ||
    hay.includes('kyoto') ||
    hay.includes('tokyo') ||
    hay.includes('โอซาก้า') ||
    hay.includes('เกียวโต') ||
    hay.includes('โตเกียว')
  ) {
    return 'บัตรแตะรถไฟ ICOCA / Suica (หรือเพิ่มใน Apple Wallet) & พาสเดินทาง';
  }
  if (hay.includes('korea') || hay.includes('เกาหลี') || hay.includes('seoul') || hay.includes('โซล')) {
    return 'บัตรแตะรถไฟ T-money / WOWPASS สำหรับเดินทางและซื้อของ';
  }
  if (hay.includes('taiwan') || hay.includes('ไต้หวัน') || hay.includes('taipei')) {
    return 'บัตร EasyCard / iPASS สำหรับรถไฟฟ้าและร้านสะดวกซื้อ';
  }
  return 'บัตรโดยสารรถไฟ/ขนส่งสาธารณะของเมืองปลายทาง';
}

export function getStandardPackingTemplate(ctx?: PackingTripContext): Omit<ChecklistItem, 'id'>[] {
  return [
    // 1. เอกสาร & การเงิน (docs)
    { category: 'docs', title: 'หนังสือเดินทาง (Passport) อายุเหลือเกิน 6 เดือน', checked: false },
    { category: 'docs', title: 'รูปถ่าย/สำเนาหน้าพาสปอร์ตเก็บแยกใบและในมือถือ (เผื่อ Tax-Free / ฉุกเฉิน)', checked: false },
    { category: 'docs', title: resolveImmigrationDocTitle(ctx), checked: false },
    { category: 'docs', title: 'กรมธรรม์ประกันการเดินทางต่างประเทศ (Travel Insurance)', checked: false },
    { category: 'docs', title: 'ตั๋วเครื่องบิน E-Ticket & ใบจองโรงแรมครบทุกคืน', checked: false },
    { category: 'docs', title: 'บัตร Travel Card / บัตรเครดิต (เปิดใช้จ่ายต่างประเทศแล้ว)', checked: false },
    { category: 'docs', title: 'เงินสดสกุลปลายทางสำรอง + กระเป๋าใส่เหรียญหยิบง่าย', checked: false },
    { category: 'docs', title: resolveTransitCardTitle(ctx), checked: false },

    // 2. ไอที & เน็ต (tech)
    { category: 'tech', title: 'eSIM / ซิมเน็ตโรมมิ่ง หรือ Pocket WiFi', checked: false },
    { category: 'tech', title: 'Power Bank ไม่เกิน 100Wh (พกขึ้นเครื่อง ห้ามโหลดใต้ท้องเครื่อง)', checked: false },
    { category: 'tech', title: 'หัวแปลงปลั๊กไฟ (Universal Adapter) + ปลั๊กพ่วงเล็ก', checked: false },
    { category: 'tech', title: 'สายชาร์จมือถือ / นาฬิกา / กล้องถ่ายรูป & เมมโมรี่การ์ด', checked: false },

    // 3. ยา & ของใช้ส่วนตัว (health)
    { category: 'health', title: 'ยาประจำตัว (พร้อมฉลากยา) + ยาสามัญ (พารา/แก้แพ้/แก้ท้องเสีย/พลาสเตอร์)', checked: false },
    { category: 'health', title: 'แปรงสีฟัน สกินแคร์ & ของเหลวพกขึ้นเครื่องขวดละไม่เกิน 100 ml (ใส่ถุงซิปใส)', checked: false },
    { category: 'health', title: 'แผ่นแปะแก้ปวดเมื่อยขา/เท้า (สำหรับเดินวันละ 15,000+ ก้าว)', checked: false },
    { category: 'health', title: 'ลิปมัน & ครีมทามือ/ทาผิวป้องกันอากาศแห้ง', checked: false },
    { category: 'health', title: 'ทิชชู่เปียก / ทิชชู่แห้ง & สเปรย์แอลกอฮอล์พกติดตัว', checked: false },

    // 4. เสื้อผ้า & รองเท้า (cloth)
    { category: 'cloth', title: 'ชุดชั้นใน ถุงเท้า & ชุดนอนครบตามจำนวนคืน', checked: false },
    { category: 'cloth', title: 'เสื้อโค้ท / เสื้อแจ็คเก็ตกันลมตามอุณหภูมิปลายทาง', checked: false },
    { category: 'cloth', title: 'รองเท้าผ้าใบคู่ที่ใส่ชินเท้าแล้ว (เดินไกลไม่กัดเท้า)', checked: false },

    // 5. ของพกพา & ขากลับ (essentials)
    { category: 'essentials', title: 'ถุงผ้าพับได้พกติดกระเป๋า (ร้านค้าส่วนใหญ่คิดค่าถุงพลาสติก)', checked: false },
    { category: 'essentials', title: 'ร่มพับน้ำหนักเบา หรือ เสื้อกันฝนพกพา', checked: false },
    { category: 'essentials', title: 'ตาชั่งกระเป๋าเดินทางพกพา (เช็กน้ำหนักก่อนไปสนามบินขากลับ)', checked: false },
    { category: 'essentials', title: 'กระเป๋าพับเสริม / ถุงสูญญากาศใส่ของฝากขากลับ & ถุงแยกผ้าใช้แล้ว', checked: false },
  ];
}

export const DEFAULT_PACKING_ITEMS: Omit<ChecklistItem, 'id'>[] = getStandardPackingTemplate({
  country: 'Japan',
});

const STORAGE_PREFIX = 'travel_tracker_packing_';
export const PACKING_UPDATED_EVENT = 'travel_tracker_packing_updated';

export function buildDefaultPackingItems(ctx?: PackingTripContext): ChecklistItem[] {
  const now = Date.now();
  return getStandardPackingTemplate(ctx).map((it, idx) => ({
    ...it,
    id: `default_${idx}_${now}`,
    updatedAt: now,
  }));
}

export function toggleChecklistItemById(items: ChecklistItem[], id: string): ChecklistItem[] {
  const now = Date.now();
  return items.map((it) => (it.id === id ? { ...it, checked: !it.checked, updatedAt: now } : it));
}

export function cycleChecklistAssigneeById(
  items: ChecklistItem[],
  id: string,
  memberNames: string[]
): ChecklistItem[] {
  if (memberNames.length === 0) return items;
  const pool = ['', ...memberNames];
  const now = Date.now();
  return items.map((it) => {
    if (it.id !== id) return it;
    const idx = pool.indexOf(it.assignee || '');
    const nextAssignee = pool[(idx + 1) % pool.length] || undefined;
    return { ...it, assignee: nextAssignee, updatedAt: now };
  });
}

export function createCustomChecklistItem(
  title: string,
  category: PackingCategory
): ChecklistItem {
  const now = Date.now();
  return {
    id: `custom_${now}`,
    category,
    title: title.trim(),
    checked: false,
    updatedAt: now,
  };
}

export function instantiateChecklistAdditions(
  templates: Omit<ChecklistItem, 'id'>[],
  prefix: string
): ChecklistItem[] {
  const now = Date.now();
  return templates.map((it, idx) => ({
    ...it,
    id: `${prefix}_${now}_${idx}`,
    updatedAt: now,
  }));
}

/**
 * Finds standard essentials not yet present in an existing trip's checklist
 * (matched loosely by core keywords so we never duplicate items the user already has).
 */
export function findMissingStandardPackingItems(
  existingItems: ChecklistItem[],
  ctx?: PackingTripContext
): Omit<ChecklistItem, 'id'>[] {
  const joinedExisting = existingItems.map((i) => i.title.toLowerCase()).join(' || ');
  const keywordAnchors: Array<{ matchAny: string[]; item: Omit<ChecklistItem, 'id'> }> = [
    {
      matchAny: ['สำเนาหน้าพาสปอร์ต', 'รูปถ่าย/สำเนา'],
      item: {
        category: 'docs',
        title: 'รูปถ่าย/สำเนาหน้าพาสปอร์ตเก็บแยกใบและในมือถือ (เผื่อ Tax-Free / ฉุกเฉิน)',
        checked: false,
      },
    },
    {
      matchAny: ['เงินสด', 'กระเป๋าใส่เหรียญ'],
      item: {
        category: 'docs',
        title: 'เงินสดสกุลปลายทางสำรอง + กระเป๋าใส่เหรียญหยิบง่าย',
        checked: false,
      },
    },
    {
      matchAny: ['icoca', 'suica', 't-money', 'easycard', 'บัตรแตะรถไฟ', 'บัตรโดยสารรถไฟ'],
      item: {
        category: 'docs',
        title: resolveTransitCardTitle(ctx),
        checked: false,
      },
    },
    {
      matchAny: ['100 ml', '100ml', 'แปรงสีฟัน', 'ของเหลวพกขึ้นเครื่อง'],
      item: {
        category: 'health',
        title: 'แปรงสีฟัน สกินแคร์ & ของเหลวพกขึ้นเครื่องขวดละไม่เกิน 100 ml (ใส่ถุงซิปใส)',
        checked: false,
      },
    },
    {
      matchAny: ['ทิชชู่เปียก', 'แอลกอฮอล์'],
      item: {
        category: 'health',
        title: 'ทิชชู่เปียก / ทิชชู่แห้ง & สเปรย์แอลกอฮอล์พกติดตัว',
        checked: false,
      },
    },
    {
      matchAny: ['ชุดชั้นใน', 'ชุดนอน'],
      item: {
        category: 'cloth',
        title: 'ชุดชั้นใน ถุงเท้า & ชุดนอนครบตามจำนวนคืน',
        checked: false,
      },
    },
    {
      matchAny: ['ถุงผ้า', 'คิดค่าถุง'],
      item: {
        category: 'essentials',
        title: 'ถุงผ้าพับได้พกติดกระเป๋า (ร้านค้าส่วนใหญ่คิดค่าถุงพลาสติก)',
        checked: false,
      },
    },
    {
      matchAny: ['ตาชั่งกระเป๋า'],
      item: {
        category: 'essentials',
        title: 'ตาชั่งกระเป๋าเดินทางพกพา (เช็กน้ำหนักก่อนไปสนามบินขากลับ)',
        checked: false,
      },
    },
    {
      matchAny: ['กระเป๋าพับเสริม', 'ถุงสูญญากาศ', 'ถุงแยกผ้า'],
      item: {
        category: 'essentials',
        title: 'กระเป๋าพับเสริม / ถุงสูญญากาศใส่ของฝากขากลับ & ถุงแยกผ้าใช้แล้ว',
        checked: false,
      },
    },
  ];

  return keywordAnchors
    .filter((entry) => !entry.matchAny.some((kw) => joinedExisting.includes(kw.toLowerCase())))
    .map((entry) => entry.item);
}

export function getPackingChecklist(tripId?: string, ctx?: PackingTripContext): ChecklistItem[] {
  if (typeof window === 'undefined' || !tripId) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tripId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  const initial = buildDefaultPackingItems(ctx);
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${tripId}`, JSON.stringify(initial));
  } catch {
    // ignore storage errors
  }
  return initial;
}

export function savePackingChecklist(
  tripId: string | undefined,
  updated: ChecklistItem[],
  options?: { skipRemoteSync?: boolean; deletedIds?: string[] }
): ChecklistItem[] {
  if (!tripId) return updated;
  if (typeof window !== 'undefined') {
    try {
      const key = `${STORAGE_PREFIX}${tripId}`;
      const serialized = JSON.stringify(updated);
      if (localStorage.getItem(key) !== serialized) {
        localStorage.setItem(key, serialized);
      }
      window.dispatchEvent(new CustomEvent(PACKING_UPDATED_EVENT, { detail: { tripId } }));
    } catch {
      // ignore storage errors
    }
  }
  if (!options?.skipRemoteSync) {
    const now = Date.now();
    const deletedEntityIds =
      options?.deletedIds && options.deletedIds.length > 0
        ? Object.fromEntries(options.deletedIds.map((id) => [id, now]))
        : undefined;
    void syncTripMetadataToSupabase(tripId, {
      packingChecklist: updated,
      ...(deletedEntityIds ? { deletedEntityIds } : {}),
    });
  }
  return updated;
}

export function hydratePackingChecklistFromSupabase(tripId: string, remoteItems: unknown): boolean {
  if (typeof window === 'undefined' || !tripId || !Array.isArray(remoteItems)) return false;
  try {
    const key = `${STORAGE_PREFIX}${tripId}`;
    const serialized = JSON.stringify(remoteItems);
    if (localStorage.getItem(key) === serialized) return false;
    localStorage.setItem(key, serialized);
    window.dispatchEvent(new CustomEvent(PACKING_UPDATED_EVENT, { detail: { tripId } }));
    return true;
  } catch {
    return false;
  }
}

export function subscribePackingChecklist(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener(PACKING_UPDATED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(PACKING_UPDATED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
