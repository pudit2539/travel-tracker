// src/components/trip-detail/modals/ActivityFormModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Bus, MapPin, Trash2, X } from 'lucide-react';
import { KANSAI_TRANSIT_SUGGESTIONS } from '@/lib/smartTimeline';

export interface ActivityFormState {
  date_label: string;
  time_slot: string;
  city: string;
  main_place: string;
  main_place_links: string[];
  food_recommendations: Array<{ name: string; link: string }>;
  backup_plans: Array<{ text: string; link: string }>;
  transport_info: string;
  platform: string;
  best_route_tip: string;
  insert_after_order: number | null;
}

interface ActivityFormModalProps {
  isOpen: boolean;
  mounted: boolean;
  editingActivity: any;
  savingActivity: boolean;
  activityForm: ActivityFormState;
  setActivityForm: React.Dispatch<React.SetStateAction<ActivityFormState>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const ActivityFormModal = React.memo(function ActivityFormModal({
  isOpen,
  mounted,
  editingActivity,
  savingActivity,
  activityForm,
  setActivityForm,
  onClose,
  onSubmit,
}: ActivityFormModalProps) {
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
    }
  }, [isOpen, editingActivity?.id]);

  if (!isOpen || !mounted) return null;

  const canAdvance = Boolean(activityForm.date_label.trim() && activityForm.main_place.trim());

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center backdrop-blur-md bg-black/80 p-0 sm:p-4 overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-slate-200/90 dark:border-[#24324a] glow-blue max-h-[92dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
        {/* Header + 2-Step Switcher */}
        <div className="p-4 sm:p-5 pb-3 border-b border-slate-200/90 dark:border-[#24324a] shrink-0 space-y-3">
          <div className="flex justify-between items-center gap-2">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
              {editingActivity ? 'แก้ไขกิจกรรมในแผนเที่ยว' : 'เพิ่มกิจกรรมในแผนเที่ยว'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-[#0d131f] border border-slate-200/80 dark:border-[#24324a]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                step === 1
                  ? 'bg-white dark:bg-[#161c27] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MapPin className="h-4 w-4 shrink-0" />
              <span>1. ข้อมูลหลัก</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                step === 2
                  ? 'bg-white dark:bg-[#161c27] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bus className="h-4 w-4 shrink-0" />
              <span>2. การเดินทางและหมายเหตุ</span>
            </button>
          </div>
        </div>

        <form
          id="activity-form"
          onSubmit={onSubmit}
          className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain flex-1 min-h-0 custom-scrollbar space-y-4"
        >
          {step === 1 ? (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                    วันที่เดินทาง *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น 4 ธ.ค."
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                    value={activityForm.date_label}
                    onChange={(e) => setActivityForm({ ...activityForm, date_label: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                    ช่วงเวลา
                  </label>
                  <input
                    type="text"
                    placeholder="09:00 - 11:30"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                    value={activityForm.time_slot}
                    onChange={(e) => setActivityForm({ ...activityForm, time_slot: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                  ชื่อสถานที่หลัก *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น วัดน้ำใส Kiyomizu-dera"
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-bold transition-all"
                  value={activityForm.main_place}
                  onChange={(e) => setActivityForm({ ...activityForm, main_place: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                  เมืองหรือย่าน
                </label>
                <input
                  type="text"
                  placeholder="เช่น เกียวโต / นัมบะ"
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                  value={activityForm.city}
                  onChange={(e) => setActivityForm({ ...activityForm, city: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                  ลิงก์แผนที่ (ถ้ามี)
                </label>
                {activityForm.main_place_links.map((link, lIdx) => (
                  <div key={lIdx} className="flex gap-2 mb-2">
                    <input
                      type="url"
                      placeholder="https://maps.app.goo.gl/..."
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                      value={link}
                      onChange={(e) => {
                        const updated = [...activityForm.main_place_links];
                        updated[lIdx] = e.target.value;
                        setActivityForm({ ...activityForm, main_place_links: updated });
                      }}
                    />
                    {activityForm.main_place_links.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = activityForm.main_place_links.filter((_, i) => i !== lIdx);
                          setActivityForm({ ...activityForm, main_place_links: updated });
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-xl hover:bg-slate-100 dark:hover:bg-[#1a202c] cursor-pointer"
                        title="ลบลิงก์"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              <div className="p-3.5 rounded-2xl bg-blue-50/30 dark:bg-[#1a202c] border border-blue-100 dark:border-[#24324a] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                      ชานชาลา / ทางออก
                    </label>
                    <input
                      type="text"
                      placeholder="ชานชาลา 3 / ทางออก 4"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                      value={activityForm.platform}
                      onChange={(e) => setActivityForm({ ...activityForm, platform: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                      จุดขึ้นรถแนะนำ
                    </label>
                    <input
                      type="text"
                      placeholder="ตู้ 4 ใกล้บันไดเลื่อน"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                      value={activityForm.best_route_tip}
                      onChange={(e) =>
                        setActivityForm({ ...activityForm, best_route_tip: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                    สายรถไฟ / วิธีเดินทาง
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น สาย Midosuji ลง Namba"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                    value={activityForm.transport_info}
                    onChange={(e) => setActivityForm({ ...activityForm, transport_info: e.target.value })}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {KANSAI_TRANSIT_SUGGESTIONS.filter((s) => s.category === 'route-template')
                      .slice(0, 4)
                      .map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() =>
                            setActivityForm({ ...activityForm, transport_info: tpl.insertText })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#161c27] hover:bg-blue-50 dark:hover:bg-blue-950/40 text-slate-700 dark:text-slate-300 border border-blue-200/70 dark:border-[#24324a] text-xs font-bold cursor-pointer transition-all"
                        >
                          {tpl.badge} {tpl.label}
                        </button>
                      ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                    ร้านอาหารใกล้เคียง
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Ichiran Ramen"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                    value={activityForm.food_recommendations[0]?.name || ''}
                    onChange={(e) => {
                      const next = [...activityForm.food_recommendations];
                      next[0] = { ...(next[0] || { link: '' }), name: e.target.value };
                      setActivityForm({ ...activityForm, food_recommendations: next });
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-800 dark:text-slate-200">
                    แผนสำรอง (กรณีฝนตก)
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น เดินห้างใกล้สถานี"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#1a202c] text-slate-900 dark:text-white text-base outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-medium transition-all"
                    value={activityForm.backup_plans[0]?.text || ''}
                    onChange={(e) => {
                      const next = [...activityForm.backup_plans];
                      next[0] = { ...(next[0] || { link: '' }), text: e.target.value };
                      setActivityForm({ ...activityForm, backup_plans: next });
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="p-3.5 sm:p-4 px-4 sm:px-5 border-t border-slate-200/90 dark:border-[#24324a] flex items-center gap-2.5 bg-slate-50/95 dark:bg-[#1a202c]/95 backdrop-blur-md shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#161c27] cursor-pointer transition-colors min-h-[44px] inline-flex items-center gap-1.5 touch-manipulation"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>ย้อนกลับ</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#161c27] cursor-pointer transition-colors min-h-[44px] touch-manipulation"
            >
              ยกเลิก
            </button>
          )}

          {step === 1 && !editingActivity && (
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={!canAdvance}
              className="px-4 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs sm:text-sm font-bold disabled:opacity-40 cursor-pointer transition-all min-h-[44px] inline-flex items-center gap-1.5 touch-manipulation"
            >
              <span>ขั้นถัดไป</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}

          <button
            type="submit"
            form="activity-form"
            disabled={savingActivity || !canAdvance}
            className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-black shadow-md shadow-blue-500/25 disabled:opacity-50 cursor-pointer active:scale-95 transition-all min-h-[44px] touch-manipulation"
          >
            {savingActivity ? 'กำลังบันทึก...' : 'บันทึกกิจกรรม'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
});

export default ActivityFormModal;
