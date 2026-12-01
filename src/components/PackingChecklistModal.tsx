// src/components/PackingChecklistModal.tsx
'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Luggage,
  Check,
  Plus,
  Trash2,
  X,
  Sparkles,
  CloudSun,
  Snowflake,
  Sun,
  CloudRain,
  ShieldCheck,
  Smartphone,
  Pill,
  Shirt,
  ShoppingBag,
  PlusCircle,
  RotateCcw,
  UserCheck,
  EyeOff,
  Eye,
  Tag,
} from 'lucide-react';
import { triggerConfetti } from '@/lib/confetti';
import {
  ChecklistItem,
  PackingCategory,
  buildDefaultPackingItems,
  createCustomChecklistItem,
  cycleChecklistAssigneeById,
  findMissingStandardPackingItems,
  getPackingChecklist,
  instantiateChecklistAdditions,
  savePackingChecklist,
  subscribePackingChecklist,
  toggleChecklistItemById,
} from '@/lib/packingChecklist';
import { ModalPortal } from '@/components/ModalPortal';

export type { ChecklistItem };

type WeatherProfile = 'cold' | 'cool' | 'warm' | 'rain';

interface WeatherPreset {
  id: WeatherProfile;
  label: string;
  temp: string;
  icon: typeof Snowflake;
  advice: string;
  items: Omit<ChecklistItem, 'id'>[];
}

const CATEGORY_META: Record<
  PackingCategory,
  { label: string; shortLabel: string; icon: typeof ShieldCheck }
> = {
  docs: { label: 'เอกสาร/เงิน', shortLabel: 'เอกสาร', icon: ShieldCheck },
  tech: { label: 'ไอที/เน็ต', shortLabel: 'ไอที', icon: Smartphone },
  health: { label: 'ยา/ของใช้อาบน้ำ', shortLabel: 'ยา/ของใช้', icon: Pill },
  cloth: { label: 'เสื้อผ้า', shortLabel: 'เสื้อผ้า', icon: Shirt },
  essentials: { label: 'ของพกพา/ขากลับ', shortLabel: 'พกพา/ขากลับ', icon: ShoppingBag },
  custom: { label: 'เพิ่มเอง', shortLabel: 'อื่นๆ', icon: Tag },
};

const WEATHER_PRESETS: Record<WeatherProfile, WeatherPreset> = {
  cold: {
    id: 'cold',
    label: 'หนาวจัด / หิมะ',
    temp: '-2°C ถึง 7°C',
    icon: Snowflake,
    advice:
      'อากาศหนาวแห้งและมีลมเย็น แนะนำสวมใส่แบบ Layering พร้อมเสื้อโค้ทกันลม และพกแผ่นร้อน Kairo',
    items: [
      {
        category: 'cloth',
        title: 'เสื้อฮีทเทค (Heattech Extra/Ultra Warm) 2-3 ตัว',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
      {
        category: 'health',
        title: 'แผ่นแปะร้อนกันหนาว (Kairo) พกติดตัวและแปะเท้า',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
      {
        category: 'cloth',
        title: 'เสื้อโค้ท / ดาวน์แจ็คเก็ตขนเป็ดกันลมหนาว',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
      {
        category: 'cloth',
        title: 'ถุงมือทัชสกรีน & ผ้าพันคอเนื้อหนา / หมวกไหมพรมปิดหู',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
      {
        category: 'cloth',
        title: 'รองเท้าพื้นยึดเกาะกันลื่นบนหิมะ / น้ำแข็ง',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
      {
        category: 'health',
        title: 'ลิปมันบำรุงเข้มข้น & บอดี้โลชั่นกันผิวแตกแห้งคัน',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'หนาวจัด',
      },
    ],
  },
  cool: {
    id: 'cool',
    label: 'เย็นสบาย / ใบไม้ร่วง-ผลิ',
    temp: '10°C ถึง 19°C',
    icon: CloudSun,
    advice: 'กลางวันเดินสบาย กลางคืนอากาศเย็นลง แนะนำเสื้อแจ็คเก็ตหรือคาร์ดิแกนที่ถอดสะดวก',
    items: [
      {
        category: 'cloth',
        title: 'เสื้อแจ็คเก็ต / คาร์ดิแกนถอดง่าย (สำหรับอุณหภูมิเปลี่ยนเช้า-ค่ำ)',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'เย็นสบาย',
      },
      {
        category: 'health',
        title: 'หน้ากากอนามัย / สเปรย์ป้องกันละอองเกสรและฝุ่น',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'เย็นสบาย',
      },
      {
        category: 'essentials',
        title: 'แว่นตากันแดด UV400 ป้องกันแสงแดดสะท้อน',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'เย็นสบาย',
      },
      {
        category: 'essentials',
        title: 'กระบอกน้ำเก็บอุณหภูมิพกน้ำอุ่นระหว่างเดินเที่ยว',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'เย็นสบาย',
      },
    ],
  },
  warm: {
    id: 'warm',
    label: 'อบอุ่น / แดดจัด',
    temp: '25°C ถึง 34°C',
    icon: Sun,
    advice: 'แดดจัดและเดินเหงื่อออกง่าย เน้นเสื้อผ้าระบายอากาศดี ครีมกันแดด และอุปกรณ์ดับร้อน',
    items: [
      {
        category: 'health',
        title: 'ครีมกันแดดเนื้อบางเบา SPF50+ PA++++',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'แดดจัด',
      },
      {
        category: 'tech',
        title: 'พัดลมพกพา USB หรือ พัดลมคล้องคอไร้สาย',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'แดดจัด',
      },
      {
        category: 'health',
        title: 'ผ้าเย็นสูตรสดชื่น / สเปรย์เย็นฉีดเสื้อคลายร้อน',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'แดดจัด',
      },
      {
        category: 'cloth',
        title: 'เสื้อผ้าเนื้อเบา Quick-Dry ระบายเหงื่อ',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'แดดจัด',
      },
      {
        category: 'essentials',
        title: 'หมวกปีกกว้าง หรือ ร่มพับกัน UV',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'แดดจัด',
      },
    ],
  },
  rain: {
    id: 'rain',
    label: 'ฤดูฝน / ลมมรสุม',
    temp: '18°C ถึง 26°C',
    icon: CloudRain,
    advice: 'มีโอกาสเจอฝนตกและพื้นเปียกตลอดวัน ควรมีร่มกันลมแรงและซองกันน้ำสำหรับสัมภาระ',
    items: [
      {
        category: 'essentials',
        title: 'ร่มพับน้ำหนักเบาโครงต้านลมแรง หรือ เสื้อกันฝนยาว',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'ฤดูฝน',
      },
      {
        category: 'docs',
        title: 'ซองซิปกันน้ำใส่พาสปอร์ต & เอกสารสำคัญ',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'ฤดูฝน',
      },
      {
        category: 'cloth',
        title: 'ถุงเท้าสำรองเพิ่ม 2 คู่ (เผื่อเปียกฝนระหว่างวัน)',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'ฤดูฝน',
      },
      {
        category: 'essentials',
        title: 'สเปรย์ฉีดเคลือบกันน้ำสำหรับรองเท้าผ้าใบ / ถุงคลุมรองเท้า',
        checked: false,
        isAiSuggested: true,
        weatherTag: 'ฤดูฝน',
      },
    ],
  },
};

interface PackingChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  tripId: string;
  tripName?: string;
  tripCountry?: string;
  tripStartDate?: string;
  destinationCity?: string;
  memberNames?: string[];
}

export default function PackingChecklistModal({
  isOpen,
  onClose,
  tripId,
  tripName = '',
  tripCountry = '',
  tripStartDate = '',
  destinationCity = '',
  memberNames = [],
}: PackingChecklistModalProps) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PackingCategory>('essentials');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [hideChecked, setHideChecked] = useState(false);
  const [showAiAdvisor, setShowAiAdvisor] = useState(false);
  const [aiImportSuccess, setAiImportSuccess] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const tripContext = useMemo(
    () => ({ country: tripCountry, name: tripName, city: destinationCity }),
    [tripCountry, tripName, destinationCity]
  );

  // Automatically detect destination weather profile based on trip details
  const initialProfile = useMemo<WeatherProfile>(() => {
    const text = `${tripName} ${tripCountry} ${destinationCity}`.toLowerCase();

    if (
      text.includes('sapporo') ||
      text.includes('ซัปโปโร') ||
      text.includes('hokkaido') ||
      text.includes('ฮอกไกโด') ||
      text.includes('nagano') ||
      text.includes('หิมะ') ||
      text.includes('winter') ||
      text.includes('seoul') ||
      text.includes('เกาหลี')
    ) {
      return 'cold';
    }

    if (tripStartDate) {
      const month = new Date(tripStartDate).getMonth() + 1;
      if (month === 12 || month === 1 || month === 2) {
        return 'cold';
      }
      if (month >= 6 && month <= 8) {
        return 'warm';
      }
    }

    if (
      text.includes('okinawa') ||
      text.includes('โอกินาวา') ||
      text.includes('bangkok') ||
      text.includes('phuket') ||
      text.includes('singapore') ||
      text.includes('summer')
    ) {
      return 'warm';
    }

    return 'cool';
  }, [tripName, tripCountry, destinationCity, tripStartDate]);

  const [profileOverride, setProfileOverride] = useState<WeatherProfile | null>(null);
  const selectedProfile = profileOverride ?? initialProfile;

  useEffect(() => {
    if (!tripId) return;
    let active = true;
    const syncLocal = () => {
      if (active) setItems(getPackingChecklist(tripId, tripContext));
    };
    queueMicrotask(syncLocal);
    const unsub = subscribePackingChecklist(syncLocal);
    return () => {
      active = false;
      unsub();
    };
  }, [tripId, tripContext]);

  const saveItems = (updated: ChecklistItem[], deletedIds?: string[]) => {
    setItems(updated);
    savePackingChecklist(tripId, updated, deletedIds ? { deletedIds } : undefined);
  };

  const toggleCheck = (id: string) => {
    const updated = toggleChecklistItemById(items, id);
    saveItems(updated);

    const allChecked = updated.length > 0 && updated.every((i) => i.checked);
    if (allChecked) {
      triggerConfetti();
    }
  };

  const cycleAssignee = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (memberNames.length === 0) return;
    saveItems(cycleChecklistAssigneeById(items, id, memberNames));
  };

  const handleSelectCategoryTab = (cat: string) => {
    setActiveCategory(cat);
    if (cat !== 'all') {
      setNewCategory(cat as PackingCategory);
    }
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const targetCategory: PackingCategory =
      activeCategory !== 'all' ? (activeCategory as PackingCategory) : newCategory;

    const newItem = createCustomChecklistItem(newTitle, targetCategory);
    saveItems([...items, newItem]);
    setNewTitle('');
  };

  const handleDeleteItem = (id: string) => {
    const updated = items.filter((it) => it.id !== id);
    saveItems(updated, [id]);
  };

  const missingStandardItems = useMemo(
    () => findMissingStandardPackingItems(items, tripContext),
    [items, tripContext]
  );

  const handleTopUpStandardItems = () => {
    if (missingStandardItems.length === 0) return;
    const additions = instantiateChecklistAdditions(missingStandardItems, 'std_topup');
    saveItems([...items, ...additions]);
  };

  const handleResetDefaults = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    const deletedIds = items.map((i) => i.id);
    const fresh = buildDefaultPackingItems(tripContext);
    setConfirmReset(false);
    saveItems(fresh, deletedIds);
  };

  const handleImportAiItems = () => {
    const preset = WEATHER_PRESETS[selectedProfile];
    const existingTitles = new Set(items.map((i) => i.title.toLowerCase().trim()));
    const candidates = preset.items.filter(
      (presetItem) => !existingTitles.has(presetItem.title.toLowerCase().trim())
    );
    const newAiItems = instantiateChecklistAdditions(candidates, `ai_${selectedProfile}`);

    if (newAiItems.length > 0) {
      saveItems([...items, ...newAiItems]);
    }
    setAiImportSuccess(true);
    setTimeout(() => setAiImportSuccess(false), 2500);
  };

  const completedCount = useMemo(() => items.filter((i) => i.checked).length, [items]);
  const progressPercent = useMemo(
    () => (items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0),
    [completedCount, items]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const it of items) {
      counts[it.category] = (counts[it.category] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((i) => {
      if (activeCategory !== 'all' && i.category !== activeCategory) return false;
      if (hideChecked && i.checked) return false;
      return true;
    });
  }, [items, activeCategory, hideChecked]);

  const currentPreset = WEATHER_PRESETS[selectedProfile];
  const WeatherIconComponent = currentPreset.icon;

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 overflow-y-auto overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none modal-safe-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="จัดกระเป๋าและเอกสารเดินทาง"
      >
        <div className="my-auto w-full max-w-xl rounded-2xl sm:rounded-3xl bg-white dark:bg-[#161c27] p-4 sm:p-6 shadow-2xl border border-slate-200/90 dark:border-[#24324a] max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 space-y-3.5 modal-safe-card">
          {/* Header */}
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-[#24324a] shrink-0 gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
                <Luggage className="h-5 w-5" strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    จัดกระเป๋า & เอกสารเดินทาง
                  </h2>
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-full border border-blue-200/60 dark:border-blue-900/60">
                    {progressPercent}% เสร็จแล้ว
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                  เช็กลิสต์ของสำคัญก่อนเดินทาง{' '}
                  {destinationCity || tripName ? `(${destinationCity || tripName})` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างจัดกระเป๋า"
              className="min-h-[44px] min-w-[44px] p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer flex items-center justify-center shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Weather Intelligence Section Banner */}
          <div className="rounded-2xl border border-blue-100 dark:border-[#24324a] bg-blue-50/50 dark:bg-[#1a202c]/80 p-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <WeatherIconComponent className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                    สภาพอากาศปลายทาง: {currentPreset.label}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    อุณหภูมิคาดการณ์ {currentPreset.temp}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAiAdvisor(!showAiAdvisor)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-white dark:bg-[#161c27] text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 transition-colors flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{showAiAdvisor ? 'ซ่อนคำแนะนำ' : 'ของแนะนำตามอากาศ'}</span>
              </button>
            </div>

            {showAiAdvisor && (
              <div className="pt-2 border-t border-blue-200/50 dark:border-[#24324a] space-y-2.5 animate-in fade-in duration-200">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {(Object.keys(WEATHER_PRESETS) as WeatherProfile[]).map((pKey) => {
                    const p = WEATHER_PRESETS[pKey];
                    const Icon = p.icon;
                    const isSelected = selectedProfile === pKey;
                    return (
                      <button
                        key={pKey}
                        type="button"
                        onClick={() => setProfileOverride(pKey)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-white dark:bg-[#161c27] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#24324a]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#161c27]/90 border border-blue-200/60 dark:border-[#24324a] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <span className="font-bold text-slate-800 dark:text-slate-200 block mb-0.5">
                    คำแนะนำการเตรียมตัว:
                  </span>
                  {currentPreset.advice}
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    ไอเทมตามสภาพอากาศ {currentPreset.items.length} รายการ
                  </span>
                  <button
                    type="button"
                    onClick={handleImportAiItems}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                  >
                    {aiImportSuccess ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                        <span>เพิ่มเข้าเช็กลิสต์แล้ว!</span>
                      </>
                    ) : (
                      <>
                        <PlusCircle className="h-3.5 w-3.5" />
                        <span>เพิ่มของตามอากาศลงลิสต์</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* One-Click Top-Up Banner if existing trip has older 15-item list */}
          {missingStandardItems.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                มีของจำเป็นที่มักลืมอีก <strong>{missingStandardItems.length} รายการ</strong> (เงินสด/บัตรรถไฟ, ของเหลว &lt;=100ml, ถุงผ้า, ตาชั่งกระเป๋า)
              </span>
              <button
                type="button"
                onClick={handleTopUpStandardItems}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>เติมให้ครบ</span>
              </button>
            </div>
          )}

          {/* Progress Bar + Quick Filter Actions */}
          <div className="space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>
                เตรียมของแล้ว {completedCount} / {items.length} รายการ
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHideChecked((v) => !v)}
                  className={`px-2 py-0.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    hideChecked
                      ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {hideChecked ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  <span>{hideChecked ? 'แสดงทั้งหมด' : 'ซ่อนที่จัดแล้ว'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className={`px-2 py-0.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    confirmReset
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
                  }`}
                  title="รีเซ็ตกลับเป็นรายการเริ่มต้นใหม่ทั้งหมด"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{confirmReset ? 'กดยืนยันรีเซ็ต' : 'รีเซ็ต'}</span>
                </button>
              </div>
            </div>
            <div className="w-full bg-slate-100 dark:bg-[#1a202c] rounded-full h-2 overflow-hidden border border-slate-200/50 dark:border-transparent">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  progressPercent === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => handleSelectCategoryTab('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                activeCategory === 'all'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-[#1a202c] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#252f48]'
              }`}
            >
              ทั้งหมด ({categoryCounts.all || 0})
            </button>
            {(Object.keys(CATEGORY_META) as PackingCategory[]).map((catKey) => {
              const count = categoryCounts[catKey] || 0;
              if (catKey === 'custom' && count === 0) return null;
              const meta = CATEGORY_META[catKey];
              const Icon = meta.icon;
              const isSelected = activeCategory === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => handleSelectCategoryTab(catKey)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-[#1a202c] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#252f48]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>
                    {meta.shortLabel} ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* List of Checklist Items */}
          <div className="overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar flex-1 min-h-0 space-y-2 pr-1">
            {filteredItems.map((item) => {
              const catMeta = CATEGORY_META[item.category] || CATEGORY_META.custom;
              return (
                <div
                  key={item.id}
                  onClick={() => toggleCheck(item.id)}
                  className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-2.5 cursor-pointer group select-none ${
                    item.checked
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50 text-slate-500 dark:text-slate-400'
                      : 'bg-slate-50/70 dark:bg-[#1a202c]/60 border-slate-200 dark:border-[#24324a] text-slate-900 dark:text-white hover:border-blue-400 dark:hover:border-blue-500'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-lg flex items-center justify-center transition-all shrink-0 ${
                        item.checked
                          ? 'bg-emerald-500 text-white shadow-2xs'
                          : 'border-2 border-slate-300 dark:border-[#24324a]'
                      }`}
                    >
                      {item.checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span
                        className={`block text-sm font-medium leading-snug ${
                          item.checked ? 'line-through opacity-75' : ''
                        }`}
                      >
                        {item.title}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {activeCategory === 'all' && (
                          <span className="text-xs font-medium px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {catMeta.shortLabel}
                          </span>
                        )}
                        {item.weatherTag && (
                          <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                            {item.weatherTag}
                          </span>
                        )}
                        {memberNames.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => cycleAssignee(item.id, e)}
                            title="แตะเพื่อระบุชื่อผู้รับผิดชอบพกของชิ้นนี้"
                            className={`text-xs font-semibold px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              item.assignee
                                ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300'
                                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-indigo-600'
                            }`}
                          >
                            <UserCheck className="h-3 w-3" />
                            <span>{item.assignee || 'ระบุผู้พก'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteItem(item.id);
                    }}
                    aria-label={`ลบรายการ ${item.title}`}
                    className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                    title="ลบรายการนี้"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}

            {filteredItems.length === 0 && (
              <div className="text-center py-8 text-sm text-slate-400 dark:text-slate-500">
                {hideChecked && items.length > 0
                  ? 'จัดของในหมวดนี้ครบทุกรายการแล้ว!'
                  : 'ยังไม่มีรายการในหมวดนี้'}
              </div>
            )}
          </div>

          {/* Add Custom Item Input + Category Selector */}
          <form
            onSubmit={handleAddItem}
            className="space-y-2 pt-2.5 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-[#24324a] shrink-0"
          >
            {activeCategory === 'all' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                  หมวด:
                </span>
                {(Object.keys(CATEGORY_META) as PackingCategory[]).map((catKey) => {
                  const isSel = newCategory === catKey;
                  return (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => setNewCategory(catKey)}
                      className={`px-2 py-0.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-[#1a202c] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {CATEGORY_META[catKey].shortLabel}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="เพิ่มของที่ต้องเตรียม เช่น กล้องฟิล์ม, หมอนรองคอ..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="flex-1 min-w-0 p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#0d131f] text-slate-900 dark:text-white text-base outline-none focus:border-blue-500 font-medium"
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>เพิ่ม</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
