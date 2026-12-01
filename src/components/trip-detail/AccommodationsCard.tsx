// src/components/trip-detail/AccommodationsCard.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  Building, ChevronDown, ChevronUp, Plus, Edit3, Trash2, 
  MapPin, Moon, ExternalLink, Copy, Check, 
  Receipt, FileText, CheckCircle2,
  X, AlertCircle, BookmarkCheck, Upload, Eye, Download, Image as ImageIcon,
  Loader2, Clock, Camera
} from 'lucide-react';
import { toast } from 'sonner';
import { 
  AccommodationStay, 
  AccommodationVoucherFile,
  getAccommodations, 
  addAccommodation, 
  updateAccommodation, 
  deleteAccommodation,
  toggleAccommodationPaymentStatus,
  getGoogleMapsUrl,
  formatFileSize,
  downloadVoucherFile,
  syncAccommodationsToSupabase
} from '@/lib/accommodations';
import { useIsMounted } from '@/lib/useIsMounted';
import { saveLocalReceiptPhoto, getLocalReceiptPhoto, deleteLocalReceiptPhoto } from '@/lib/localReceipts';
import { uploadTripMedia, deleteTripMedia } from '@/lib/mediaStorage';
import HotelVoucherPreviewModal from './HotelVoucherPreviewModal';
import { convertToThb, convertCurrency } from '@/lib/currency';
import { copyToClipboard } from '@/lib/clipboard';
import { supabase } from '@/lib/supabase';
import { triggerConfetti } from '@/lib/confetti';
import { usePlaceVisualMeta, getResilientImageCandidates } from '@/lib/placeThumbnails';
import { fetchTripSharedSettingsFromDb } from '@/lib/tripMetadata';
import {
  CustomPlacePhotoModal,
  PlacePhotoLightboxModal,
} from '@/components/trip-detail/CustomPlacePhotoModal';

function StayPhotoBanner({
  stay,
  idx,
  mapsUrl,
  tripId,
}: {
  stay: AccommodationStay;
  idx: number;
  mapsUrl: string;
  tripId: string;
}) {
  const resolvedTripId = tripId || stay.tripId;
  const visual = usePlaceVisualMeta(stay.name, stay.city, idx, stay.id, resolvedTripId);
  const candidates = useMemo(() => getResilientImageCandidates(visual), [visual]);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const activeSrc = visual.isLoading ? null : candidates.find((u) => !failedUrls.includes(u)) || null;
  const [showLightbox, setShowLightbox] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);

  return (
    <>
      <div
        style={{ aspectRatio: '16 / 9' }}
        onClick={() => setShowLightbox(true)}
        className={`relative w-full aspect-[16/9] rounded-xl overflow-hidden bg-gradient-to-br ${visual.gradient} cursor-zoom-in group/hotelimg`}
        title="แตะเพื่อดูรูปตึกโรงแรมเต็มจอ / เปิดดูหน้าร้าน Google Street View"
      >
        {visual.isLoading && (
          <div className="absolute inset-0 bg-slate-800/45 animate-pulse pointer-events-none" />
        )}
        {activeSrc && (
          <img
            src={activeSrc}
            alt={stay.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedUrls((prev) => (prev.includes(activeSrc) ? prev : [...prev, activeSrc]))}
            className="w-full h-full object-cover group-hover/hotelimg:scale-105 transition-transform duration-500"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />
        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
          <span className="px-2 py-0.5 rounded-lg bg-black/60 text-white text-xs font-bold backdrop-blur-xs truncate">
            🏨 {visual.isCustomPhoto ? '✨ รูปที่พักของฉัน' : visual.photoSource === 'google_places' ? 'รูปจริงจาก Google Maps' : 'รูปที่พัก'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowCustomModal(true);
            }}
            className="p-1.5 rounded-lg bg-black/60 hover:bg-emerald-600 text-white border border-white/20 backdrop-blur-xs cursor-pointer transition-colors shrink-0"
            title="เปลี่ยนรูปโรงแรม (เลือกรูป Google Maps / อัปโหลด PNG)"
          >
            <Camera className="h-3 w-3" />
          </button>
        </div>
      </div>

      <CustomPlacePhotoModal
        isOpen={showCustomModal}
        onClose={() => setShowCustomModal(false)}
        placeName={stay.name}
        city={stay.city}
        itemId={stay.id}
        tripId={resolvedTripId}
        currentAutoImageUrl={visual.imageUrl}
      />

      <PlacePhotoLightboxModal
        isOpen={showLightbox}
        onClose={() => setShowLightbox(false)}
        imageUrl={visual.imageUrl}
        placeName={stay.name}
        city={stay.city}
        tagLabel="Hotel & Stay"
        emoji="🏨"
        mapsUrl={mapsUrl}
        onOpenCustomPhoto={() => setShowCustomModal(true)}
      />
    </>
  );
}

interface AccommodationsCardProps {
  tripId: string;
  tripCurrency: string;
  fxRate: number;
  members?: any[];
  currentUser?: any;
  defaultOpen?: boolean;
  tripStartDate?: string;
  tripEndDate?: string;
  onExpenseCreated?: () => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/**
 * Format Date object to local YYYY-MM-DD without timezone shifting
 */
function toLocalYMD(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get next day in YYYY-MM-DD format
 */
export function getNextDay(dateYMD?: string): string {
  if (!dateYMD) return '';
  const parts = dateYMD.split('-');
  if (parts.length === 3) {
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10) + 1);
    return toLocalYMD(d);
  }
  const d = new Date(dateYMD);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + 1);
  return toLocalYMD(d);
}

/**
 * Add days to YYYY-MM-DD date
 */
export function addDays(dateYMD: string, days: number): string {
  if (!dateYMD) return '';
  const parts = dateYMD.split('-');
  if (parts.length === 3) {
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10) + days);
    return toLocalYMD(d);
  }
  const d = new Date(dateYMD);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return toLocalYMD(d);
}

/**
 * Calculate difference in calendar days between two YYYY-MM-DD dates
 */
export function calculateDaysDifference(startYMD?: string, endYMD?: string): number {
  if (!startYMD || !endYMD) return 0;
  const sParts = startYMD.split('-');
  const eParts = endYMD.split('-');
  if (sParts.length === 3 && eParts.length === 3) {
    const dStart = new Date(parseInt(sParts[0], 10), parseInt(sParts[1], 10) - 1, parseInt(sParts[2], 10)).getTime();
    const dEnd = new Date(parseInt(eParts[0], 10), parseInt(eParts[1], 10) - 1, parseInt(eParts[2], 10)).getTime();
    if (!isNaN(dStart) && !isNaN(dEnd)) {
      return Math.round((dEnd - dStart) / (1000 * 60 * 60 * 24));
    }
  }
  const dStart = new Date(startYMD).getTime();
  const dEnd = new Date(endYMD).getTime();
  if (isNaN(dStart) || isNaN(dEnd)) return 0;
  return Math.round((dEnd - dStart) / (1000 * 60 * 60 * 24));
}

/**
 * Safely parse date into ISO YYYY-MM-DD format for PostgreSQL timestamp with time zone
 * Uses local calendar units to avoid timezone shifts (e.g. UTC+7 midnight shifting to previous day)
 */
export function sanitizeSpentAtDate(dateStr?: string): string {
  if (!dateStr || !dateStr.trim()) {
    return toLocalYMD(new Date());
  }
  const trimmed = dateStr.trim();
  // 1. If already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  // 2. Try standard Date parse without toISOString() timezone shift
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime()) && parsed.getFullYear() > 2000) {
    return toLocalYMD(parsed);
  }
  // 3. If "05-Dec" or "5-Dec" or "Dec 5"
  const currentYear = new Date().getFullYear();
  const withYear = new Date(`${trimmed} ${currentYear}`);
  if (!isNaN(withYear.getTime())) {
    return toLocalYMD(withYear);
  }
  // 4. Try month matching (e.g. 05-Dec)
  const monthMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    'ม.ค.': '01', 'ก.พ.': '02', 'มี.ค.': '03', 'เม.ย.': '04', 'พ.ค.': '05', 'มิ.ย.': '06',
    'ก.ค.': '07', 'ส.ค.': '08', 'ก.ย.': '09', 'ต.ค.': '10', 'พ.ย.': '11', 'ธ.ค.': '12'
  };
  const match = trimmed.match(/^(\d{1,2})[-/ ]([A-Za-zก-๙.]+)/i);
  if (match) {
    const day = match[1].padStart(2, '0');
    const monKey = match[2].toLowerCase().substring(0, 3);
    const mm = monthMap[monKey] || '12';
    return `${currentYear}-${mm}-${day}`;
  }
  return toLocalYMD(new Date());
}

/**
 * Format string for <input type="date" />
 */
export function toInputDateFormat(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeSpentAtDate(trimmed);
}

/**
 * Friendly display format (e.g. 05-Dec-2026)
 */
export function formatStayDateDisplay(dateStr?: string): string {
  if (!dateStr) return '-';
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parts = trimmed.split('-');
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mIdx = parseInt(month, 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${day}-${months[mIdx]}-${year}`;
    }
  }
  return trimmed;
}

export function AccommodationsCard({
  tripId,
  tripCurrency,
  fxRate,
  currentUser,
  defaultOpen = false,
  tripStartDate,
  tripEndDate,
  onExpenseCreated,
  onShowToast,
}: AccommodationsCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [stays, setStays] = useState<AccommodationStay[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Modal state for Add/Edit
  const [showModal, setShowModal] = useState(false);
  const [editingStay, setEditingStay] = useState<AccommodationStay | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const mounted = useIsMounted();

  // Form state
  const [formName, setFormName] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formCheckIn, setFormCheckIn] = useState('');
  const [formCheckOut, setFormCheckOut] = useState('');
  const [formNights, setFormNights] = useState('1');
  const [formRoomType, setFormRoomType] = useState('');
  const [formBookingRef, setFormBookingRef] = useState('');
  const [formGoogleMapsUrl, setFormGoogleMapsUrl] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCurrency, setFormCurrency] = useState(tripCurrency || 'JPY');
  const [formNotes, setFormNotes] = useState('');
  const [formAutoCreateExpense, setFormAutoCreateExpense] = useState(true);
  const [formPaymentStatus, setFormPaymentStatus] = useState<'paid' | 'unpaid'>('paid');

  // Voucher Preview Modal State
  const [previewVoucher, setPreviewVoucher] = useState<{
    file: AccommodationVoucherFile;
    hotelName: string;
  } | null>(null);

  // Form Voucher State (for Add / Edit modal)
  const [formVoucher, setFormVoucher] = useState<AccommodationVoucherFile | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);

  // Lock body scroll and listen for Escape key on mobile / iPad
  useEffect(() => {
    if (showModal && typeof document !== 'undefined') {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setShowModal(false);
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = prev;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [showModal]);

  // Load accommodations from storage and sync from Supabase (with Realtime multi-browser support)
  useEffect(() => {
    if (!tripId) return;

    const loadLatestStays = async () => {
      // 1. Initial local load
      const data = getAccommodations(tripId);
      if (data) {
        setStays(data);
      }

      // 2. Fetch latest from `public.trip_shared_settings` (P1.5: no `__meta_trip_data__` ghost rows)
      try {
        const shared = await fetchTripSharedSettingsFromDb(tripId);
        if (shared?.accommodations && Array.isArray(shared.accommodations)) {
          const hydratedStays = await Promise.all(
            shared.accommodations.map(async (stay: AccommodationStay) => {
                if (stay.voucherFile) {
                  if (!stay.voucherFile.dataUrl && !stay.voucherFile.storageUrl && stay.voucherFile.storageKey) {
                    const localData = await getLocalReceiptPhoto(stay.voucherFile.storageKey);
                    if (localData) {
                      return {
                        ...stay,
                        voucherFile: {
                          ...stay.voucherFile,
                          dataUrl: localData,
                        },
                      };
                    }
                  } else if (stay.voucherFile.dataUrl && stay.voucherFile.storageKey) {
                    saveLocalReceiptPhoto(stay.voucherFile.storageKey, stay.voucherFile.dataUrl).catch(() => {});
                  }
                }
                return stay;
              })
            );

            setStays(hydratedStays);
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem(`travel_tracker_accommodations_${tripId}`, JSON.stringify(hydratedStays));
              } catch {}
            }
        }
      } catch (err) {
        console.warn('Accommodations fetch error:', err);
      }
    };

    loadLatestStays();

    // Listen to local update events across components
    const handleLocalUpdate = (e: any) => {
      if (e.detail?.tripId === tripId && Array.isArray(e.detail?.stays)) {
        setStays(e.detail.stays);
      }
    };
    window.addEventListener('travel_tracker_accommodations_updated', handleLocalUpdate);

    // Subscribe to Supabase Realtime changes on itinerary_items for multi-browser / multi-user sync
    const channel = supabase
      .channel(`rt_accommodations_${tripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'itinerary_items',
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          loadLatestStays();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('travel_tracker_accommodations_updated', handleLocalUpdate);
      supabase.removeChannel(channel);
    };
  }, [tripId]);

  const totalNights = useMemo(() => {
    return stays.reduce((acc, s) => acc + (Number(s.nights) || 1), 0);
  }, [stays]);

  const totalCost = useMemo(() => {
    return stays.reduce((acc, s) => {
      if (!s.price) return acc;
      return acc + convertCurrency(s.price, s.currency || tripCurrency, tripCurrency, fxRate);
    }, 0);
  }, [stays, tripCurrency, fxRate]);

  // Handle date change and calculate nights automatically
  const handleCheckInChange = (val: string) => {
    setFormCheckIn(val);
    if (!val) return;

    if (formCheckOut) {
      const diff = calculateDaysDifference(val, formCheckOut);
      if (diff <= 0) {
        // Automatically shift checkout date forward so check-in is never on or after check-out
        const nights = Math.max(1, parseInt(formNights) || 1);
        const nextCheckOut = addDays(val, nights);
        setFormCheckOut(nextCheckOut);
        setFormNights(String(nights));
      } else {
        setFormNights(String(diff));
      }
    } else {
      const nights = Math.max(1, parseInt(formNights) || 1);
      setFormCheckOut(addDays(val, nights));
    }
  };

  const handleCheckOutChange = (val: string) => {
    setFormCheckOut(val);
    if (formCheckIn && val) {
      const diff = calculateDaysDifference(formCheckIn, val);
      if (diff > 0) {
        setFormNights(String(diff));
      } else {
        // Invalid: user selected checkout <= checkin
        setFormNights('0');
      }
    }
  };

  const handleNightsChange = (val: string) => {
    setFormNights(val);
    const n = parseInt(val, 10);
    if (!isNaN(n) && n > 0 && formCheckIn) {
      setFormCheckOut(addDays(formCheckIn, n));
    }
  };

  // Handle Voucher File Selection (PDF or Image) -> upload to Supabase Storage with IndexedDB fallback
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast.error('ขนาดไฟล์ต้องไม่เกิน 20 MB');
      return;
    }

    setIsReadingFile(true);
    try {
      const uploaded = await uploadTripMedia({
        tripId,
        folder: 'vouchers',
        file,
        maxWidth: 1800,
        quality: 0.86,
        cacheOffline: true,
        includeDataUrl: true,
      });

      setFormVoucher({
        name: file.name,
        type: uploaded.mimeType || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        size: file.size,
        storageKey: uploaded.storageKey,
        ...(uploaded.isRemote ? { storageUrl: uploaded.url, storagePath: uploaded.storagePath } : {}),
        ...(uploaded.dataUrl ? { dataUrl: uploaded.dataUrl } : {}),
        uploadedAt: Date.now(),
      });
    } catch {
      toast.error('เกิดข้อผิดพลาดในการอ่านหรืออัปโหลดไฟล์');
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleRemoveVoucher = () => {
    setFormVoucher(null);
  };

  // Open Preview Modal for a stay
  const handlePreviewVoucher = async (stay: AccommodationStay) => {
    if (!stay.voucherFile) return;
    let fileToPreview = stay.voucherFile;
    if (!fileToPreview.storageUrl && !fileToPreview.dataUrl && fileToPreview.storageKey) {
      const dataUrl = await getLocalReceiptPhoto(fileToPreview.storageKey);
      if (dataUrl) {
        fileToPreview = { ...fileToPreview, dataUrl };
      }
    }
    setPreviewVoucher({
      file: fileToPreview,
      hotelName: stay.name,
    });
  };

  // Download Voucher directly
  const handleDownloadVoucher = async (stay: AccommodationStay) => {
    if (!stay.voucherFile) return;
    let fileToDownload = stay.voucherFile;
    if (!fileToDownload.storageUrl && !fileToDownload.dataUrl && fileToDownload.storageKey) {
      const dataUrl = await getLocalReceiptPhoto(fileToDownload.storageKey);
      if (dataUrl) {
        fileToDownload = { ...fileToDownload, dataUrl };
      }
    }
    if (fileToDownload.storageUrl || fileToDownload.dataUrl) {
      downloadVoucherFile(fileToDownload, stay.name);
      toast.success(`ดาวน์โหลดใบจอง "${stay.name}" เรียบร้อยแล้ว 📥`);
    } else {
      toast.error('ไม่พบไฟล์เอกสารบนอุปกรณ์นี้');
    }
  };

  // Open modal for new stay
  const handleOpenAdd = () => {
    setEditingStay(null);
    setFormName('');
    setFormCity('');
    // Default to today
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    setFormCheckIn(today);
    setFormCheckOut(tomorrow);
    setFormNights('1');
    setFormRoomType('');
    setFormBookingRef('');
    setFormGoogleMapsUrl('');
    setFormPhone('');
    setFormPrice('');
    setFormCurrency(tripCurrency || 'JPY');
    setFormNotes('');
    setFormAutoCreateExpense(true);
    setFormPaymentStatus('paid');
    setFormVoucher(null);
    setShowModal(true);
  };

  // Open modal to edit existing stay
  const handleOpenEdit = (stay: AccommodationStay) => {
    setEditingStay(stay);
    setFormName(stay.name);
    setFormCity(stay.city || '');
    setFormCheckIn(toInputDateFormat(stay.checkInDate));
    setFormCheckOut(toInputDateFormat(stay.checkOutDate));
    setFormNights(String(stay.nights || 1));
    setFormRoomType(stay.roomType || '');
    setFormBookingRef(stay.bookingRef || '');
    setFormGoogleMapsUrl(stay.googleMapsUrl || '');
    setFormPhone(stay.phone || '');
    setFormPrice(stay.price ? String(stay.price) : '');
    setFormCurrency(stay.currency || tripCurrency || 'JPY');
    setFormNotes(stay.notes || '');
    setFormAutoCreateExpense(false);
    setFormPaymentStatus(stay.paymentStatus || 'paid');

    // Populate existing voucher file
    if (stay.voucherFile) {
      if (stay.voucherFile.storageUrl || stay.voucherFile.dataUrl) {
        setFormVoucher(stay.voucherFile);
      } else if (stay.voucherFile.storageKey) {
        getLocalReceiptPhoto(stay.voucherFile.storageKey).then((dataUrl) => {
          setFormVoucher({
            ...stay.voucherFile!,
            dataUrl: dataUrl || undefined,
          });
        });
      } else {
        setFormVoucher(stay.voucherFile);
      }
    } else {
      setFormVoucher(null);
    }

    setShowModal(true);
  };

  // Delete stay with guaranteed Supabase sync
  const handleDelete = async (stayId: string, stayName: string) => {
    if (confirm(`ต้องการลบข้อมูลที่พัก "${stayName}" ใช่หรือไม่?`)) {
      const updated = deleteAccommodation(tripId, stayId, stays);
      setStays(updated);
      try {
        await syncAccommodationsToSupabase(tripId, updated);
      } catch (err) {
        console.warn('Sync accommodations deletion warn:', err);
      }
      onShowToast?.(`ลบข้อมูลที่พัก "${stayName}" เรียบร้อยแล้ว 🗑️`, 'info');
    }
  };

  // Toggle payment status (Paid vs Pay Later) checklist
  const handleTogglePayment = async (stay: AccommodationStay) => {
    const updated = toggleAccommodationPaymentStatus(tripId, stay.id, stays);
    setStays(updated);
    try {
      await syncAccommodationsToSupabase(tripId, updated);
    } catch (err) {
      console.warn('Sync accommodations payment status warn:', err);
    }
    const updatedStay = updated.find((s) => s.id === stay.id);
    if (updatedStay?.paymentStatus === 'paid') {
      toast.success(`อัปเดต "${stay.name}" เป็น จ่ายเงินแล้ว ✅`);
      // If price is specified and not yet linked to an expense, ask if user wants to record it
      if (stay.price && stay.price > 0 && !stay.expenseId) {
        if (window.confirm(`ต้องการบันทึกราคา ${stay.price.toLocaleString()} ${stay.currency || tripCurrency} เป็นรายจ่ายลงในทริปด้วยเลยไหม?`)) {
          handleCreateExpenseForStay(updatedStay);
        }
      }
    } else {
      toast.info(`อัปเดต "${stay.name}" เป็น ยังไม่จ่าย / จ่ายทีหลัง ⏳`);
    }
  };

  // Copy booking ref to clipboard
  const handleCopyRef = async (id: string, ref: string) => {
    if (typeof window !== 'undefined' && ref) {
      const ok = await copyToClipboard(ref);
      if (ok) {
        setCopiedId(id);
        onShowToast?.('คัดลอกรหัสการจองเรียบร้อยแล้ว! 📋', 'success');
        setTimeout(() => setCopiedId(null), 2000);
      } else {
        onShowToast?.('ไม่สามารถคัดลอกรหัสการจองได้', 'error');
      }
    }
  };

  // Create an expense for a stay (Safe date parsing)
  const handleCreateExpenseForStay = async (stay: AccommodationStay) => {
    if (!stay.price || stay.price <= 0) {
      toast.warning('ที่พักนี้ยังไม่ได้ระบุราคา กรุณาแก้ไขเพื่อใส่ราคาก่อนบันทึกเป็นรายจ่าย');
      return;
    }
    try {
      const priceNum = Number(stay.price);
      const title = `ค่าที่พัก: ${stay.name}${stay.nights ? ` (${stay.nights} คืน)` : ''}`;
      // Sanitize spent_at to valid ISO date string
      const validSpentAt = sanitizeSpentAtDate(stay.checkInDate);
      
      const { data, error } = await supabase.from('expenses').insert([
        {
          trip_id: tripId,
          title,
          amount: priceNum,
          currency: stay.currency || tripCurrency || 'JPY',
          category: 'hotel',
          spent_at: validSpentAt,
          payer_id: currentUser?.id || null,
          payer_name: currentUser?.user_metadata?.display_name || currentUser?.email?.split('@')[0] || 'ฉัน',
        },
      ]).select('id').single();

      if (error) throw error;

      // Update accommodation with expenseId
      const updatedStay: AccommodationStay = {
        ...stay,
        expenseId: data?.id || 'linked',
      };
      const updatedList = updateAccommodation(tripId, updatedStay, stays);
      setStays(updatedList);
      await syncAccommodationsToSupabase(tripId, updatedList);
      triggerConfetti();

      if (onExpenseCreated) {
        onExpenseCreated();
      }
      toast.success('บันทึกค่าที่พักลงในรายการค่าใช้จ่ายเรียบร้อยแล้ว! 💰');
    } catch (err: any) {
      toast.error('เกิดข้อผิดพลาดในการบันทึกรายจ่าย: ' + err.message);
    }
  };

  // Save Modal Form
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error('กรุณากรอกชื่อที่พัก / โรงแรม');
      return;
    }

    if (!formCheckIn) {
      toast.error('กรุณาระบุวันเช็คอิน (Check-in)');
      return;
    }

    if (!formCheckOut) {
      toast.error('กรุณาระบุวันเช็คเอาท์ (Check-out)');
      return;
    }

    const diffDays = calculateDaysDifference(formCheckIn, formCheckOut);
    if (diffDays <= 0) {
      toast.error('วันเช็คเอาท์ต้องอยู่หลังวันเช็คอินอย่างน้อย 1 คืน ไม่สามารถเช็คอินหลังหรือวันเดียวกับวันออกได้ ❌');
      return;
    }

    if (tripEndDate && formCheckIn > tripEndDate) {
      toast.error(`วันเช็คอิน (${formatStayDateDisplay(formCheckIn)}) อยู่หลังวันสิ้นสุดของทริป (${formatStayDateDisplay(tripEndDate)}) กรุณาตรวจสอบวันที่ ❌`);
      return;
    }

    if (tripStartDate && formCheckOut < tripStartDate) {
      toast.error(`วันเช็คเอาท์ (${formatStayDateDisplay(formCheckOut)}) อยู่ก่อนวันเริ่มต้นของทริป (${formatStayDateDisplay(tripStartDate)}) กรุณาตรวจสอบวันที่ ❌`);
      return;
    }

    setIsSubmitting(true);
    try {
      const priceNum = formPrice ? parseFloat(formPrice) : undefined;
      const nightsNum = Math.max(1, parseInt(formNights, 10) || diffDays);
      const validSpentAt = sanitizeSpentAtDate(formCheckIn);

      let createdExpenseId: string | undefined = editingStay?.expenseId;

      // Automatically create an expense in Supabase if toggle checked and price > 0
      if (!editingStay && formAutoCreateExpense && priceNum && priceNum > 0) {
        try {
          const { data, error } = await supabase.from('expenses').insert([
            {
              trip_id: tripId,
              title: `ค่าที่พัก: ${formName.trim()}${nightsNum ? ` (${nightsNum} คืน)` : ''}`,
              amount: priceNum,
              currency: formCurrency || tripCurrency || 'JPY',
              category: 'hotel',
              spent_at: validSpentAt,
              payer_id: currentUser?.id || null,
              payer_name: currentUser?.user_metadata?.display_name || currentUser?.email?.split('@')[0] || 'ฉัน',
            },
          ]).select('id').single();

          if (!error && data?.id) {
            createdExpenseId = data.id;
          }
        } catch (expErr) {
          console.warn('Could not auto-create expense record:', expErr);
        }
      }

      // Prepare Voucher File storage in Supabase Storage (primary) + IndexedDB (offline cache)
      let finalVoucher: AccommodationVoucherFile | undefined = undefined;
      if (formVoucher) {
        const storageKey = formVoucher.storageKey || `voucher_${tripId}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        if (formVoucher.dataUrl) {
          await saveLocalReceiptPhoto(storageKey, formVoucher.dataUrl);
        }
        if (
          editingStay?.voucherFile?.storageUrl &&
          editingStay.voucherFile.storageUrl !== formVoucher.storageUrl
        ) {
          deleteTripMedia({
            urlOrPath: editingStay.voucherFile.storageUrl || editingStay.voucherFile.storagePath,
            storageKey: editingStay.voucherFile.storageKey,
          }).catch(() => {});
        }
        finalVoucher = {
          ...formVoucher,
          storageKey,
          dataUrl: formVoucher.storageUrl ? undefined : formVoucher.dataUrl,
        };
      } else if (editingStay?.voucherFile) {
        // User explicitly removed the voucher in edit mode
        if (editingStay.voucherFile.storageKey) {
          await deleteLocalReceiptPhoto(editingStay.voucherFile.storageKey);
        }
        if (editingStay.voucherFile.storageUrl || editingStay.voucherFile.storagePath) {
          deleteTripMedia({
            urlOrPath: editingStay.voucherFile.storageUrl || editingStay.voucherFile.storagePath,
          }).catch(() => {});
        }
      }

      if (editingStay) {
        const updatedItem: AccommodationStay = {
          ...editingStay,
          name: formName.trim(),
          city: formCity.trim(),
          checkInDate: formCheckIn.trim(),
          checkOutDate: formCheckOut.trim(),
          nights: nightsNum,
          roomType: formRoomType.trim(),
          bookingRef: formBookingRef.trim(),
          googleMapsUrl: formGoogleMapsUrl.trim(),
          phone: formPhone.trim(),
          price: priceNum,
          currency: formCurrency,
          paymentStatus: formPaymentStatus,
          notes: formNotes.trim(),
          expenseId: createdExpenseId,
          voucherFile: finalVoucher,
        };
        const updatedList = updateAccommodation(tripId, updatedItem, stays);
        setStays(updatedList);
        await syncAccommodationsToSupabase(tripId, updatedList);
      } else {
        const updatedList = addAccommodation(tripId, {
          name: formName.trim(),
          city: formCity.trim(),
          checkInDate: formCheckIn.trim(),
          checkOutDate: formCheckOut.trim(),
          nights: nightsNum,
          roomType: formRoomType.trim(),
          bookingRef: formBookingRef.trim(),
          googleMapsUrl: formGoogleMapsUrl.trim(),
          phone: formPhone.trim(),
          price: priceNum,
          currency: formCurrency,
          paymentStatus: formPaymentStatus,
          notes: formNotes.trim(),
          expenseId: createdExpenseId,
          voucherFile: finalVoucher,
        }, stays);
        setStays(updatedList);
        await syncAccommodationsToSupabase(tripId, updatedList);
      }

      triggerConfetti();
      setShowModal(false);
      toast.success(editingStay ? 'แก้ไขข้อมูลที่พักเรียบร้อยแล้ว ✨' : 'บันทึกที่พักใหม่เรียบร้อยแล้ว 🏨');
      if (onExpenseCreated) {
        onExpenseCreated();
      }
    } catch (err: any) {
      toast.error('บันทึกที่พักไม่สำเร็จ: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] card-elevation overflow-hidden transition-all">
      {/* Accordion Trigger Header */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#1a202c]/60 transition-colors"
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-emerald-600 dark:bg-emerald-600 flex items-center justify-center text-white shadow-xs shrink-0">
            <Building className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                ที่พักของทริป (Accommodations) 🏨
              </span>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-900/50">
                {stays.length > 0 ? `จองแล้ว ${stays.length} แห่ง` : 'ยังไม่มีข้อมูล'}
              </span>
              {totalNights > 0 && (
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  • รวม {totalNights} คืน
                </span>
              )}
            </div>
            <p className="text-xs sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
              {stays.length > 0 
                ? stays.map(s => s.name).join(' ➔ ')
                : 'บันทึกโรงแรม 3 แห่ง, วันเช็คอิน, แผนที่นำทาง และเลขที่ใบจอง'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenAdd();
            }}
            className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:scale-105 active:scale-95 transition-all flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">เพิ่มที่พัก</span>
          </button>

          <div className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1a202c] text-slate-500 dark:text-slate-300 border border-slate-200/80 dark:border-[#24324a]">
            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </div>
        </div>
      </div>

      {/* Expanded Content */}
      {isOpen && (
        <div className="p-3.5 sm:p-5 pt-0 border-t border-slate-100 dark:border-[#24324a] space-y-3.5 animate-in slide-in-from-top-2 duration-200">
          {/* Top Bar: Financial Summary & Quick Add */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-sm">🌙</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                รวมค่าที่พักทั้งหมด:
              </span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                {totalCost.toLocaleString(undefined, { maximumFractionDigits: 0 })} {tripCurrency}
              </span>
              {tripCurrency !== 'THB' && totalCost > 0 && (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono">
                  (≈ ฿{Math.round(convertToThb(totalCost, tripCurrency, fxRate)).toLocaleString()} THB)
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer ml-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>เพิ่มที่พักอีกแห่ง</span>
            </button>
          </div>

          {/* Accommodation Cards List */}
          {stays.length === 0 ? (
            <div className="text-center py-8 px-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-[#24324a] bg-slate-50/50 dark:bg-[#161c27]/50 space-y-2">
              <Building className="h-9 w-9 text-emerald-500 mx-auto opacity-80" />
              <h4 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                ยังไม่มีข้อมูลที่พักในทริปนี้
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto font-medium">
                จองที่พักไปแล้ว 3 แห่งใช่ไหมครับ? กดปุ่มด้านล่างเพื่อบันทึกข้อมูลโรงแรมแต่ละแห่ง พร้อมแผนที่และเลขที่จองได้เลย!
              </p>
              <button
                type="button"
                onClick={handleOpenAdd}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/25 hover:scale-105 active:scale-95 transition-all cursor-pointer"
              >
                <Plus className="h-4 w-4" /> เพิ่มที่พักแห่งแรก (เช่น โรงแรมที่ 1)
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {stays.map((stay, idx) => {
                const mapsUrl = getGoogleMapsUrl(stay);
                const hasExpense = Boolean(stay.expenseId);

                return (
                  <div
                    key={stay.id}
                    className="p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#0d131f] shadow-xs hover:border-emerald-400/60 dark:hover:border-emerald-500/50 transition-all flex flex-col justify-between space-y-3 relative group"
                  >
                    {/* Top Header: Real Hotel Photo Banner, Stay Index & Hotel Name */}
                    <div className="space-y-2.5">
                      <StayPhotoBanner stay={stay} idx={idx} mapsUrl={mapsUrl} tripId={tripId} />
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-black uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1a202c] text-slate-700 dark:text-slate-300 font-mono">
                          ที่พัก {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(stay)}
                            className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer"
                            title="แก้ไขข้อมูลที่พัก"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(stay.id, stay.name)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer"
                            title="ลบที่พัก"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 text-left">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                          <Building className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0 text-left">
                          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-relaxed text-left break-words">
                            {stay.name}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-left">
                            {stay.city && (
                              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1a202c] text-slate-600 dark:text-slate-300">
                                📍 {stay.city}
                              </span>
                            )}
                            {stay.roomType && (
                              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/50 dark:border-emerald-900/30">
                                🛏️ {stay.roomType}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Timeline: Check-in / Nights / Check-out with friendly formatted dates */}
                    <div className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-[#171f30] border border-slate-100 dark:border-[#24324a] space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-medium">เข้าพัก:</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {formatStayDateDisplay(stay.checkInDate)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400 font-medium">ออก:</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {formatStayDateDisplay(stay.checkOutDate)}
                        </span>
                      </div>
                      <div className="pt-1 border-t border-slate-200/50 dark:border-[#24324a] flex items-center justify-between text-xs font-bold">
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Moon className="h-3 w-3" /> จำนวนคืน:
                        </span>
                        <span className="font-mono px-2 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black">
                          {stay.nights || 1} คืน
                        </span>
                      </div>
                    </div>

                    {/* Booking Reference with 1-Click Copy */}
                    {stay.bookingRef && (
                      <div className="flex items-center justify-between gap-1 p-2 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 text-xs">
                        <div className="min-w-0 flex items-center gap-1 text-slate-700 dark:text-slate-300 font-mono truncate">
                          <BookmarkCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate selectable-text">{stay.bookingRef}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyRef(stay.id, stay.bookingRef!)}
                          className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#161c27] text-xs font-bold text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 shadow-2xs hover:bg-blue-50 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                          title="คัดลอกรหัสจอง"
                        >
                          {copiedId === stay.id ? (
                            <>
                              <Check className="h-2.5 w-2.5 text-emerald-500" />
                              <span className="text-emerald-600">คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-2.5 w-2.5" />
                              <span>คัดลอก</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Notes if any */}
                    {stay.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 italic line-clamp-2">
                        📝 {stay.notes}
                      </p>
                    )}

                    {/* Hotel Voucher Document Card (PDF / Image) */}
                    {stay.voucherFile && (
                      <div className="p-2 sm:p-2.5 rounded-xl bg-slate-50 dark:bg-[#161c2c] border border-slate-200/80 dark:border-[#24324a] flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`p-1.5 rounded-lg shrink-0 ${
                            stay.voucherFile.type?.includes('pdf') || stay.voucherFile.name?.toLowerCase().endsWith('.pdf')
                              ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                              : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                          }`}>
                            {stay.voucherFile.type?.includes('pdf') || stay.voucherFile.name?.toLowerCase().endsWith('.pdf') ? (
                              <FileText className="h-4 w-4" />
                            ) : (
                              <ImageIcon className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                {stay.voucherFile.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-400">
                              <span className="uppercase font-mono font-bold">
                                {stay.voucherFile.type?.includes('pdf') || stay.voucherFile.name?.toLowerCase().endsWith('.pdf') ? 'PDF' : 'รูปภาพ'}
                              </span>
                              <span>•</span>
                              <span>{formatFileSize(stay.voucherFile.size)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePreviewVoucher(stay)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors flex items-center gap-1 cursor-pointer"
                            title="เปิดดูใบจอง"
                          >
                            <Eye className="h-3 w-3" />
                            <span>เปิดดู</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadVoucher(stay)}
                            className="p-1 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-[#1f283d] transition-colors cursor-pointer"
                            title="ดาวน์โหลดใบจอง"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Price & Actions Bottom Section */}
                    <div className="pt-2 border-t border-slate-100 dark:border-[#24324a] flex flex-col gap-2">
                      {/* Payment Status Checklist & Price Display */}
                      <div className="flex items-center justify-between text-xs gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePayment(stay)}
                          className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
                            stay.paymentStatus === 'unpaid'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
                          }`}
                          title={stay.paymentStatus === 'unpaid' ? 'คลิกเพื่อเปลี่ยนเป็นจ่ายแล้ว' : 'คลิกเพื่อเปลี่ยนเป็นจ่ายทีหลัง'}
                        >
                          {stay.paymentStatus === 'unpaid' ? (
                            <>
                              <Clock className="h-3 w-3 text-amber-500" />
                              <span>⏳ ยังไม่จ่าย / จ่ายทีหลัง</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                              <span>✅ จ่ายเงินแล้ว</span>
                            </>
                          )}
                        </button>
                        <div className="text-right">
                          <span className="font-mono font-black text-slate-900 dark:text-white">
                            {stay.price ? `${stay.price.toLocaleString()} ${stay.currency || tripCurrency}` : 'ไม่ระบุ'}
                          </span>
                          {stay.price && (stay.currency || tripCurrency) !== 'THB' && (
                            <span className="block text-xs text-slate-400 font-mono">
                              ≈ ฿{Math.round(convertToThb(stay.price, stay.currency || tripCurrency, fxRate)).toLocaleString()} THB
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons: Google Maps & Create Expense */}
                      <div className="flex items-center gap-1.5 pt-1">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] hover:border-emerald-400 text-slate-700 dark:text-slate-300 hover:text-emerald-600 text-xs font-bold transition-all text-center flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
                        >
                          <MapPin className="h-3 w-3 text-rose-500" />
                          <span>Google Maps</span>
                          <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                        </a>

                        {hasExpense ? (
                          <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" /> บันทึกแล้ว
                          </span>
                        ) : stay.price && stay.price > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleCreateExpenseForStay(stay)}
                            className="py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:scale-102 active:scale-95 transition-all flex items-center gap-1 cursor-pointer"
                            title="บันทึกราคาที่พักนี้ลงในแท็บรายจ่าย"
                          >
                            <Receipt className="h-3 w-3" />
                            <span>ลงรายจ่าย</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== ADD / EDIT MODAL ==================== */}
      {showModal && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center backdrop-blur-md bg-black/80 p-3 sm:p-4 overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl sm:rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-slate-200/90 dark:border-[#24324a] glow-blue max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 ease-out">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 pb-3 flex justify-between items-center border-b border-slate-100 dark:border-[#24324a] shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                  <Building className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    {editingStay ? 'แก้ไขข้อมูลที่พัก 🏨' : 'เพิ่มที่พักใหม่ในทริป 🏨'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    ใส่วันเข้าพักผ่านปฏิทิน (Date Picker) เพื่อคำนวณคืนและบันทึกรายจ่ายอัตโนมัติ
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form id="accommodation-form" onSubmit={handleSaveForm} className="flex flex-col flex-1 overflow-hidden min-h-0">
              {/* Scrollable Form Body */}
              <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain flex-1 custom-scrollbar pb-6 min-h-0">
              {/* Hotel Name */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  ชื่อโรงแรม / ที่พัก *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น Shinjuku Granbell Hotel หรือ Hakone Ryokan"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* City & Room Type */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    เมือง / ย่าน
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Tokyo, Shinjuku"
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    ประเภทห้องพัก
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Deluxe Twin, Tatami"
                    value={formRoomType}
                    onChange={(e) => setFormRoomType(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Check-in, Check-out & Nights with Date Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    วันเช็คอิน (Check-in) *
                  </label>
                  <input
                    type="date"
                    required
                    value={formCheckIn}
                    onChange={(e) => handleCheckInChange(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    วันเช็คเอาท์ (Check-out) *
                  </label>
                  <input
                    type="date"
                    required
                    min={formCheckIn ? getNextDay(formCheckIn) : undefined}
                    value={formCheckOut}
                    onChange={(e) => handleCheckOutChange(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500 ${
                      formCheckIn && formCheckOut && calculateDaysDifference(formCheckIn, formCheckOut) <= 0
                        ? 'border-rose-400 bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300'
                        : 'border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c]'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    จำนวนคืน *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      required
                      value={formNights}
                      onChange={(e) => handleNightsChange(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">คืน</span>
                  </div>
                </div>
              </div>

              {/* Inline Date Validation Warning if Check-in >= Check-out */}
              {formCheckIn && formCheckOut && calculateDaysDifference(formCheckIn, formCheckOut) <= 0 && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold animate-pulse">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span>วันเช็คอินต้องอยู่ก่อนวันเช็คเอาท์ (วันออก) อย่างน้อย 1 คืน ไม่สามารถเช็คอินหลังวันกลับได้</span>
                </div>
              )}

              {/* Inline Warning if Check-in is beyond Trip End Date */}
              {formCheckIn && tripEndDate && formCheckIn > tripEndDate && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-bold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>วันเช็คอิน ({formatStayDateDisplay(formCheckIn)}) อยู่หลังวันสิ้นสุดของทริป ({formatStayDateDisplay(tripEndDate)}) กรุณาตรวจสอบวันที่</span>
                </div>
              )}

              {/* Payment Status Segment: Paid vs Pay Later */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  สถานะการชำระเงิน (Payment Checklist)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFormPaymentStatus('paid');
                      if (!editingStay) setFormAutoCreateExpense(true);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      formPaymentStatus === 'paid'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500'
                        : 'bg-slate-50 dark:bg-[#1a202c] border-slate-200 dark:border-[#24324a] text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>✅ จ่ายเงินแล้ว (Paid)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormPaymentStatus('unpaid');
                      if (!editingStay) setFormAutoCreateExpense(false);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      formPaymentStatus === 'unpaid'
                        ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-500 text-amber-700 dark:text-amber-300 shadow-xs ring-1 ring-amber-500'
                        : 'bg-slate-50 dark:bg-[#1a202c] border-slate-200 dark:border-[#24324a] text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    <Clock className="h-4 w-4 text-amber-500" />
                    <span>⏳ จ่ายทีหลัง / ยังไม่ตัดบัตร</span>
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  กรณีจองผ่าน Agoda / Booking.com ที่เลือกชำระเงินภายหลัง หรือชำระ ณ ที่พัก
                </p>
              </div>

              {/* Price & Currency */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    ราคาที่พัก (ยอดรวมทั้งหมด)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="เช่น 45000"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                  {formPrice && parseFloat(formPrice) > 0 && formCurrency !== 'THB' && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 block font-bold">
                      ≈ ฿{Math.round(convertToThb(parseFloat(formPrice), formCurrency, fxRate)).toLocaleString()} THB
                    </span>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    สกุลเงิน
                  </label>
                  <select
                    value={formCurrency}
                    onChange={(e) => setFormCurrency(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  >
                    <option value="JPY">JPY (¥)</option>
                    <option value="THB">THB (฿)</option>
                    <option value="USD">USD ($)</option>
                    <option value="CNY">CNY (元)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="KRW">KRW (₩)</option>
                  </select>
                </div>
              </div>

              {/* Booking Reference No. & Phone */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    เลขที่การจอง (Booking Ref)
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น Agoda: #81923019"
                    value={formBookingRef}
                    onChange={(e) => setFormBookingRef(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs font-mono text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    เบอร์โทรศัพท์โรงแรม
                  </label>
                  <input
                    type="tel"
                    placeholder="เช่น +81 3-1234-5678"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Google Maps link */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  ลิงก์ Google Maps (ถ้ามี)
                </label>
                <input
                  type="url"
                  placeholder="https://maps.app.goo.gl/... (ไม่ใส่ก็ได้ ระบบจะค้นหาให้อัตโนมัติ)"
                  value={formGoogleMapsUrl}
                  onChange={(e) => setFormGoogleMapsUrl(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  หมายเหตุ / เงื่อนไข
                </label>
                <textarea
                  rows={2}
                  placeholder="เช่น เช็คอินได้หลัง 15:00 น., รวมอาหารเช้า, ฝากกระเป๋าได้ก่อนเวลา"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#1a202c] text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* Hotel Voucher Upload Section (PDF or Image) */}
              <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50/80 dark:bg-[#171f30] border border-slate-200/80 dark:border-[#24324a]">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                    📄 แนบใบจองที่พัก / Hotel Voucher (PDF หรือ รูปภาพ)
                  </label>
                  <span className="text-xs text-slate-400">PDF, JPG, PNG (สูงสุด 20MB)</span>
                </div>

                {formVoucher ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#121624] border border-emerald-500/40 dark:border-emerald-500/50 gap-2.5 shadow-2xs overflow-hidden">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                      <div className={`p-2 rounded-lg shrink-0 ${
                        formVoucher.type?.includes('pdf') || formVoucher.name?.toLowerCase().endsWith('.pdf')
                          ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                          : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                      }`}>
                        {formVoucher.type?.includes('pdf') || formVoucher.name?.toLowerCase().endsWith('.pdf') ? (
                          <FileText className="h-5 w-5" />
                        ) : (
                          <ImageIcon className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {formVoucher.name}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <span className="font-mono uppercase font-bold text-emerald-600 dark:text-emerald-400">
                            {formVoucher.type?.includes('pdf') || formVoucher.name?.toLowerCase().endsWith('.pdf') ? 'PDF' : 'รูปภาพ'}
                          </span>
                          <span>•</span>
                          <span>{formatFileSize(formVoucher.size)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                      {formVoucher.dataUrl ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewVoucher({
                                file: formVoucher,
                                hotelName: formName.trim() || 'ตัวอย่างที่พัก',
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-2xs touch-manipulation min-h-[36px]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>ดูตัวอย่าง</span>
                          </button>
                          <label 
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#2b354d] hover:bg-slate-100 dark:hover:bg-[#1a202c] text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer touch-manipulation min-h-[36px]"
                            title="เปลี่ยนไฟล์ใบจองใหม่"
                          >
                            <Upload className="h-3 w-3" />
                            <span className="hidden sm:inline">เปลี่ยนไฟล์</span>
                            <input
                              type="file"
                              accept=".pdf,image/*,application/pdf"
                              className="hidden"
                              onChange={handleFileChange}
                              disabled={isReadingFile}
                            />
                          </label>
                        </>
                      ) : (
                        <label 
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-2xs touch-manipulation min-h-[36px]"
                          title="อัปโหลดไฟล์ใหม่แทนที่"
                        >
                          <Upload className="h-3 w-3" />
                          <span>แนบไฟล์ใหม่</span>
                          <input
                            type="file"
                            accept=".pdf,image/*,application/pdf"
                            className="hidden"
                            onChange={handleFileChange}
                            disabled={isReadingFile}
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={handleRemoveVoucher}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer touch-manipulation min-h-[36px] min-w-[36px] flex items-center justify-center"
                        title="ลบไฟล์ออก"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-slate-200 dark:border-[#2b354d] hover:border-emerald-500 dark:hover:border-emerald-500 rounded-xl p-3.5 flex flex-col items-center justify-center gap-1 bg-white dark:bg-[#131726] cursor-pointer transition-colors group">
                    <input
                      type="file"
                      accept=".pdf,image/*,application/pdf"
                      className="hidden"
                      onChange={handleFileChange}
                      disabled={isReadingFile}
                    />
                    {isReadingFile ? (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                        <span>กำลังอ่านไฟล์...</span>
                      </div>
                    ) : (
                      <>
                        <div className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Upload className="h-4 w-4" />
                        </div>
                        <div className="text-center">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                            กดเพื่อเลือกไฟล์ใบจอง (PDF หรือ รูปภาพ)
                          </span>
                          <p className="text-xs text-slate-400">
                            เช่น Agoda, Booking.com, Airbnb confirmation, Voucher
                          </p>
                        </div>
                      </>
                    )}
                  </label>
                )}
              </div>

              {/* Auto Create Expense Checkbox (Only for new stays) */}
              {!editingStay && (
                <div className="p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="autoExpense"
                    checked={formAutoCreateExpense}
                    onChange={(e) => setFormAutoCreateExpense(e.target.checked)}
                    className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300 dark:border-[#24324a] cursor-pointer"
                  />
                  <label htmlFor="autoExpense" className="text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                    <span className="font-bold block">⚡ บันทึกเป็นรายจ่ายลงในแท็บ &ldquo;รายการ&rdquo; ทันที</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      ระบบจะสร้างรายการค่าที่พักในหมวด 🏨 ให้อัตโนมัติ ไม่ต้องกรอกซ้ำ
                    </span>
                  </label>
                </div>
              )}

              </div>

              {/* Sticky Submit Footer (Always accessible above mobile navigation) */}
              <div className="p-3.5 sm:p-4 px-4 sm:px-6 border-t border-slate-100 dark:border-[#24324a] bg-white/95 dark:bg-[#161c27]/95 backdrop-blur-md shrink-0 flex items-center justify-end gap-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-[#24324a] text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a202c] cursor-pointer transition-colors touch-manipulation"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  form="accommodation-form"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/25 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5 touch-manipulation"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>{editingStay ? 'บันทึกการแก้ไข' : 'บันทึกที่พัก'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Hotel Voucher Preview Modal (PDF / Image Preview & Download) */}
      <HotelVoucherPreviewModal
        isOpen={Boolean(previewVoucher)}
        onClose={() => setPreviewVoucher(null)}
        voucher={previewVoucher?.file || null}
        hotelName={previewVoucher?.hotelName || ''}
      />
    </div>
  );
}

export default AccommodationsCard;
