// src/app/page.tsx
'use client';

import { useState, useEffect, useLayoutEffect, useMemo, useDeferredValue, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Compass, Plus, Calendar, ArrowRight, 
  LogOut, Moon, Sun, PlaneTakeoff, Search, Edit3, 
  Trash2, Users, Sparkles, AlertCircle, 
  Loader2, X, Coins, 
  ArrowUpRight, KeyRound,
  Clock, Shuffle,
  LayoutGrid, AlignJustify, Camera, ChevronDown, ChevronUp, Calculator
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from '@/components/ThemeProvider';
import ProfileModal from '@/components/ProfileModal';
import SuperAdminModal from '@/components/SuperAdminModal';
import NotificationBell from '@/components/NotificationBell';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import PullToRefreshIndicator from '@/components/PullToRefreshIndicator';
import { getCatAvatar } from '@/lib/avatars';
import { getCustomJpyToThbRate, convertToThb } from '@/lib/currency';
import { triggerConfetti } from '@/lib/confetti';
import { toast } from 'sonner';
import { isSuperAdmin } from '@/lib/permissions';
import { getSafeSession, trackCurrentDevice, performSecureSignOut } from '@/lib/sessionManager';
import { getTripStatusBadge } from '@/lib/tripStatus';
import { getPlaceVisualMeta, usePlaceVisualMeta, getResilientImageCandidates, triggerViewTransition } from '@/lib/placeThumbnails';
import { CustomPlacePhotoModal } from '@/components/trip-detail/CustomPlacePhotoModal';
import { findStarterTemplate, buildStarterItineraryRows } from '@/data/starterTripTemplates';
import { LandingHeroDemo } from '@/components/LandingHeroDemo';
import { formatThaiDateRange } from '@/lib/dateFormat';
import { DEMO_TRIP_ID, DEMO_TRIP, DEMO_ITINERARY } from '@/data/demoTripData';

function TripCoverMedia({
  tripId,
  tripName,
  highlightPlace,
  highlightCity,
  coverImage,
  idx,
  className = 'w-full h-full object-cover transition-transform duration-500 group-hover:scale-105',
  showBottomTag = false,
  isOwner = false,
  userRole = 'viewer',
  priority = false,
}: {
  tripId?: string;
  tripName: string;
  highlightPlace?: string;
  highlightCity?: string;
  coverImage?: string | null;
  idx: number;
  className?: string;
  showBottomTag?: boolean;
  isOwner?: boolean;
  userRole?: string;
  priority?: boolean;
}) {
  const targetPlace = highlightPlace || tripName;
  const visual = usePlaceVisualMeta(targetPlace, highlightCity, idx, undefined, tripId, {
    persistedImageUrl: coverImage,
  });
  const candidates = useMemo(() => getResilientImageCandidates(visual), [visual]);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const [loadedUrls, setLoadedUrls] = useState<string[]>([]);
  const [showCustomModal, setShowCustomModal] = useState(false);

  const activeSrc = visual.isLoading ? null : candidates.find((u) => !failedUrls.includes(u)) || null;
  const imgErr = !visual.isLoading && !activeSrc;
  const imgLoaded = Boolean(
    activeSrc && (activeSrc.startsWith('data:image/svg+xml') || loadedUrls.includes(activeSrc))
  );

  const markLoaded = useCallback((url: string) => {
    setLoadedUrls((prev) => (prev.includes(url) ? prev : [...prev, url]));
  }, []);

  const markFailed = useCallback((url: string) => {
    setFailedUrls((prev) => (prev.includes(url) ? prev : [...prev, url]));
  }, []);

  return (
    <>
      {(visual.isLoading || (!imgErr && !imgLoaded)) && (
        <div
          data-testid="trip-cover-skeleton"
          aria-hidden="true"
          className="absolute inset-0 bg-slate-200/40 dark:bg-slate-800/50 animate-pulse pointer-events-none"
        />
      )}
      {visual.isLoading ? null : !activeSrc ? (
        <div
          data-testid="trip-cover-fallback"
          className={`absolute inset-0 bg-gradient-to-br ${visual.gradient} flex flex-col items-center justify-center gap-1.5 p-3 text-white select-none`}
        >
          <span className="text-3xl drop-shadow-sm" aria-hidden="true">
            {visual.emoji}
          </span>
          <span className="text-xs font-bold text-white/90 bg-black/25 px-2.5 py-0.5 rounded-full backdrop-blur-2xs truncate max-w-[85%]">
            {visual.categoryLabel}
          </span>
        </div>
      ) : (
        <img
          ref={(el) => {
            if (el && activeSrc && el.complete && el.naturalWidth > 0 && !loadedUrls.includes(activeSrc)) {
              markLoaded(activeSrc);
            }
          }}
          src={activeSrc}
          alt={targetPlace}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => activeSrc && markLoaded(activeSrc)}
          onError={() => activeSrc && markFailed(activeSrc)}
          className={`${className} transition-opacity duration-300 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {showBottomTag && (
        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 z-10">
          <span className="text-xs font-bold text-white/95 bg-black/50 backdrop-blur-xs px-2.5 py-0.5 rounded-lg truncate max-w-[60%]">
            {visual.emoji} {highlightPlace || visual.categoryLabel}
            {visual.photoSource === 'google_places' ? ' • Google Maps' : ''}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowCustomModal(true);
              }}
              className="p-1.5 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/20 backdrop-blur-xs cursor-pointer"
              title="เปลี่ยนรูปปกทริป (อัปโหลด PNG / วางรูปที่แคปมา)"
            >
              <Camera className="h-3 w-3" />
            </button>
            {isOwner ? (
              <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-500/80 text-white backdrop-blur-md shadow-xs shrink-0">
                เจ้าของ
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-600/80 text-white backdrop-blur-md shadow-xs shrink-0">
                สมาชิก{userRole === 'viewer' ? ' (ดู)' : ''}
              </span>
            )}
          </div>
        </div>
      )}
      <CustomPlacePhotoModal
        isOpen={showCustomModal}
        onClose={() => setShowCustomModal(false)}
        placeName={targetPlace}
        city={highlightCity}
        currentAutoImageUrl={visual.imageUrl}
        tripId={tripId}
      />
    </>
  );
}

const NEXT_TRIP_IDEAS = [
  {
    title: 'Tokyo - Kawaguchiko & Your Name',
    placeQuery: 'Chureito Pagoda',
    city: 'Kawaguchiko',
    badge: '6–7 วัน • อนิเมะ & วินเทจ',
    highlight: 'ตามรอย Your Name (Suga Shrine), ช้อปวินเทจ Shimokitazawa และชมวิวฟูจิ',
    currency: 'JPY',
  },
  {
    title: 'Nagoya - Ghibli Park & Shirakawa-go',
    placeQuery: 'Shirakawa-go',
    city: 'Gifu',
    badge: '6–7 วัน • Ghibli & หุบเขา',
    highlight: 'เที่ยว Ghibli Park นาโกย่า หมู่บ้านมรดกโลกชิราคาวาโกะ และเดินป่าคามิโคจิ',
    currency: 'JPY',
  },
  {
    title: 'Fukuoka - Yufuin & North Kyushu',
    placeQuery: 'Lake Kinrin Yufuin',
    city: 'Oita',
    badge: '5–6 วัน • รถไฟธรรมชาติ & ออนเซน',
    highlight: 'นั่งรถไฟสายป่า Yufuin no Mori เดินหมู่บ้านริมลำธาร และชิมราเมงฮากาตะ',
    currency: 'JPY',
  },
  {
    title: 'Kamakura - Enoshima & Yokohama',
    placeQuery: 'Kamakura',
    city: 'Kanagawa',
    badge: '4–5 วัน • อนิเมะริมทะเล & คาเฟ่',
    highlight: 'ตามรอย Slam Dunk รถไฟสาย Enoden เลียบทะเล เดินถนนโบราณ Komachi และเกาะ Enoshima',
    currency: 'JPY',
  },
  {
    title: 'Kanazawa - Takayama & Kamikochi',
    placeQuery: 'Kenroku-en',
    city: 'Kanazawa',
    badge: '6–7 วัน • เมืองเก่า & หุบเขา',
    highlight: 'เดินตลาดปลา Omicho หมู่บ้านซามูไร Nagamachi ถนนเก่า Sanmachi และหุบเขา Kamikochi',
    currency: 'JPY',
  },
  {
    title: 'Hiroshima - Miyajima & Onomichi',
    placeQuery: 'Itsukushima Shrine',
    city: 'Hiroshima',
    badge: '5–6 วัน • เมืองเนิบช้า & โลคอล',
    highlight: 'ชมเสาโทริอิกลางน้ำเกาะ Miyajima เดินเมืองแมวบนเนิน Onomichi และร้านค้าโลคอลริมทะเล',
    currency: 'JPY',
  },
  {
    title: 'Sapporo - Otaru & Biei',
    placeQuery: 'Otaru Canal',
    city: 'Hokkaido',
    badge: '6–7 วัน • ธรรมชาติ & ขนม',
    highlight: 'เดินคลอง Otaru เนินเขา Biei ช้อปปิ้งสาย Tanukikoji และแช่ออนเซนที่ Noboribetsu',
    currency: 'JPY',
  },
  {
    title: 'Sendai - Yamadera & Ginzan Onsen',
    placeQuery: 'Ginzan Onsen',
    city: 'Yamagata',
    badge: '5–6 วัน • วิวอนิเมะ & ป่าเขา',
    highlight: 'เดินเมืองออนเซนไม้โบราณฟีล Spirited Away วัดบนหน้าผา Yamadera และย่าน Clis Road',
    currency: 'JPY',
  },
  {
    title: 'Matsumoto - Narai-juku & Hakuba',
    placeQuery: 'Narai-juku',
    city: 'Nagano',
    badge: '5–6 วัน • หมู่บ้านเก่า & ภูเขา',
    highlight: 'เดินหมู่บ้านไปรษณีย์ยุคเอโดะ Narai-juku ชมปราสาทอีกาดำและวิวเทือกเขาแอลป์ญี่ปุ่น',
    currency: 'JPY',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { theme, setTheme, mounted } = useTheme();
  
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [fxRate, setFxRate] = useState<number>(0.235);
  const [homeTripViewMode, setHomeTripViewMode] = useState<'thumbnail' | 'list'>('thumbnail');
  const [ideaPage, setIdeaPage] = useState(0);

  const handleSwitchHomeTripView = (mode: 'thumbnail' | 'list') => {
    triggerViewTransition(() => {
      setHomeTripViewMode(mode);
    }, 'home-trips-container');
  };
  
  // Super Admin state (verified server-side or via trusted app_metadata/profile flags)
  const [showSuperAdminModal, setShowSuperAdminModal] = useState(false);
  const [serverAdminVerified, setServerAdminVerified] = useState(false);
  const [adminViewMode, setAdminViewMode] = useState<'my' | 'all'>('my');
  const adminViewModeRef = useRef<'my' | 'all'>('my');
  useEffect(() => {
    adminViewModeRef.current = adminViewMode;
  }, [adminViewMode]);
  const isSuper = useMemo(
    () => serverAdminVerified || isSuperAdmin(user, profile),
    [serverAdminVerified, user, profile]
  );

  // Modals state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<any>(null);
  const [createdTripSuccess, setCreatedTripSuccess] = useState<any>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [starterTemplateTitle, setStarterTemplateTitle] = useState<string | null>(null);
  const [seedStarterPlan, setSeedStarterPlan] = useState(true);

  // Form states for Create & Edit
  const [formData, setFormData] = useState({
    title: '',
    budget: '100000',
    currency: 'JPY',
    startDate: '',
    endDate: '',
  });
  const [actionLoading, setActionLoading] = useState(false);

  // Lock body scroll on mobile/iPad when any home modal is active
  useEffect(() => {
    const isAnyOpen = Boolean(showCreateModal || showEditModal || showJoinModal || showDeleteModal || showProfileModal);
    if (isAnyOpen && typeof document !== 'undefined') {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [showCreateModal, showEditModal, showJoinModal, showDeleteModal, showProfileModal]);

  // Synchronously restore cached profile and trips before browser paints to prevent flash
  useIsomorphicLayoutEffect(() => {
    try {
      const lastUid = localStorage.getItem('travel_tracker_last_uid');
      if (lastUid) {
        const cachedProf = localStorage.getItem(`travel_tracker_cached_profile_${lastUid}`);
        if (cachedProf) {
          const parsed = JSON.parse(cachedProf);
          setProfile(parsed);
        }

        const cachedTrips = localStorage.getItem(`travel_tracker_home_trips_cache_${lastUid}`);
        if (cachedTrips) {
          const parsed = JSON.parse(cachedTrips);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTrips(parsed);
            setLoading(false);
          }
        }
      }
    } catch {}
  }, []);

  const checkUserAndFetchTrips = useCallback(async (customMode?: 'my' | 'all') => {
    try {
      const { session } = await getSafeSession();
      if (!session) {
        setUser(null);
        setTrips([]);
        setLoading(false);
        return;
      }
      const currentUserId = session.user.id;
      setUser(session.user);
      trackCurrentDevice(currentUserId);
      try {
        localStorage.setItem('travel_tracker_last_uid', currentUserId);
      } catch {}

      // Restore user-specific cached profile & trips
      try {
        const cachedProf = localStorage.getItem(`travel_tracker_cached_profile_${currentUserId}`);
        if (cachedProf) setProfile(JSON.parse(cachedProf));

        const cachedTrips = localStorage.getItem(`travel_tracker_home_trips_cache_${currentUserId}`);
        if (cachedTrips) {
          const parsed = JSON.parse(cachedTrips);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTrips(parsed);
            setLoading(false);
          }
        }
      } catch {}

      // Parallelize: get profile & user memberships
      const [profRes, memberRes] = await Promise.allSettled([
        supabase
          .from('profiles')
          .select('*')
          .eq('id', currentUserId)
          .maybeSingle(),
        supabase
          .from('trip_members')
          .select('trip_id, role')
          .eq('user_id', currentUserId)
      ]);

      if (profRes.status === 'fulfilled' && profRes.value.data) {
        setProfile(profRes.value.data);
        try {
          localStorage.setItem(`travel_tracker_cached_profile_${currentUserId}`, JSON.stringify(profRes.value.data));
        } catch {}
      }

      const memberRows = (memberRes.status === 'fulfilled' && memberRes.value.data) ? memberRes.value.data : [];
      const memberTripIds = memberRows.map((r: any) => r.trip_id).filter(Boolean);
      const memberRoleMap = new Map(memberRows.map((r: any) => [r.trip_id, r.role]));

      const effectiveMode = customMode !== undefined ? customMode : adminViewModeRef.current;
      let isServerAdmin = false;
      if (session.access_token) {
        try {
          const adminRes = await fetch('/api/admin/verify', {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          if (adminRes.ok) {
            const adminJson = await adminRes.json();
            isServerAdmin = Boolean(adminJson?.isSuperAdmin);
            setServerAdminVerified(isServerAdmin);
          }
        } catch {}
      }
      const isAdmin = isServerAdmin || isSuperAdmin(session.user, profRes.status === 'fulfilled' ? profRes.value.data : null);

      // Query trips: if Super Admin in 'all' mode, fetch all trips in the system!
      let tripQuery = supabase.from('trips').select('*');
      if (isAdmin && effectiveMode === 'all') {
        // Super Admin viewing everything
      } else if (memberTripIds.length > 0) {
        tripQuery = tripQuery.or(`created_by.eq.${currentUserId},id.in.(${memberTripIds.join(',')})`);
      } else {
        tripQuery = tripQuery.eq('created_by', currentUserId);
      }

      const { data: tripsData, error: tripsErr } = await tripQuery.order('created_at', { ascending: false });

      if (tripsErr) {
        console.error('Error fetching user trips:', tripsErr);
      } else {
        const tripIds = (tripsData || []).map((t: any) => t.id).filter(Boolean);
        const highlightMap = new Map<string, { place: string; city?: string | null }>();

        if (tripIds.length > 0) {
          try {
            const { data: itinRows } = await supabase
              .from('itinerary_items')
              .select('trip_id, date_label, main_place, city, sort_order')
              .in('trip_id', tripIds)
              .neq('date_label', '__meta_trip_data__')
              .order('sort_order', { ascending: true });

            if (Array.isArray(itinRows)) {
              const highlightScoreMap = new Map<string, number>();
              for (const row of itinRows) {
                if (!row?.trip_id || !row?.main_place) continue;
                if (
                  row.date_label === '__meta_trip_data__' ||
                  row.main_place === '__TRIP_METADATA__' ||
                  row.main_place === 'SYSTEM_TRIP_METADATA' ||
                  row.city === '__METADATA__'
                ) {
                  continue;
                }
                const lower = String(row.main_place).toLowerCase();
                const isTransitOrHotel =
                  lower.includes('สุวรรณภูมิ') ||
                  lower.includes('สนามบิน') ||
                  lower.includes('airport') ||
                  lower.includes('เช็คอิน') ||
                  lower.includes('เช็กอิน') ||
                  lower.includes('เช็กเอาต์') ||
                  lower.includes('เช็คเอาท์') ||
                  lower.includes('ฝากกระเป๋า') ||
                  lower.includes('shopping mall');

                const isIconicLandmark =
                  lower.includes('kiyomizu') ||
                  lower.includes('dotonbori') ||
                  lower.includes('osaka castle') ||
                  lower.includes('fushimi') ||
                  lower.includes('kinkaku') ||
                  lower.includes('arashiyama') ||
                  lower.includes('วัดน้ำใส') ||
                  lower.includes('ปราสาทโอซาก้า') ||
                  lower.includes('โดทงโบริ') ||
                  lower.includes('กูลิโกะ');

                const score = isIconicLandmark ? 3 : isTransitOrHotel ? 1 : 2;
                const prevScore = highlightScoreMap.get(row.trip_id) ?? 0;
                if (score > prevScore) {
                  highlightScoreMap.set(row.trip_id, score);
                  highlightMap.set(row.trip_id, { place: row.main_place, city: row.city });
                }
              }
            }
          } catch {}
        }

        const enrichedTrips = (tripsData || []).map((t: any) => {
          const isOwner = isAdmin || t.created_by === currentUserId || memberRoleMap.get(t.id) === 'owner';
          const role = isOwner ? 'owner' : (memberRoleMap.get(t.id) || 'viewer');
          const hl = highlightMap.get(t.id);
          return {
            ...t,
            isOwner,
            userRole: role,
            highlightPlace: hl?.place || t.highlightPlace,
            highlightCity: hl?.city || t.highlightCity,
          };
        });

        setTrips(enrichedTrips);
        if (effectiveMode === 'my') {
          try {
            localStorage.setItem(`travel_tracker_home_trips_cache_${currentUserId}`, JSON.stringify(enrichedTrips));
          } catch {}
        }
      }
    } catch (err) {
      console.error('Error fetching trips:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // ดักจับกรณีผู้ใช้คลิกลิงก์ Reset Password จากอีเมลที่อาจถูกส่งมาที่ Root URL (/)
    if (typeof window !== 'undefined') {
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        window.location.replace(`/login${window.location.search}${window.location.hash}`);
        return;
      }
    }

    // Clean up legacy unkeyed caches to prevent cross-account leak
    try {
      localStorage.removeItem('travel_tracker_home_trips_cache');
      localStorage.removeItem('travel_tracker_cached_profile');
    } catch {}

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setFxRate(getCustomJpyToThbRate());
      void checkUserAndFetchTrips();
    });
    return () => {
      cancelled = true;
    };
  }, [checkUserAndFetchTrips]);

  // สร้างทริปใหม่ พร้อม Popup แจ้งเตือนสวยงามและ Redirect อัตโนมัติ
  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) return;

    setActionLoading(true);
    try {
      // ดึง ID ผู้ใช้ปัจจุบัน
      const { data: { session } } = await supabase.auth.getSession();
      const currentUserId = session?.user?.id || user?.id;

      if (!currentUserId) {
        toast.error('กรุณาเข้าสู่ระบบก่อนสร้างทริป');
        router.push('/login');
        return;
      }

      // บันทึกลงตาราง trips (ใช้ created_by)
      const { data, error } = await supabase
        .from('trips')
        .insert([
          {
            name: formData.title.trim(),
            total_budget: Number(formData.budget) || 0,
            currency: formData.currency,
            start_date: formData.startDate || null,
            end_date: formData.endDate || null,
            created_by: currentUserId,
          },
        ])
        .select()
        .single();

      if (error) {
        console.error('Create trip error:', error);
        toast.error('เกิดข้อผิดพลาดในการสร้างทริป: ' + error.message);
        return;
      }

      if (data) {
        // เพิ่มเจ้าของทริปในตารางสมาชิก (role: owner)
        try {
          await supabase.from('trip_members').insert([
            {
              trip_id: data.id,
              user_id: currentUserId,
              role: 'owner',
            },
          ]);
        } catch (memErr) {
          console.warn('Trip members auto add warn:', memErr);
        }

        // เติมแผนเที่ยวตั้งต้นจากไอเดียแนะนำ (Part 3 #7)
        const activeTemplateTitle =
          starterTemplateTitle || (findStarterTemplate(formData.title) ? formData.title : null);
        if (seedStarterPlan && activeTemplateTitle) {
          try {
            const starterRows = buildStarterItineraryRows(
              data.id,
              activeTemplateTitle,
              formData.startDate || undefined
            );
            if (starterRows.length > 0) {
              const { error: seedErr } = await supabase.from('itinerary_items').insert(starterRows);
              if (seedErr) console.warn('Starter itinerary seed warn:', seedErr);
            }
          } catch (seedEx) {
            console.warn('Starter itinerary seed exception:', seedEx);
          }
        }

        // Initialize clean empty state for new trips so no personal/regional preset items appear on blank trips (P1.3)
        try {
          localStorage.setItem(`travel_shopping_bag_v1_${data.id}`, '[]');
          localStorage.setItem(`ticket_vault_${data.id}`, '[]');
        } catch {}

        // อัปเดต State และ Local Cache ทันที
        const enrichedTrip = {
          ...data,
          isOwner: true,
          userRole: 'owner',
        };
        const newTripList = [enrichedTrip, ...trips];
        setTrips(newTripList);
        try {
          localStorage.setItem(`travel_tracker_home_trips_cache_${currentUserId}`, JSON.stringify(newTripList));
        } catch {}

        setShowCreateModal(false);
        resetForm();
        setCreatedTripSuccess(data);
        triggerConfetti();
        toast.success(`🎉 สร้างทริป "${data.name}" เรียบร้อยแล้ว!`);

        // Auto navigate ไปยังหน้าทริป
        setTimeout(() => {
          router.push(`/trips/${data.id}`);
        }, 1200);
      }
    } catch (err: any) {
      console.error('Create trip exception:', err);
      toast.error('เกิดข้อผิดพลาด: ' + (err.message || 'ไม่สามารถสร้างทริปได้'));
    } finally {
      setActionLoading(false);
    }
  };

  // แก้ไขทริป
  const handleUpdateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip || !formData.title.trim()) return;

    // ตรวจสอบสิทธิ์: เฉพาะเจ้าของ หรือ editor เท่านั้น
    if (!selectedTrip.isOwner && selectedTrip.userRole !== 'editor') {
      toast.error('คุณไม่มีสิทธิ์แก้ไขข้อมูลทริปนี้ (เฉพาะเจ้าของหรือผู้แก้ไข)');
      setShowEditModal(false);
      return;
    }

    setActionLoading(true);
    try {
      const { error } = await supabase
        .from('trips')
        .update({
          name: formData.title.trim(),
          total_budget: Number(formData.budget) || 0,
          currency: formData.currency,
          start_date: formData.startDate || null,
          end_date: formData.endDate || null,
        })
        .eq('id', selectedTrip.id);

      if (!error) {
        const updated = trips.map(t => t.id === selectedTrip.id ? {
          ...t,
          name: formData.title.trim(),
          total_budget: Number(formData.budget) || 0,
          currency: formData.currency,
          start_date: formData.startDate || null,
          end_date: formData.endDate || null,
        } : t);
        setTrips(updated);
        try {
          const currentUserId = user?.id;
          if (currentUserId) {
            localStorage.setItem(`travel_tracker_home_trips_cache_${currentUserId}`, JSON.stringify(updated));
          }
        } catch {}

        setShowEditModal(false);
        setSelectedTrip(null);
        resetForm();
        toast.success('แก้ไขข้อมูลทริปเรียบร้อยแล้ว ✨');
      } else {
        toast.error('เกิดข้อผิดพลาดในการแก้ไขทริป: ' + error.message);
      }
    } catch (err: any) {
      toast.error('เกิดข้อผิดพลาด: ' + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // ลบทริป
  const handleDeleteTrip = async () => {
    if (!selectedTrip) return;

    // ตรวจสอบสิทธิ์: เฉพาะเจ้าของทริปเท่านั้นที่สามารถลบทริปได้
    if (!selectedTrip.isOwner && selectedTrip.created_by !== user?.id) {
      toast.error('เฉพาะเจ้าของทริปเท่านั้นที่สามารถลบทริปนี้ได้');
      setShowDeleteModal(false);
      return;
    }

    setActionLoading(true);

    try {
      const [itinDel, expDel, memDel] = await Promise.all([
        supabase.from('itinerary_items').delete().eq('trip_id', selectedTrip.id),
        supabase.from('expenses').delete().eq('trip_id', selectedTrip.id),
        supabase.from('trip_members').delete().eq('trip_id', selectedTrip.id),
      ]);
      const childErr = itinDel.error || expDel.error || memDel.error;
      if (childErr) {
        toast.error('ไม่สามารถลบข้อมูลย่อยของทริปได้: ' + childErr.message);
        return;
      }
      const { error } = await supabase.from('trips').delete().eq('id', selectedTrip.id);

      if (!error) {
        const updated = trips.filter(t => t.id !== selectedTrip.id);
        setTrips(updated);
        try {
          const currentUserId = user?.id;
          if (currentUserId) {
            localStorage.setItem(`travel_tracker_home_trips_cache_${currentUserId}`, JSON.stringify(updated));
          }
        } catch {}
        setShowDeleteModal(false);
        setSelectedTrip(null);
        toast.success('ลบทริปเรียบร้อยแล้ว');
      } else {
        toast.error('เกิดข้อผิดพลาดในการลบทริป: ' + error.message);
      }
    } catch (err: any) {
      toast.error('เกิดข้อผิดพลาด: ' + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // เข้าร่วมทริปด้วยรหัสเชิญแบบปลอดภัย (รองรับทั้งรหัสเชิญสุ่ม 16 หลัก และ UUID พร้อมจำกัดอัตราการสุ่มเดา)
  const handleJoinTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || !user) return;

    setJoinLoading(true);
    setJoinError('');

    try {
      const code = joinCode.trim();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setJoinError('กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
        setJoinLoading(false);
        return;
      }

      const res = await fetch('/api/trips/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ code }),
      });
      const json = await res.json();

      if (!res.ok || !json?.success) {
        setJoinError(json?.error || 'ไม่พบทริปตามรหัสเชิญนี้ กรุณาตรวจสอบอีกครั้ง');
        setJoinLoading(false);
        return;
      }

      setShowJoinModal(false);
      setJoinCode('');
      toast.success(`เข้าร่วมทริป "${json.tripName || 'ทริป'}" เรียบร้อยแล้ว! 🎉`);
      await checkUserAndFetchTrips();
      router.push(`/trips/${json.tripId}`);
    } catch (err: any) {
      setJoinError('เกิดข้อผิดพลาด: ' + err.message);
    } finally {
      setJoinLoading(false);
    }
  };

  const openCreateModal = () => {
    resetForm();
    setShowCreateModal(true);
  };

  const openEditModal = (t: any, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedTrip(t);
    setFormData({
      title: t.name || t.title || '',
      budget: String(t.total_budget ?? t.budget ?? 100000),
      currency: t.currency || 'JPY',
      startDate: t.start_date || '',
      endDate: t.end_date || '',
    });
    setShowEditModal(true);
  };

  const openDeleteModal = (t: any, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedTrip(t);
    setShowDeleteModal(true);
  };

  const resetForm = () => {
    setFormData({
      title: '',
      budget: '100000',
      currency: 'JPY',
      startDate: '',
      endDate: '',
    });
    setStarterTemplateTitle(null);
    setSeedStarterPlan(true);
  };

  const [tripFilterStatus, setTripFilterStatus] = useState<'all' | 'upcoming' | 'past'>('all');

  const tripStats = useMemo(() => {
    const total = trips.length;
    let upcomingCount = 0;
    let pastCount = 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    trips.forEach((t) => {
      const dateToCheck = t.end_date ? new Date(t.end_date) : t.start_date ? new Date(t.start_date) : null;
      if (!dateToCheck) {
        upcomingCount++;
      } else if (dateToCheck < now) {
        pastCount++;
      } else {
        upcomingCount++;
      }
    });

    return { total, upcomingCount, pastCount };
  }, [trips]);

  const filteredTrips = useMemo(() => {
    let list = trips;
    if (deferredSearchQuery.trim()) {
      list = list.filter((t) => {
        const name = t.name || t.title || '';
        return name.toLowerCase().includes(deferredSearchQuery.toLowerCase());
      });
    }

    if (tripFilterStatus === 'all') return list;

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    return list.filter((t) => {
      const dateToCheck = t.end_date ? new Date(t.end_date) : t.start_date ? new Date(t.start_date) : null;
      if (!dateToCheck) return tripFilterStatus === 'upcoming';
      const isPast = dateToCheck < now;
      return tripFilterStatus === 'past' ? isPast : !isPast;
    });
  }, [trips, deferredSearchQuery, tripFilterStatus]);

  const totalCombinedBudgetInThb = useMemo(() => {
    return trips.reduce((acc, curr) => {
      const budget = Number(curr.total_budget ?? curr.budget ?? 0);
      const currCode = curr.currency || 'JPY';
      return acc + convertToThb(budget, currCode, fxRate);
    }, 0);
  }, [trips, fxRate]);

  const userCat = getCatAvatar(profile?.avatar_id);
  const userDisplayName = profile?.display_name || user?.email?.split('@')[0] || 'นักเดินทาง';

  // Interactive Cat Tips Widget State
  const CAT_TRAVEL_TIPS = [
    { id: 1, tag: 'บัตรเดินทาง & Smart Wallet', text: 'เพิ่มบัตร Suica หรือ ICOCA ลงใน Apple Wallet หรือ Wallet บนมือถือ แตะเข้าเกต JR และรถไฟใต้ดินได้ทันที ไม่ต้องต่อคิวซื้อตั๋ว!' },
    { id: 2, tag: 'Tax-Free Shopping', text: 'ช้อปปิ้งที่ดองกี้หรือห้างในญี่ปุ่นเกิน 5,000 เยน แสดง Passport รับส่วนลดภาษี 10% ทันที' },
    { id: 3, tag: 'Exchange & Cash', text: 'ร้านอาหารสตรีทฟู้ดและตู้กดตั๋วราเมงยังนิยมเงินสด พกเหรียญ 100/500 เยนติดกระเป๋าไว้เสมอ' },
    { id: 4, tag: 'Offline Mode', text: 'ทริปนี้รองรับโหมดออฟไลน์เต็มรูปแบบ แม้ไม่มีเน็ตบนเครื่องบินหรือรถไฟใต้ดินก็เปิดดูแพลนได้ 100%' },
    { id: 5, tag: 'Luggage & Trains', text: 'รถไฟชินคันเซ็นสำหรับกระเป๋าขนาดใหญ่ (รวมเกิน 160 ซม.) ต้องจองที่นั่งพร้อมที่วางสัมภาระล่วงหน้า' }
  ];
  const [currentTipIndex, setCurrentTipIndex] = useState(0);

  // Quick Currency Mini-Calculator State
  const [showFxCalculator, setShowFxCalculator] = useState(false);
  const [quickCalcAmount, setQuickCalcAmount] = useState('10000');
  const [quickCalcCurr, setQuickCalcCurr] = useState<'JPY' | 'CNY' | 'USD' | 'EUR' | 'KRW'>('JPY');
  const quickRates: Record<string, { rate: number; label: string; symbol: string; flag: string }> = {
    JPY: { rate: fxRate || 0.235, label: 'JPY', symbol: '¥', flag: '🇯🇵' },
    CNY: { rate: 4.75, label: 'CNY', symbol: '元', flag: '🇨🇳' },
    USD: { rate: 34.50, label: 'USD', symbol: '$', flag: '🇺🇸' },
    EUR: { rate: 37.80, label: 'EUR', symbol: '€', flag: '🇪🇺' },
    KRW: { rate: 0.026, label: 'KRW', symbol: '₩', flag: '🇰🇷' },
  };

  // ทริปที่กำลังเดินทาง / ทริปถัดไป (แสดงแบนเนอร์เด่นเฉพาะเมื่อมีมากกว่า 1 ทริป เพื่อไม่ให้การ์ดซ้ำ 2 จุด)
  const upcomingTrip = useMemo(() => {
    if (!trips || trips.length <= 1) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const activeOrNext = trips
      .filter((t) => {
        const end = t.end_date ? new Date(t.end_date) : t.start_date ? new Date(t.start_date) : null;
        if (!end) return false;
        end.setHours(0, 0, 0, 0);
        return end >= today;
      })
      .sort((a, b) => {
        const aStart = a.start_date ? new Date(a.start_date).getTime() : Number.MAX_SAFE_INTEGER;
        const bStart = b.start_date ? new Date(b.start_date).getTime() : Number.MAX_SAFE_INTEGER;
        return aStart - bStart;
      });
    return activeOrNext[0] || null;
  }, [trips]);

  const gridDisplayTrips = useMemo(() => {
    if (upcomingTrip && tripFilterStatus === 'all' && !deferredSearchQuery.trim()) {
      return filteredTrips.filter((t) => t.id !== upcomingTrip.id);
    }
    return filteredTrips;
  }, [filteredTrips, upcomingTrip, tripFilterStatus, deferredSearchQuery]);

  const daysUntilTrip = useMemo(() => {
    if (!upcomingTrip?.start_date) return null;
    const target = new Date(upcomingTrip.start_date);
    const now = new Date();
    target.setHours(0, 0, 0, 0);
    now.setHours(0, 0, 0, 0);
    const diffTime = target.getTime() - now.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }, [upcomingTrip]);

  const openCreateModalWithIdea = (ideaTitle: string, curr: string = 'JPY') => {
    resetForm();
    const hasTemplate = Boolean(findStarterTemplate(ideaTitle));
    setStarterTemplateTitle(hasTemplate ? ideaTitle : null);
    setSeedStarterPlan(hasTemplate);
    setFormData((prev) => ({
      ...prev,
      title: ideaTitle,
      currency: curr,
    }));
    setShowCreateModal(true);
  };

  // สร้างทริปตัวอย่างพร้อมข้อมูลแผนเที่ยวและรายจ่ายเบื้องต้นในคลิกเดียวสำหรับผู้ใช้ใหม่ (P2.1)
  const handleCreateSampleTrip = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const currentUserId = session?.user?.id || user?.id;
      if (!currentUserId) {
        router.push(`/trips/${DEMO_TRIP_ID}`);
        return;
      }

      const { data, error } = await supabase
        .from('trips')
        .insert([
          {
            name: DEMO_TRIP.name,
            total_budget: DEMO_TRIP.total_budget,
            currency: DEMO_TRIP.currency,
            start_date: DEMO_TRIP.start_date,
            end_date: DEMO_TRIP.end_date,
            created_by: currentUserId,
          },
        ])
        .select()
        .single();

      if (error || !data) {
        toast.info('เปิดโหมดทริปตัวอย่างให้ทดลองใช้งานทันที');
        router.push(`/trips/${DEMO_TRIP_ID}`);
        return;
      }

      await supabase.from('trip_members').insert([
        { trip_id: data.id, user_id: currentUserId, role: 'owner' },
      ]);

      const itinRows = DEMO_ITINERARY.map((item, idx) => ({
        trip_id: data.id,
        date_label: item.date_label,
        time_slot: item.time_slot,
        city: item.city,
        main_place: item.main_place,
        main_place_links: item.main_place_links,
        food_recommendation: item.food_recommendation,
        food_links: item.food_links,
        transport_info: item.transport_info,
        backup_plan: item.backup_plan,
        backup_links: item.backup_links,
        sort_order: idx + 1,
      }));
      await supabase.from('itinerary_items').insert(itinRows);

      try {
        localStorage.setItem(`travel_shopping_bag_v1_${data.id}`, '[]');
        localStorage.setItem(`ticket_vault_${data.id}`, '[]');
      } catch {}

      const enrichedTrip = { ...data, isOwner: true, userRole: 'owner' };
      const newTripList = [enrichedTrip, ...trips];
      setTrips(newTripList);
      try {
        localStorage.setItem(`travel_tracker_home_trips_cache_${currentUserId}`, JSON.stringify(newTripList));
      } catch {}

      triggerConfetti();
      toast.success('สร้างทริปตัวอย่างพร้อมแผนเที่ยวเรียบร้อยแล้ว!');
      router.push(`/trips/${data.id}`);
    } catch {
      router.push(`/trips/${DEMO_TRIP_ID}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleQuickLogout = async () => {
    if (!window.confirm('คุณแน่ใจหรือไม่ว่าต้องการออกจากระบบ?')) return;
    toast.info('กำลังออกจากระบบ...');
    try {
      await performSecureSignOut();
    } catch (err) {
      console.error('Signout error', err);
    } finally {
      window.location.replace('/login');
    }
  };

  const { pullDistance, isRefreshing, isReadyToRefresh } = usePullToRefresh({
    onRefresh: checkUserAndFetchTrips,
  });

  if (loading && !user && trips.length === 0) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-grid-pattern bg-[#f8fafd] dark:bg-[#0d131f]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-[#4cd7f6]" />
        <span className="text-sm font-bold text-slate-600 dark:text-slate-300">กำลังเตรียมสมุดแผนเที่ยว...</span>
      </div>
    );
  }

  if (!loading && !user) {
    return (
      <LandingHeroDemo
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />
    );
  }

  return (
    <div className="relative min-h-screen pb-20 bg-grid-pattern transition-colors duration-300">
      
      {/* iOS/iPad Touch Pull-to-Refresh Indicator */}
      <PullToRefreshIndicator
        pullDistance={pullDistance}
        isRefreshing={isRefreshing}
        isReadyToRefresh={isReadyToRefresh}
      />

      {/* ==================== TOP NAVIGATION ==================== */}
      <nav className="sticky top-0 z-40 border-b border-[#e2e8f0] dark:border-[#24324a] bg-[#ffffff]/95 dark:bg-[#0d131f]/95 backdrop-blur-xl shadow-xs transition-colors safe-top-nav">
        <div className="max-w-5xl mx-auto safe-nav-container px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5 group">
              <img
                src="/app-logo.png"
                alt="Travel Tracker Logo"
                className="w-9 h-9 rounded-xl object-cover shadow-sm border border-slate-200/80 dark:border-[#24324a] group-hover:scale-105 transition-transform"
              />
              <div>
                <span className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                  Travel Tracker
                </span>
                <span className="block text-xs font-bold text-blue-600 dark:text-blue-400">
                  สมุดแผนเที่ยวและงบประมาณ
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {/* Super Admin Console Button */}
            {isSuper && (
              <button
                onClick={() => setShowSuperAdminModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:scale-105 active:scale-95 shadow-2xs transition-all cursor-pointer"
                title="เปิดผู้ดูแลระบบ"
                aria-label="เปิดคอนโซลผู้ดูแลระบบ"
              >
                <span className="text-sm">👑</span>
                <span className="text-xs font-black hidden sm:inline">ผู้ดูแล</span>
              </button>
            )}

            {/* Notification Bell */}
            <NotificationBell tripTitle="ศูนย์แจ้งเตือนทริป" currentUser={user} userDisplayName={userDisplayName} trips={trips} />

            {/* Profile Avatar Button */}
            <button
              onClick={() => setShowProfileModal(true)}
              className="flex items-center gap-2 px-2.5 sm:pr-3 py-1.5 min-h-[44px] min-w-[44px] rounded-2xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] hover:border-blue-500 hover:scale-105 shadow-2xs transition-all cursor-pointer group justify-center"
              title="ตั้งค่าโปรไฟล์"
              aria-label="ตั้งค่าโปรไฟล์"
            >
              <div className={`w-7 h-7 rounded-lg bg-gradient-to-tr ${userCat.bgGradient} flex items-center justify-center text-xs shadow-2xs overflow-hidden`}>
                {userCat.imgUrl ? (
                  <img src={userCat.imgUrl} alt={userCat.name} className="w-full h-full object-cover" />
                ) : (
                  userCat.emoji
                )}
              </div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 max-w-[100px] truncate hidden sm:inline">
                {userDisplayName}
              </span>
            </button>

            {/* Dark/Light Switcher */}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2.5 rounded-xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:rotate-45 shadow-2xs transition-all duration-300 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
              title="สลับโหมด มืด/สว่าง"
              aria-label="Toggle theme"
            >
              <Sun className="h-4 w-4 text-amber-400 hidden dark:block" />
              <Moon className="h-4 w-4 text-slate-700 block dark:hidden" />
            </button>

            {/* Quick Logout Button */}
            <button
              onClick={handleQuickLogout}
              className="p-2.5 rounded-xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-400 hover:text-rose-500 hover:border-rose-300 shadow-2xs transition-all cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </nav>

      {/* ==================== MAIN CONTENT CONTAINER ==================== */}
      <main className="relative z-10 max-w-5xl mx-auto px-4 safe-area-x pt-6 space-y-6">

        {/* ==================== 1. EDITORIAL WELCOME BAR & TABULAR STATS ==================== */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-[#e2e8f0] dark:border-[#24324a] bg-[#ffffff] dark:bg-[#161c27] shadow-[0_8px_24px_-14px_rgba(35,28,20,0.1)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
              <span className="text-xs font-bold tracking-wide text-[#2563eb] dark:text-amber-400">
                ผู้ช่วยวางแผนและจัดการงบทริป
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-serif font-black text-[#1e3a8a] dark:text-white tracking-tight">
              สวัสดี, {userDisplayName}
            </h1>
            <p className="text-xs text-[#6B6254] dark:text-slate-400 font-medium">
              บันทึกเรื่องราวการเดินทาง จัดการงบประมาณ และเตรียมความพร้อมสำหรับทุกจุดหมาย
            </p>
          </div>

          {/* Travo Tabular Stats Deck */}
          <div className="flex items-center gap-4 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 sm:border-l border-[#e2e8f0] dark:border-[#24324a] sm:pl-6 shrink-0">
            <div>
              <span className="text-xs font-bold text-[#7A7061] dark:text-slate-400 block mb-0.5">
                ทริปทั้งหมด
              </span>
              <span className="text-lg sm:text-xl font-black text-[#1e3a8a] dark:text-white">
                {loading && trips.length === 0 ? <span className="inline-block w-5 h-5 rounded bg-slate-200 dark:bg-[#24324a] animate-pulse" /> : trips.length}
              </span>
            </div>
            <div className="h-8 w-px bg-[#e2e8f0] dark:bg-[#24324a]" />
            <div>
              <span className="text-xs font-bold text-[#2563eb] dark:text-blue-400 block mb-0.5">
                กำลังจะถึง
              </span>
              <span className="text-lg sm:text-xl font-black text-[#2563eb] dark:text-blue-400">
                {loading && trips.length === 0 ? <span className="inline-block w-5 h-5 rounded bg-slate-200 dark:bg-[#24324a] animate-pulse" /> : tripStats.upcomingCount}
              </span>
            </div>
            <div className="h-8 w-px bg-[#e2e8f0] dark:bg-[#24324a]" />
            <div>
              <span className="text-xs font-bold text-[#7A7061] dark:text-slate-400 block mb-0.5">
                งบรวมเทียบเท่า (THB)
              </span>
              <span className="text-lg sm:text-xl font-black text-[#1e3a8a] dark:text-white">
                {loading && trips.length === 0 ? <span className="inline-block w-12 h-5 rounded bg-slate-200 dark:bg-[#24324a] animate-pulse" /> : `฿${Math.round(totalCombinedBudgetInThb).toLocaleString()}`}
              </span>
            </div>
          </div>
        </div>

        {/* ==================== 2. SINGLE PROTAGONIST HERO (MODERN JAPANESE EDITORIAL SPOTLIGHT) ==================== */}
        {upcomingTrip && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="relative rounded-3xl border border-[#e2e8f0] border-l-4 border-l-[#2563eb] dark:border-[#24324a] dark:border-l-[#2563eb] bg-[#ffffff] dark:bg-[#161c27] text-[#1e3a8a] dark:text-white overflow-hidden shadow-[0_12px_30px_-16px_rgba(35,28,20,0.14)] group"
          >
            {/* Subtle Warm Paper Wash Accent */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#f1f5f9]/75 via-transparent to-[#f1f5f9]/40 dark:from-[#0d131f]/60 dark:via-transparent dark:to-transparent pointer-events-none" />

            <div className="relative z-10 p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 text-left">
              {/* Architectural Destination Thumbnail Preview (Desktop / Tablet) */}
              <div
                className="hidden sm:block w-36 md:w-44 aspect-[16/10] rounded-2xl overflow-hidden border border-[#e2e8f0] dark:border-[#24324a] shrink-0 shadow-xs relative"
                style={{ aspectRatio: '16 / 10' }}
              >
                <TripCoverMedia
                  tripId={upcomingTrip.id}
                  tripName={upcomingTrip.name || upcomingTrip.title || 'ทริปท่องเที่ยว'}
                  highlightPlace={upcomingTrip.highlightPlace}
                  highlightCity={upcomingTrip.highlightCity}
                  coverImage={upcomingTrip.cover_image}
                  idx={0}
                  priority
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />
              </div>

              <div className="space-y-2 text-left flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider bg-[#2563eb]/10 text-[#2563eb] border border-[#2563eb]/25 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb] animate-pulse" />
                    <span>ทริปถัดไปที่กำลังจะถึง</span>
                  </span>

                  {daysUntilTrip !== null && (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1.5 border ${
                      daysUntilTrip <= 0
                        ? 'bg-emerald-600/10 text-emerald-800 border-emerald-600/25 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30'
                        : 'bg-[#eff6ff] text-[#1e3a8a] border-[#e2e8f0] dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30'
                    }`}>
                      <Clock className="h-3 w-3" />
                      {daysUntilTrip > 0
                        ? `อีก ${daysUntilTrip} วันออกเดินทาง`
                        : daysUntilTrip === 0
                        ? 'ออกเดินทางวันนี้'
                        : 'กำลังเดินทาง'}
                    </span>
                  )}

                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-[#f1f5f9] dark:bg-white/10 text-[#475569] dark:text-white/90 border border-[#e2e8f0] dark:border-white/15">
                    {upcomingTrip.currency || 'JPY'}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-serif font-black text-[#1e3a8a] dark:text-white tracking-tight leading-snug break-words">
                  {upcomingTrip.name || upcomingTrip.title}
                </h2>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569] dark:text-slate-300 font-medium">
                  {upcomingTrip.start_date && (
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#2563eb] dark:text-blue-400" />
                      <span>
                        {formatThaiDateRange(upcomingTrip.start_date, upcomingTrip.end_date)}
                      </span>
                    </span>
                  )}
                  <span className="text-[#cbd5e1] dark:text-slate-600">•</span>
                  <span className="flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-[#1e3a8a] dark:text-blue-400" />
                    <span>
                      งบ {Number(upcomingTrip.total_budget ?? upcomingTrip.budget ?? 0).toLocaleString()} {upcomingTrip.currency || 'JPY'}
                      {(upcomingTrip.currency || 'JPY') !== 'THB' && Number(upcomingTrip.total_budget ?? upcomingTrip.budget ?? 0) > 0
                        ? ` (≈ ฿${Math.round(convertToThb(Number(upcomingTrip.total_budget ?? upcomingTrip.budget ?? 0), upcomingTrip.currency || 'JPY', fxRate)).toLocaleString()})`
                        : ''}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
                <Link
                  href={`/trips/${upcomingTrip.id}`}
                  className="flex-1 md:flex-none px-6 py-3 rounded-2xl bg-[#1e3a8a] hover:bg-[#2563eb] dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-bold text-xs sm:text-sm shadow-sm hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>เข้าสู่ทริป</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== 3. UTILITIES DOCK: LIVE FX QUICK BAR & TRAVEL NOTE ==================== */}
        <div className="p-3.5 sm:p-4 rounded-2xl border border-[#e2e8f0] dark:border-[#24324a] bg-[#ffffff] dark:bg-[#161c27] shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            
            {/* Left: Quick FX Pill & Join Trip Button */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowFxCalculator(!showFxCalculator)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                  showFxCalculator
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-800'
                    : 'bg-slate-50 dark:bg-[#0d131f] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#24324a] hover:border-blue-400'
                }`}
              >
                <Coins className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span className="font-mono">1 JPY = {Number(fxRate).toFixed(3)} THB</span>
                <span className="text-xs opacity-75 hidden sm:inline">คำนวณแปลงเงิน</span>
                {showFxCalculator ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setShowJoinModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-[#0d131f] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#24324a] hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-all cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>เข้าร่วมด้วยรหัสทริป</span>
              </button>
            </div>

            {/* Right: Cat Travel Tip Single-line Carousel */}
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
              <span className="font-bold text-xs text-blue-600 dark:text-blue-400 shrink-0">
                💡 เกร็ดการเดินทาง:
              </span>
              <span className="truncate max-w-[240px] sm:max-w-xs md:max-w-md">
                {CAT_TRAVEL_TIPS[currentTipIndex].text}
              </span>
              <button
                type="button"
                onClick={() => setCurrentTipIndex((prev) => (prev + 1) % CAT_TRAVEL_TIPS.length)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                title="ข้อคิดถัดไป"
              >
                <Shuffle className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Collapsible Quick Currency Converter Drawer */}
          <AnimatePresence>
            {showFxCalculator && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden pt-3 border-t border-slate-200/80 dark:border-[#24324a]"
              >
                <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-[#0d131f] border border-slate-200/70 dark:border-[#24324a] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Calculator className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>คำนวณอัตราแลกเปลี่ยนแบบ Real-Time</span>
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      ทศนิยม 3 ตำแหน่ง • อิงอัตราแลกเปลี่ยนเฉลี่ย
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    {/* Currency Selector Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {(['JPY', 'CNY', 'USD', 'EUR', 'KRW'] as const).map((curr) => {
                        const info = quickRates[curr];
                        const isSelected = quickCalcCurr === curr;
                        return (
                          <button
                            key={curr}
                            type="button"
                            onClick={() => setQuickCalcCurr(curr)}
                            className={`px-3 py-1 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                              isSelected
                                ? 'bg-blue-600 text-white border-blue-500 shadow-2xs'
                                : 'bg-white dark:bg-[#161c27] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#24324a] hover:border-blue-400'
                            }`}
                          >
                            {info.flag} {info.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Amount input & result */}
                    <div className="flex items-center gap-3 bg-white dark:bg-[#161c27] p-2 rounded-xl border border-slate-200 dark:border-[#24324a]">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-400 font-mono">{quickCalcCurr}:</span>
                        <input
                          type="number"
                          value={quickCalcAmount}
                          onChange={(e) => setQuickCalcAmount(e.target.value)}
                          className="w-24 text-right font-mono font-bold text-xs p-1 rounded border border-slate-200 dark:border-[#24324a] bg-slate-50 dark:bg-[#0d131f] text-slate-900 dark:text-white outline-none focus:border-blue-500"
                          placeholder="10000"
                        />
                      </div>
                      <span className="text-slate-400">=</span>
                      <div className="flex items-center gap-1">
                        <span className="font-mono font-black text-blue-600 dark:text-blue-400 text-sm">
                          ฿{((Number(quickCalcAmount) || 0) * (quickRates[quickCalcCurr]?.rate || 1)).toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 })}
                        </span>
                        <span className="text-xs font-bold text-slate-400 font-mono">THB</span>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ==================== SUPER ADMIN GLOBAL MODE BAR ==================== */}
        {isSuper && (
          <div className="p-3.5 sm:p-4 rounded-3xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-purple-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">👑</span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-black text-amber-700 dark:text-amber-400">
                    Super Admin Mode
                  </h3>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    ({user?.email})
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  คุณมีสิทธิ์ควบคุมสูงสุด สามารถสลับดูเฉพาะทริปของตนเอง หรือทริปทั้งหมดของทุกคนในระบบได้
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <div className="flex items-center p-1 rounded-2xl bg-white/80 dark:bg-[#0d131f] border border-amber-500/30">
                <button
                  type="button"
                  onClick={() => {
                    setAdminViewMode('my');
                    checkUserAndFetchTrips('my');
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    adminViewMode === 'my'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
                  }`}
                >
                  ทริปของฉัน
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminViewMode('all');
                    checkUserAndFetchTrips('all');
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    adminViewMode === 'all'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-amber-600 dark:text-amber-400 hover:text-amber-500'
                  }`}
                >
                  <span>👑 ดูทริปทั้งหมด ({trips.length})</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowSuperAdminModal(true)}
                className="px-3.5 py-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-xs shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-1"
              >
                <span>คอนโซล</span>
              </button>
            </div>
          </div>
        )}

        {/* ==================== 3. ACTION BAR & SEARCH & FILTERS (TravelGo Clean Super-App) ==================== */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="ค้นหาชื่อทริป หรือจุดหมายปลายทาง..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-white dark:bg-[#161c27] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-500 transition-all font-medium"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Status Filter Segment Pills */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#161c27] border border-slate-200/80 dark:border-[#24324a]">
            <button
              type="button"
              onClick={() => setTripFilterStatus('all')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                tripFilterStatus === 'all'
                  ? 'bg-white dark:bg-[#0d131f] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              ทั้งหมด ({trips.length})
            </button>
            <button
              type="button"
              onClick={() => setTripFilterStatus('upcoming')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                tripFilterStatus === 'upcoming'
                  ? 'bg-white dark:bg-[#0d131f] text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              เร็วๆ นี้ ({tripStats.upcomingCount})
            </button>
            <button
              type="button"
              onClick={() => setTripFilterStatus('past')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                tripFilterStatus === 'past'
                  ? 'bg-white dark:bg-[#0d131f] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              ที่ผ่านมา ({tripStats.pastCount})
            </button>
          </div>

          {/* Home Trip View Switcher (Thumbnail Cover Grid vs Compact Boarding List) */}
          <div
            role="group"
            aria-label="สลับมุมมองรายการทริป"
            className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#161c27] border border-slate-200/80 dark:border-[#24324a]"
          >
            <button
              type="button"
              onClick={() => handleSwitchHomeTripView('thumbnail')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                homeTripViewMode === 'thumbnail'
                  ? 'bg-white dark:bg-[#0d131f] text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
              title="มุมมองการ์ดปกภาพสถานที่"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>การ์ดปก</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchHomeTripView('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                homeTripViewMode === 'list'
                  ? 'bg-white dark:bg-[#0d131f] text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
              title="มุมมองรายการตั๋วย่อ"
            >
              <AlignJustify className="h-3.5 w-3.5" />
              <span>รายการตั๋ว</span>
            </button>
          </div>

          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>สร้างทริปใหม่</span>
          </button>
        </div>

        {/* ==================== 4. TRIP CARDS GRID / BOARDING LIST ==================== */}
        <div id="home-trips-container" tabIndex={-1} className="outline-none">
        {loading && trips.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">กำลังโหลดรายการทริป...</span>
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="text-center py-14 border border-dashed border-slate-300 dark:border-[#24324a] rounded-3xl p-8 bg-white dark:bg-[#161c27]">
            <Compass className="h-10 w-10 text-blue-600 dark:text-blue-400 mx-auto mb-3 opacity-80" />
            <h3 className="font-bold text-base text-slate-900 dark:text-white mb-1">
              {trips.length === 0 ? 'ยังไม่มีทริปในบัญชีของคุณ' : 'ยังไม่มีทริปตามเงื่อนไขที่ค้นหา'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto font-medium">
              สร้างทริปแรกของคุณเพื่อเริ่มจัดตารางเที่ยวและติดตามค่าใช้จ่าย หรือกดสร้างทริปตัวอย่างพร้อมข้อมูลครบชุดได้ในคลิกเดียว
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-md cursor-pointer"
              >
                <Plus className="h-4 w-4" /> สร้างทริปใหม่
              </button>
              {trips.length === 0 && (
                <button
                  type="button"
                  onClick={() => void handleCreateSampleTrip()}
                  disabled={actionLoading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-2xl border border-blue-200 dark:border-[#4cd7f6]/35 bg-blue-50 hover:bg-blue-100 dark:bg-[#0d131f] dark:hover:bg-[#1a202c] text-blue-700 dark:text-[#4cd7f6] text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{actionLoading ? 'กำลังสร้าง...' : 'สร้างทริปตัวอย่างเพื่อทดลองใช้'}</span>
                </button>
              )}
            </div>
          </div>
        ) : homeTripViewMode === 'list' ? (
          <div className="space-y-3">
            {gridDisplayTrips.map((t, idx) => {
              const tripName = t.name || t.title || 'ทริปท่องเที่ยว';
              const tripBudget = Number(t.total_budget ?? t.budget ?? 0);
              const statusBadge = getTripStatusBadge(t.start_date, t.end_date);
              const coverMeta = getPlaceVisualMeta(t.highlightPlace || tripName, t.highlightCity, idx);

              const badgeColorClass =
                statusBadge.status === 'live'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : statusBadge.status === 'upcoming'
                  ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/30'
                  : statusBadge.status === 'completed'
                  ? 'bg-slate-100 dark:bg-[#0d131f] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-[#24324a]'
                  : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25';

              return (
                <div
                  key={t.id}
                  onClick={() => {
                    router.push(`/trips/${t.id}`);
                  }}
                  className="group relative rounded-3xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] hover:border-blue-500 dark:hover:border-blue-500/70 transition-all duration-200 cursor-pointer p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-2xs hover:shadow-md"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-16 h-16 sm:w-20 sm:h-16 rounded-2xl overflow-hidden shrink-0 relative bg-gradient-to-br ${coverMeta.gradient}`}
                      style={{ aspectRatio: '4 / 3' }}
                    >
                      <TripCoverMedia
                        tripId={t.id}
                        tripName={tripName}
                        highlightPlace={t.highlightPlace}
                        highlightCity={t.highlightCity}
                        idx={idx}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1 text-left">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black border ${badgeColorClass}`}>
                          {statusBadge.badgeText}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-[#0d131f] text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-[#24324a]">
                          {t.currency || 'JPY'}
                        </span>
                        {t.isOwner ? (
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">เจ้าของ</span>
                        ) : (
                          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">สมาชิก</span>
                        )}
                      </div>
                      <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                        {tripName}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                        <Calendar className="h-3 w-3 text-blue-500 shrink-0" />
                        <span>
                          {t.start_date
                            ? formatThaiDateRange(t.start_date, t.end_date)
                            : 'ยังไม่ได้ระบุวันเดินทาง'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-dashed border-slate-200 dark:border-[#24324a] shrink-0">
                    <div className="text-left sm:text-right">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block">
                        งบประมาณทริป
                      </span>
                      <span className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white">
                        {tripBudget > 0 ? `${tripBudget.toLocaleString()} ${t.currency || 'JPY'}` : 'ไม่ระบุงบ'}
                      </span>
                      {tripBudget > 0 && (t.currency || 'JPY') !== 'THB' && (
                        <span className="block text-xs font-mono text-slate-500 dark:text-slate-400">
                          ≈ ฿{Math.round(convertToThb(tripBudget, t.currency || 'JPY', fxRate)).toLocaleString()}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {(t.isOwner || t.userRole === 'editor') && (
                        <button
                          type="button"
                          onClick={(e) => openEditModal(t, e)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#222530] transition-colors"
                          title="แก้ไขทริป"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {t.isOwner && (
                        <button
                          type="button"
                          onClick={(e) => openDeleteModal(t, e)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                          title="ลบทริป"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs font-black text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-900/50 group-hover:bg-blue-600 group-hover:text-white transition-all">
                        <span>เปิดดูทริป</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{
              hidden: { opacity: 0 },
              visible: {
                opacity: 1,
                transition: { staggerChildren: 0.06 }
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {gridDisplayTrips.map((t, idx) => {
              const tripName = t.name || t.title || 'ทริปท่องเที่ยว';
              const tripBudget = Number(t.total_budget ?? t.budget ?? 0);
              const statusBadge = getTripStatusBadge(t.start_date, t.end_date);
              const coverMeta = getPlaceVisualMeta(t.highlightPlace || tripName, t.highlightCity, idx);

              const badgeColorClass =
                statusBadge.status === 'live'
                  ? 'bg-emerald-500/90 text-white border-emerald-400/50'
                  : statusBadge.status === 'upcoming'
                  ? 'bg-blue-600/90 text-white border-blue-400/50'
                  : statusBadge.status === 'completed'
                  ? 'bg-slate-900/80 text-slate-200 border-white/15'
                  : 'bg-indigo-600/90 text-white border-indigo-400/50';

              return (
                <motion.div
                  key={t.id}
                  variants={{
                    hidden: { opacity: 0, y: 12 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.25 } }
                  }}
                  whileHover={{ y: -4, transition: { duration: 0.15 } }}
                  onClick={() => {
                    router.push(`/trips/${t.id}`);
                  }}
                  className="group relative rounded-3xl border border-[#e2e8f0] dark:border-[#24324a] bg-[#ffffff] dark:bg-[#161c27] hover:border-[#2563eb] dark:hover:border-blue-500/70 transition-all duration-200 cursor-pointer flex flex-col justify-between overflow-hidden shadow-[0_8px_22px_-12px_rgba(35,28,20,0.12)] hover:shadow-lg"
                >
                  {/* Top Destination Cover Photo Banner (Polarsteps / Trip.com style) */}
                  <div
                    className={`relative w-full min-h-[168px] aspect-[16/9] overflow-hidden bg-gradient-to-br ${coverMeta.gradient}`}
                    style={{ aspectRatio: '16 / 9' }}
                  >
                    <TripCoverMedia
                      tripId={t.id}
                      tripName={tripName}
                      highlightPlace={t.highlightPlace}
                      highlightCity={t.highlightCity}
                      coverImage={t.cover_image}
                      idx={idx}
                      showBottomTag={true}
                      isOwner={t.isOwner}
                      userRole={t.userRole}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent pointer-events-none" />

                    {/* Top Overlaid Badges & Quick Edit/Delete */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black border backdrop-blur-md shadow-xs ${badgeColorClass}`}>
                          {statusBadge.isPulse && (
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                          )}
                          <span>{statusBadge.badgeText}</span>
                        </span>

                        <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-900/75 backdrop-blur-md text-white border border-white/15">
                          {t.currency || 'JPY'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(t.isOwner || t.userRole === 'editor') && (
                          <button
                            type="button"
                            onClick={(e) => openEditModal(t, e)}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900/65 hover:bg-slate-900 text-white/90 hover:text-white backdrop-blur-md transition-colors cursor-pointer"
                            title="แก้ไขทริป"
                            aria-label="แก้ไขทริป"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {t.isOwner && (
                          <button
                            type="button"
                            onClick={(e) => openDeleteModal(t, e)}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900/65 hover:bg-rose-600 text-white/90 hover:text-white backdrop-blur-md transition-colors cursor-pointer"
                            title="ลบทริป (เฉพาะเจ้าของ)"
                            aria-label="ลบทริป"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 text-left">
                    <div className="text-left space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-black text-base sm:text-lg text-slate-900 dark:text-white group-hover:text-blue-600 dark:hover:text-blue-400 transition-colors leading-snug text-left break-words">
                          {tripName}
                        </h3>
                        <PlaneTakeoff className="h-4 w-4 text-slate-300 dark:text-slate-600 group-hover:text-blue-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-1" />
                      </div>
                      {t.start_date ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1.5 text-left">
                          <Calendar className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                          <span>{formatThaiDateRange(t.start_date, t.end_date)}</span>
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 font-medium flex items-center gap-1.5 text-left">
                          <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>ยังไม่ได้ระบุวันเดินทาง</span>
                        </p>
                      )}
                      {statusBadge.subLabel && (
                        <p className="text-xs font-bold text-blue-600/80 dark:text-blue-400/80">
                          {statusBadge.subLabel}
                        </p>
                      )}
                    </div>

                    {/* Perforated Boarding Pass Stub Row */}
                    <div className="relative pt-3 border-t-2 border-dashed border-slate-200/80 dark:border-[#24324a] flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block">
                          งบประมาณทริป
                        </span>
                        <span className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white">
                          {tripBudget > 0 ? `${tripBudget.toLocaleString()} ${t.currency || 'JPY'}` : 'ไม่ระบุงบ'}
                        </span>
                        {tripBudget > 0 && (t.currency || 'JPY') !== 'THB' && (
                          <span className="block text-xs font-mono text-slate-500 dark:text-slate-400">
                            ≈ ฿{Math.round(convertToThb(tripBudget, t.currency || 'JPY', fxRate)).toLocaleString()}
                          </span>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs font-black text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-900/50 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 transition-all">
                        <span>เปิดดูทริป</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
        </div>

        {/* ==================== 5. NEXT TRIP IDEAS (CURATED, UNCLUTTERED EDITORIAL SHELF) ==================== */}
        {(() => {
          const totalIdeaPages = Math.ceil(NEXT_TRIP_IDEAS.length / 3);
          const safeIdeaPage = ideaPage % totalIdeaPages;
          const visibleIdeas = NEXT_TRIP_IDEAS.slice(safeIdeaPage * 3, safeIdeaPage * 3 + 3);
          return (
            <section aria-labelledby="next-trip-ideas-heading" className="pt-2 space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-4 rounded-full bg-[#2563eb] shrink-0" aria-hidden="true" />
                  <h2
                    id="next-trip-ideas-heading"
                    className="text-sm font-serif font-black text-[#1e3a8a] dark:text-white tracking-tight truncate"
                  >
                    ไอเดียทริปถัดไปที่แนะนำ
                  </h2>
                  <span className="text-xs text-[#7A7061] dark:text-slate-400 font-medium hidden sm:inline truncate">
                    • เส้นทางสายธรรมชาติ ช้อปปิ้ง และอนิเมะที่เหมาะกับทริปหน้า
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIdeaPage((prev) => (prev + 1) % totalIdeaPages)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-[#ffffff] hover:bg-[#f1f5f9] text-[#1e3a8a] border border-[#e2e8f0] hover:border-[#2563eb] dark:bg-[#161c27] dark:hover:bg-[#1a202c] dark:text-slate-200 dark:border-[#24324a] transition-colors cursor-pointer"
                  title="สลับดูเส้นทางแนะนำชุดถัดไป"
                >
                  <Shuffle className="h-3 w-3 text-[#2563eb] dark:text-blue-400" />
                  <span>สลับไอเดีย</span>
                  <span className="text-xs font-mono text-[#7A7061] dark:text-slate-400">
                    {safeIdeaPage + 1}/{totalIdeaPages}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {visibleIdeas.map((idea, idx) => (
                  <div
                    key={idea.title}
                    className="group rounded-2xl border border-[#e2e8f0] dark:border-[#24324a] bg-[#ffffff] dark:bg-[#161c27] overflow-hidden flex flex-col justify-between transition-all hover:border-[#2563eb] dark:hover:border-blue-500/60 shadow-[0_6px_18px_-12px_rgba(35,28,20,0.12)]"
                  >
                    <div className="relative h-24 w-full overflow-hidden bg-gradient-to-br from-[#2C4A3E] via-[#4A3B2C] to-[#1e3a8a]">
                      <TripCoverMedia
                        tripName={idea.title}
                        highlightPlace={idea.placeQuery}
                        highlightCity={idea.city}
                        idx={safeIdeaPage * 3 + idx}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                      <span className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded-md text-xs font-bold bg-black/55 text-white backdrop-blur-xs border border-white/15 max-w-[calc(100%-1.25rem)] truncate">
                        {idea.badge}
                      </span>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1 text-left">
                        <h3 className="text-xs font-serif font-black text-[#1e3a8a] dark:text-white leading-snug">
                          {idea.title}
                        </h3>
                        <p className="text-xs text-[#6B6254] dark:text-slate-400 leading-relaxed line-clamp-2">
                          {idea.highlight}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openCreateModalWithIdea(idea.title, idea.currency)}
                        className="w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-[#f1f5f9] hover:bg-[#1e3a8a] text-[#1e3a8a] hover:text-white border border-[#e2e8f0] dark:bg-[#0d131f] dark:hover:bg-blue-600 dark:text-slate-200 dark:border-[#24324a] transition-colors flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>เริ่มวางแผนทริปนี้</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()}

      </main>

      {/* ==================== PROFILE SETTINGS MODAL ==================== */}
      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={user}
        onProfileUpdated={(updated) => setProfile((prev: any) => ({ ...prev, ...updated }))}
      />

      {/* ==================== SUPER ADMIN MODAL ==================== */}
      <SuperAdminModal
        isOpen={showSuperAdminModal}
        onClose={() => setShowSuperAdminModal(false)}
        currentUser={user}
        currentProfile={profile}
        onRefreshTrips={() => checkUserAndFetchTrips(adminViewMode)}
      />

      {/* ==================== CREATE TRIP MODAL ==================== */}
      {showCreateModal && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center backdrop-blur-md bg-black/80 p-3 sm:p-4 overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl sm:rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-slate-200/90 dark:border-[#24324a] max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 glow-blue">
            {/* Modal Header */}
            <div className="p-4 sm:p-6 pb-4 flex justify-between items-center border-b border-slate-200/90 dark:border-[#24324a] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white text-lg shadow-md shadow-blue-500/25">
                  ✈️
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
                    สร้างทริปท่องเที่ยวใหม่ 🎌
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    กำหนดชื่อทริป, งบประมาณ และช่วงเวลาเดินทาง
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowCreateModal(false)} 
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form id="create-trip-form" onSubmit={handleCreateTrip} className="p-4 sm:p-6 pt-3 sm:pt-4 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain flex-1 min-h-0 custom-scrollbar space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                  ชื่อทริปท่องเที่ยว *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น Japan Osaka & Tokyo Trip (04-15 Dec 2026)"
                  className="w-full p-3 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-bold shadow-2xs transition-all"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              {/* Budget & Currency */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                    งบประมาณรวมทริป
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      placeholder="100000"
                      className="w-full p-3 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-black shadow-2xs transition-all"
                      value={formData.budget}
                      onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      {formData.currency}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                    สกุลเงินหลัก
                  </label>
                  <select
                    className="w-full p-3 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 font-bold shadow-2xs cursor-pointer transition-all"
                    value={formData.currency}
                    onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                  >
                    <option value="JPY">🇯🇵 JPY (เยนญี่ปุ่น - ¥)</option>
                    <option value="THB">🇹🇭 THB (บาทไทย - ฿)</option>
                    <option value="CNY">🇨🇳 CNY (หยวนจีน - 元)</option>
                    <option value="USD">🇺🇸 USD (ดอลลาร์สหรัฐ - $)</option>
                    <option value="EUR">🇪🇺 EUR (ยูโร - €)</option>
                    <option value="KRW">🇰🇷 KRW (วอนเกาหลี - ₩)</option>
                    <option value="GBP">🇬🇧 GBP (ปอนด์อังกฤษ - £)</option>
                    <option value="SGD">🇸🇬 SGD (ดอลลาร์สิงคโปร์ - S$)</option>
                  </select>
                </div>
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-400 mr-1">งบแนะนำ:</span>
                {['50000', '100000', '200000', '300000'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFormData({ ...formData, budget: preset })}
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      formData.budget === preset
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-[#1a202c] text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-[#24324a] border border-slate-200 dark:border-[#24324a]'
                    }`}
                  >
                    {Number(preset).toLocaleString()} {formData.currency}
                  </button>
                ))}
              </div>

              {/* Travel Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                    วันเริ่มเดินทาง
                  </label>
                  <input
                    type="date"
                    className="w-full p-3 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 shadow-2xs font-medium transition-all"
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                    วันเดินทางกลับ
                  </label>
                  <input
                    type="date"
                    className="w-full p-3 rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 shadow-2xs font-medium transition-all"
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  />
                </div>
              </div>

              {(() => {
                const matchedTitle =
                  starterTemplateTitle || (findStarterTemplate(formData.title) ? formData.title.trim() : null);
                const templateStops = matchedTitle ? findStarterTemplate(matchedTitle) : null;
                if (!matchedTitle || !templateStops) return null;
                return (
                  <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-[#e2e8f0] dark:border-[#2d3240] bg-[#ffffff] dark:bg-[#1a202c]/80 cursor-pointer hover:border-[#2563eb]/50 transition-colors">
                    <input
                      type="checkbox"
                      checked={seedStarterPlan}
                      onChange={(e) => setSeedStarterPlan(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#2563eb] focus:ring-[#2563eb] cursor-pointer"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
                        <span>เติมแผนเที่ยวแนะนำตั้งต้น ({templateStops.length} จุดไฮไลท์)</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                        สร้างไทม์ไลน์ สถานที่ ร้านอาหาร และ Plan B ให้พร้อมทันที (สามารถแก้ไขหรือลบทีหลังได้)
                      </p>
                    </div>
                  </label>
                );
              })()}
            </form>

            {/* Sticky Action Footer */}
            <div className="p-3.5 sm:p-4 px-4 sm:px-6 border-t border-slate-200/90 dark:border-[#24324a] flex gap-2.5 bg-slate-50/90 dark:bg-[#1a202c]/90 backdrop-blur-md shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer min-h-[42px] touch-manipulation active:scale-95"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                form="create-trip-form"
                disabled={actionLoading}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 min-h-[42px] touch-manipulation"
              >
                {actionLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> กำลังสร้างทริป...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> สร้างทริปเลย
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ==================== CREATE SUCCESS MODAL TOAST ==================== */}
      {createdTripSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-blue-400/50 glow-blue p-6 text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-3xl bg-blue-600 text-white text-3xl flex items-center justify-center mx-auto shadow-lg shadow-blue-500/30 animate-bounce">
              🎉
            </div>

            <div>
              <span className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-800">
                สร้างทริปสำเร็จ
              </span>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100 mt-2">
                สร้างทริปสำเร็จเรียบร้อยแล้ว! ✈️
              </h3>
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-1 line-clamp-1">
                {createdTripSuccess.name}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#1a202c] border border-slate-200 dark:border-[#24324a] text-xs font-medium text-slate-600 dark:text-slate-300">
              กำลังนำคุณเข้าสู่หน้าแผนการเดินทาง...
              <div className="w-full bg-slate-200 dark:bg-[#111622] rounded-full h-1.5 overflow-hidden mt-2">
                <div className="h-full bg-blue-600 rounded-full animate-pulse w-full" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                router.push(`/trips/${createdTripSuccess.id}`);
              }}
              className="w-full py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 hover:scale-105 transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>เข้าสู่หน้าทริปทันที</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== EDIT TRIP MODAL ==================== */}
      {showEditModal && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center backdrop-blur-md bg-black/80 p-3 sm:p-4 overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl sm:rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-slate-200/90 dark:border-[#24324a] max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 glow-blue">
            <div className="p-4 sm:p-6 pb-4 flex justify-between items-center border-b border-slate-200/90 dark:border-[#24324a] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white text-lg shadow-md shadow-blue-500/25">
                  ✏️
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
                    แก้ไขรายละเอียดทริป
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    ปรับปรุงชื่อทริป, งบประมาณ และช่วงเวลาเดินทาง
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowEditModal(false)} 
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form id="edit-trip-form" onSubmit={handleUpdateTrip} className="p-4 sm:p-6 pt-5 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain min-h-0 flex-1 space-y-4 custom-scrollbar">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">ชื่อทริป *</label>
                <input
                  type="text"
                  required
                  className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-bold shadow-2xs transition-all touch-manipulation"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">งบประมาณ</label>
                  <input
                    type="number"
                    required
                    className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-black shadow-2xs transition-all touch-manipulation"
                    value={formData.budget}
                    onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">สกุลเงินหลัก</label>
                  <select
                    className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 font-bold shadow-2xs cursor-pointer transition-all touch-manipulation"
                    value={formData.currency}
                    onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                  >
                    <option value="JPY">🇯🇵 JPY (¥)</option>
                    <option value="THB">🇹🇭 THB (฿)</option>
                    <option value="CNY">🇨🇳 CNY (元)</option>
                    <option value="USD">🇺🇸 USD ($)</option>
                    <option value="EUR">🇪🇺 EUR (€)</option>
                    <option value="KRW">🇰🇷 KRW (₩)</option>
                    <option value="GBP">🇬🇧 GBP (£)</option>
                    <option value="SGD">🇸🇬 SGD (S$)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">วันเริ่มเดินทาง</label>
                  <input
                    type="date"
                    className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 shadow-2xs font-medium transition-all touch-manipulation"
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">วันเดินทางกลับ</label>
                  <input
                    type="date"
                    className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 shadow-2xs font-medium transition-all touch-manipulation"
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  />
                </div>
              </div>
            </form>

            {/* Sticky Action Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 py-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer touch-manipulation"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  form="edit-trip-form"
                  disabled={actionLoading}
                  className="flex-1 py-3 min-h-[44px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 active:scale-95 transition-all disabled:opacity-50 cursor-pointer touch-manipulation"
                >
                  {actionLoading ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ==================== JOIN TRIP MODAL ==================== */}
      {showJoinModal && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center backdrop-blur-md bg-black/80 p-3 sm:p-4 overscroll-contain overflow-x-hidden animate-in fade-in duration-200 select-none" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl sm:rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-slate-200/90 dark:border-[#24324a] max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 glow-blue">
            <div className="p-4 sm:p-6 pb-4 flex justify-between items-center border-b border-slate-200/90 dark:border-[#24324a] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white text-lg shadow-md shadow-blue-500/25">
                  🔑
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
                    เข้าร่วมทริปท่องเที่ยว 👥
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    ใส่รหัสเชิญ (Trip ID) ที่เพื่อนแชร์ให้คุณ
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowJoinModal(false)} 
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form id="join-trip-form" onSubmit={handleJoinTrip} className="p-4 sm:p-6 pt-4 sm:pt-5 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain min-h-0 flex-1 space-y-4 custom-scrollbar">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                  รหัสเชิญเข้าร่วมทริป (Trip ID) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="เช่น 123e4567-e89b-12d3-a456-426614174000"
                  className="w-full p-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] bg-slate-50/60 dark:bg-[#1a202c] text-slate-900 dark:text-white text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-mono shadow-2xs transition-all touch-manipulation"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                />
              </div>

              {joinError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-900">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{joinError}</span>
                </div>
              )}
            </form>

            <div className="p-4 sm:p-5 border-t border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="flex-1 py-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer touch-manipulation"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  form="join-trip-form"
                  disabled={joinLoading}
                  className="flex-1 py-3 min-h-[44px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 touch-manipulation"
                >
                  {joinLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> กำลังตรวจสอบ...
                    </>
                  ) : (
                    <>
                      <Users className="h-4 w-4" /> เข้าร่วมทริป
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ==================== DELETE TRIP MODAL ==================== */}
      {showDeleteModal && selectedTrip && mounted && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center backdrop-blur-md bg-black/80 p-4 overscroll-contain animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#161c27] shadow-2xl border border-rose-500/40 glow-rose p-6 text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-2xl mx-auto shadow-md">
              <Trash2 className="h-7 w-7" />
            </div>

            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100">
                ยืนยันการลบทริปนี้?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                คุณต้องการลบทริป <b className="text-rose-600 dark:text-rose-400 font-bold">&quot;{selectedTrip.name || selectedTrip.title}&quot;</b> ใช่หรือไม่? ข้อมูลแผนเที่ยวและรายจ่ายทั้งหมดจะถูกลบถาวร
              </p>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-3 min-h-[44px] rounded-2xl border border-slate-200 dark:border-[#24324a] text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a202c] transition-colors cursor-pointer touch-manipulation"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleDeleteTrip}
                disabled={actionLoading}
                className="flex-1 py-3 min-h-[44px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/25 active:scale-95 transition-all disabled:opacity-50 cursor-pointer touch-manipulation"
              >
                {actionLoading ? 'กำลังลบ...' : 'ลบทริปถาวร'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
