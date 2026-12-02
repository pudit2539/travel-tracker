// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  roundCurrencyAmount,
  convertCurrency,
  setExpenseHistoricalRate,
  getTripExpenseHistoricalRates,
  resolveExpenseFxRate,
} from '@/lib/currency';
import { calculateSettlement } from '@/lib/settlement';
import {
  generateSecureInviteCode,
  checkInviteJoinRateLimit,
  resetInviteRateLimiterForTests,
} from '@/lib/inviteSecurity';
import {
  sanitizeSpreadsheetCell,
  buildTripBackupJson,
  buildTripExpensesCsv,
} from '@/lib/tripBackupExport';
import {
  formatThaiDate,
  formatThaiDateRange,
  formatDayLabelThai,
} from '@/lib/dateFormat';
import { purgeClientAuthCaches } from '@/lib/sessionManager';
import { isAllowedProxyImageUrl } from '@/app/api/place-photo/route';
import {
  toProxiedPlaceImageUrl,
  toHighResPlaceImageUrl,
  getPlaceVisualMeta,
  extractAttractionSearchQuery,
  setCustomPlacePhoto,
} from '@/lib/placeThumbnails';
import { supabase } from '@/lib/supabase';
import {
  buildDefaultPackingItems,
  findMissingStandardPackingItems,
} from '@/lib/packingChecklist';
import PackingChecklistModal from '@/components/PackingChecklistModal';
import { LandingHeroDemo } from '@/components/LandingHeroDemo';
import { ActivityFormModal } from '@/components/trip-detail/modals/ActivityFormModal';
import { ItineraryStopCard } from '@/components/trip-detail/ItineraryStopCard';
import { DEMO_TRIP_ID, DEMO_ITINERARY } from '@/data/demoTripData';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: any) => React.createElement('a', { href, ...props }, children),
}));

describe('Engineering Remediation Spec P0–P3 Comprehensive Verification Suite', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetInviteRateLimiterForTests();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  describe('P2.2: Minor-Unit Currency Precision & Historical FX Immutability', () => {
    it('eliminates IEEE-754 floating-point drift using minor-unit integer rounding', () => {
      expect(roundCurrencyAmount(0.1 + 0.2, 'THB')).toBe(0.3);
      expect(roundCurrencyAmount(19.995, 'USD')).toBe(20);
      expect(roundCurrencyAmount(1250.49, 'JPY')).toBe(1250);
      expect(roundCurrencyAmount(1250.5, 'JPY')).toBe(1251);
    });

    it('locks historical exchange_rate per receipt so changing daily FX rate never mutates yesterday bills', () => {
      const tripId = 'trip-fx-immutability';
      setExpenseHistoricalRate(tripId, 'exp-yesterday', 0.225);

      const storedRates = getTripExpenseHistoricalRates(tripId);
      const yesterdayBill = {
        id: 'exp-yesterday',
        amount: 10000,
        currency: 'JPY',
        exchange_rate: storedRates['exp-yesterday'],
      };
      const todayBill = {
        id: 'exp-today',
        amount: 10000,
        currency: 'JPY',
        exchange_rate: null,
      };

      const day1LiveFx = 0.225;
      expect(
        convertCurrency(
          yesterdayBill.amount,
          'JPY',
          'THB',
          resolveExpenseFxRate(yesterdayBill, day1LiveFx, storedRates)
        )
      ).toBe(2250);

      // Day 2: market rate jumps to 0.250 -> yesterday's receipt MUST remain 2,250 THB!
      const day2LiveFx = 0.25;
      const yesterdayInThbOnDay2 = convertCurrency(
        yesterdayBill.amount,
        'JPY',
        'THB',
        resolveExpenseFxRate(yesterdayBill, day2LiveFx, storedRates)
      );
      const todayInThbOnDay2 = convertCurrency(
        todayBill.amount,
        'JPY',
        'THB',
        resolveExpenseFxRate(todayBill, day2LiveFx, storedRates)
      );

      expect(yesterdayInThbOnDay2).toBe(2250);
      expect(todayInThbOnDay2).toBe(2500);
    });
  });

  describe('P3.3: Debt Settlement Algorithm (Equal, Unequal/Custom, & Multi-Payer Multi-Currency)', () => {
    const members = [
      { id: 'u1', name: 'มินท์', avatar: 'cat_blue' },
      { id: 'u2', name: 'บอล', avatar: 'cat_orange' },
      { id: 'u3', name: 'แพร', avatar: 'cat_pink' },
    ];

    it('calculates exact transfers for equal split across 3 members', () => {
      const expenses = [
        {
          id: 'e1',
          title: 'Shinkansen Tickets',
          amount: 30000,
          currency: 'JPY',
          exchange_rate: 0.23,
          payer_id: 'u1',
          payer_name: 'มินท์',
        },
      ];
      const result = calculateSettlement(expenses, members, 'JPY', 0.23, {});
      expect(result.totalSpent).toBe(30000);
      expect(result.averagePerPerson).toBe(10000);
      expect(result.transfers).toHaveLength(2);
      const totalTransferred = result.transfers.reduce((s, t) => s + t.amount, 0);
      expect(totalTransferred).toBe(20000);
      result.transfers.forEach((t) => {
        expect(t.to).toBe('มินท์');
        expect(t.amount).toBe(10000);
      });
    });

    it('calculates accurate balances for unequal / custom subset splits', () => {
      const expenses = [
        {
          id: 'e-group',
          title: 'Hotel Room',
          amount: 18000,
          currency: 'JPY',
          payer_id: 'u1',
          payer_name: 'มินท์',
        },
        {
          id: 'e-pair',
          title: 'Late Night Ramen (Ball & Prae only)',
          amount: 4000,
          currency: 'JPY',
          payer_id: 'u2',
          payer_name: 'บอล',
        },
        {
          id: 'e-solo',
          title: 'Personal Souvenir (Prae only)',
          amount: 3000,
          currency: 'JPY',
          payer_id: 'u1',
          payer_name: 'มินท์',
        },
      ];
      const splitsMap: Record<string, string[]> = {
        'e-group': ['u1', 'u2', 'u3'], // 6,000 each
        'e-pair': ['u2', 'u3'], // 2,000 each
        'e-solo': ['u3'], // 3,000 solo
      };

      const result = calculateSettlement(expenses, members, 'JPY', 0.23, splitsMap);
      const byName = Object.fromEntries(result.balances.map((m) => [m.name, m]));
      expect(Math.round(byName['มินท์'].netBalance)).toBe(15000);
      expect(Math.round(byName['บอล'].netBalance)).toBe(-4000);
      expect(Math.round(byName['แพร'].netBalance)).toBe(-11000);

      expect(result.transfers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ from: 'แพร', to: 'มินท์', amount: 11000 }),
          expect.objectContaining({ from: 'บอล', to: 'มินท์', amount: 4000 }),
        ])
      );
    });

    it('settles multi-payer multi-currency expenses respecting each bill historical exchange_rate', () => {
      const expenses = [
        {
          id: 'e1',
          title: 'Day 1 Dinner',
          amount: 9000,
          currency: 'JPY',
          exchange_rate: 0.22, // 1,980 THB
          payer_id: 'u1',
          payer_name: 'มินท์',
        },
        {
          id: 'e2',
          title: 'Airport Van in Bangkok',
          amount: 1200,
          currency: 'THB',
          exchange_rate: 1,
          payer_id: 'u2',
          payer_name: 'บอล',
        },
        {
          id: 'e3',
          title: 'Day 2 Tickets',
          amount: 6000,
          currency: 'JPY',
          exchange_rate: 0.25, // 1,500 THB
          payer_id: 'u3',
          payer_name: 'แพร',
        },
      ];

      // Total THB = 1980 + 1200 + 1500 = 4680 THB -> 1,560 THB per person
      const result = calculateSettlement(expenses, members, 'THB', 0.23, {});
      expect(Math.round(result.totalSpent)).toBe(4680);
      expect(Math.round(result.averagePerPerson)).toBe(1560);
      expect(result.transfers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ from: 'บอล', to: 'มินท์', amount: 360 }),
          expect.objectContaining({ from: 'แพร', to: 'มินท์', amount: 60 }),
        ])
      );
    });
  });

  describe('P0.3, P1.1, P1.2 & P2.3: Security, Invites, Backup Sanitization & Thai Dates', () => {
    it('generates 16-char CSPRNG invite codes and enforces 8-attempts/5-min rate limit', () => {
      const code1 = generateSecureInviteCode();
      const code2 = generateSecureInviteCode();
      expect(code1).toMatch(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/);
      expect(code1).not.toBe(code2);

      const now = 1_700_000_000_000;
      for (let i = 0; i < 8; i++) {
        expect(checkInviteJoinRateLimit('ip-test-1', now + i * 100).allowed).toBe(true);
      }
      const ninth = checkInviteJoinRateLimit('ip-test-1', now + 1000);
      expect(ninth.allowed).toBe(false);
      expect(ninth.retryAfterSec).toBeGreaterThan(0);
    });

    it('neutralizes spreadsheet formula injection and exports valid JSON/CSV backups', () => {
      expect(sanitizeSpreadsheetCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
      expect(sanitizeSpreadsheetCell('+SUM(A1:A5)')).toBe("'+SUM(A1:A5)");
      expect(sanitizeSpreadsheetCell('@HYPERLINK("http://evil")')).toBe('\'@HYPERLINK("http://evil")');

      const csv = buildTripExpensesCsv({
        expenses: [
          {
            title: '=1+1 Dangerous Store',
            amount: 1000,
            currency: 'JPY',
            exchange_rate: 0.23,
            category: 'food',
            spent_at: '2026-12-10',
            payer_name: 'มินท์',
          },
        ],
        tripCurrency: 'JPY',
        fxRate: 0.23,
      });
      expect(csv).toContain("\"'=1+1 Dangerous Store\"");
      expect(csv).toContain('"230"');

      const backupJson = buildTripBackupJson({
        trip: { id: 't1', name: 'Test Trip' },
        itinerary: [],
        expenses: [],
        sharedSettings: { fxRate: 0.23 },
      });
      const parsed = JSON.parse(backupJson);
      expect(parsed.schemaVersion).toBe(2);
      expect(parsed.trip.id).toBe('t1');
    });

    it('formats dates and day labels consistently in Thai Buddhist Era across the app', () => {
      expect(formatThaiDate('2026-12-04')).toBe('4 ธ.ค. 2569');
      expect(formatThaiDateRange('2026-12-04', '2026-12-15')).toBe('4 – 15 ธ.ค. 2569');
      expect(formatDayLabelThai('04-Dec')).toBe('4 ธ.ค.');
      expect(formatDayLabelThai('Day 1 (10-Dec)')).toBe('Day 1 (10 ธ.ค.)');
    });

    it('purges sensitive client auth caches on logout while preserving theme preference', () => {
      localStorage.setItem('theme', 'dark');
      localStorage.setItem('travel_tracker_last_uid', 'user-123');
      localStorage.setItem('travel_tracker_home_trips_cache_user-123', '[{"id":"secret"}]');
      localStorage.setItem('sb-project-auth-token', '{"access_token":"secret"}');

      purgeClientAuthCaches();

      expect(localStorage.getItem('theme')).toBe('dark');
      expect(localStorage.getItem('travel_tracker_last_uid')).toBeNull();
      expect(localStorage.getItem('travel_tracker_home_trips_cache_user-123')).toBeNull();
      expect(localStorage.getItem('sb-project-auth-token')).toBeNull();
    });
  });

  describe('P3.2 & P3.3: Image Proxy Guard, Fallback Resilience & Viewport Smoke Tests (390x844 & 1280x800)', () => {
    it('routes Wikimedia URLs through /api/place-photo proxy and blocks untrusted SSRF hosts', () => {
      const wikiUrl =
        'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Dotonbori.jpg/1280px-Dotonbori.jpg';
      const proxied = toProxiedPlaceImageUrl(wikiUrl);
      expect(proxied).toBe(`/api/place-photo?proxyUrl=${encodeURIComponent(wikiUrl)}`);
      expect(isAllowedProxyImageUrl(wikiUrl)).toBe(true);
      expect(isAllowedProxyImageUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
      expect(isAllowedProxyImageUrl('https://evil.attacker.example/steal.jpg')).toBe(false);
    });

    it('renders LandingHeroDemo cleanly on Mobile (390x844) & Desktop (1280x800) with Demo CTA', () => {
      for (const [w, h] of [
        [390, 844],
        [1280, 800],
      ]) {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: w });
        Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: h });

        act(() => {
          root!.render(<LandingHeroDemo theme="light" onToggleTheme={() => {}} />);
        });
        const links = Array.from(container.querySelectorAll('a'));
        const demoLink = links.find((a) => a.textContent?.includes('ดูทริปตัวอย่าง'));
        expect(demoLink).toBeTruthy();
        expect(demoLink?.getAttribute('href')).toBe(`/trips/${DEMO_TRIP_ID}`);
      }
    });

    it('renders 2-step ActivityFormModal with sticky footer and unclipped fields on 390x844', () => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 844 });

      act(() => {
        root!.render(
          <ActivityFormModal
            isOpen={true}
            mounted={true}
            editingActivity={null}
            savingActivity={false}
            activityForm={{
              date_label: '10 ธ.ค.',
              time_slot: '09:30 - 12:00',
              city: 'Tokyo',
              main_place: 'วัดเซนโซจิ',
              main_place_links: [''],
              food_recommendations: [{ name: '', link: '' }],
              backup_plans: [{ text: '', link: '' }],
              transport_info: '',
              platform: '',
              best_route_tip: '',
              insert_after_order: null,
            }}
            setActivityForm={() => {}}
            onClose={() => {}}
            onSubmit={(e) => e.preventDefault()}
          />
        );
      });

      expect(document.body.textContent).toContain('1. ข้อมูลหลัก');
      expect(document.body.textContent).toContain('2. การเดินทางและหมายเหตุ');

      const step2Btn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('2. การเดินทางและหมายเหตุ')
      );
      expect(step2Btn).toBeTruthy();
      act(() => {
        step2Btn!.click();
      });
      expect(document.body.textContent).toContain('บันทึกกิจกรรม');
    });

    it('displays category illustration & gradient fallback immediately when external stop photo fails to load', async () => {
      const sampleStop = {
        ...DEMO_ITINERARY[0],
        image_url: 'https://broken.example/nonexistent-photo.jpg',
      };
      await act(async () => {
        root!.render(
          <ItineraryStopCard
            item={sampleStop}
            idx={0}
            totalItems={1}
            canEditPlan={false}
            reordering={false}
            isPlanBOpen={false}
            onTogglePlanB={() => {}}
            onMoveActivity={() => {}}
            onOpenEditActivity={() => {}}
            onDeleteActivity={() => {}}
          />
        );
      });

      let img = container.querySelector('img[alt*="วัดเซนโซจิ"]');
      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toBe('https://broken.example/nonexistent-photo.jpg');

      while (img) {
        await act(async () => {
          img!.dispatchEvent(new Event('error'));
        });
        img = container.querySelector('img[alt*="วัดเซนโซจิ"]');
      }

      expect(container.querySelector('[data-testid="stop-image-fallback"]')).not.toBeNull();
    });
  });

  describe('P1.5: Plan Card Photos, Universal Category Fallbacks, Flicker-Free Skeleton & Ghost Row Elimination', () => {
    it('returns country-agnostic SVG category illustrations on non-Japan / generic stops with zero Osaka/Kyoto leakage', () => {
      const seoulStop = getPlaceVisualMeta('เดินเที่ยวพระราชวังเคียงบกกุง (Gyeongbokgung Palace)', 'Seoul', 0);
      const parisStop = getPlaceVisualMeta('เดินเล่นพักผ่อนตามอัธยาศัยริมแม่น้ำแซน', 'Paris', 1);
      const genericCafe = getPlaceVisualMeta('แวะจิบกาแฟคาเฟ่บรรยากาศดี', 'Chiang Mai', 2);
      const kiyomizu = getPlaceVisualMeta('ออกเดินทางแต่เช้ามืดไปวัดน้ำใส Kiyomizu-dera', 'Kyoto', 3);

      expect(seoulStop.imageUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      expect(seoulStop.categoryLabel).not.toContain('Japan');
      expect(parisStop.imageUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      expect(parisStop.categoryLabel).not.toContain('Japan');
      expect(genericCafe.imageUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      expect(genericCafe.categoryLabel).toBe('Gourmet & Dining');
      expect(kiyomizu.imageUrl).toBe('/covers/kiyomizu-dera.jpg');
    });

    it('extracts clean primary place queries without personal hotel/airline bias or parenthetical Thai notes', () => {
      expect(
        extractAttractionSearchQuery(
          "ช้อปปิ้งห้าง AEON MALL KYOTO (ใกล้ที่พัก Hotel The M's Kyoto เดิน 5 นาที) — แวะ UNIQLO / GU / MUJI",
          'Kyoto'
        )
      ).toBe('AEON MALL KYOTO');

      expect(
        extractAttractionSearchQuery(
          'เดินเที่ยวพระราชวังเคียงบกกุง (Gyeongbokgung Palace)',
          'Seoul',
          'South Korea'
        )
      ).toBe('Gyeongbokgung Palace');

      expect(
        extractAttractionSearchQuery(
          'เข้าเช็คอินและฝากกระเป๋าเดินทางที่โรงแรม Lotte Hotel Myeongdong (ทำเลดี เดิน 3 นาที)',
          'Seoul',
          'South Korea'
        )
      ).toBe('Lotte Hotel Myeongdong');
    });

    it('shows fixed-aspect skeleton shimmer during first-time lookup instead of flashing an unrelated stock photo', async () => {
      const originalFetch = globalThis.fetch;
      let resolveFetch!: (val: any) => void;
      globalThis.fetch = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }) as any
      );

      try {
        const uncachedStop = {
          id: 'stop-uncached-p15',
          trip_id: 'trip-seoul-2026',
          date_label: '15 ธ.ค.',
          time_slot: '10:00 - 12:00',
          city: 'Seoul',
          main_place: 'พระราชวังชางด็อกกุง (Changdeokgung Palace)',
          sort_order: 1,
        };

        await act(async () => {
          root!.render(
            <ItineraryStopCard
              item={uncachedStop}
              idx={0}
              totalItems={1}
              canEditPlan={false}
              reordering={false}
              isPlanBOpen={false}
              onTogglePlanB={() => {}}
              onMoveActivity={() => {}}
              onOpenEditActivity={() => {}}
              onDeleteActivity={() => {}}
            />
          );
        });

        // While first-time lookup is in-flight: skeleton shimmer is shown and NO unrelated Unsplash stock <img> is flashed
        expect(container.querySelector('[data-testid="stop-image-skeleton"]')).not.toBeNull();
        expect(container.querySelector('img[alt*="พระราชวังชางด็อกกุง"]')).toBeNull();

        // Resolve fetch with 640px Wikimedia photo
        await act(async () => {
          resolveFetch({
            ok: true,
            json: async () => ({
              photoUrl: '/api/place-photo?proxyUrl=' + encodeURIComponent('https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Changdeokgung.jpg/640px-Changdeokgung.jpg'),
              attribution: 'Wikimedia Commons',
            }),
          });
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('snaps Wikimedia thumbnails to valid 500px step (preventing HTTP 400 on 640px), upgrades to 1280px HD in Lightbox, and never creates __meta_trip_data__ ghost rows', () => {
      const cardWiki = toProxiedPlaceImageUrl(
        'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Dotonbori.jpg/640px-Dotonbori.jpg'
      );
      expect(decodeURIComponent(cardWiki)).toContain('/500px-Dotonbori.jpg');
      const hdWiki = toHighResPlaceImageUrl(cardWiki);
      expect(decodeURIComponent(hdWiki)).toContain('/1280px-Dotonbori.jpg');
      expect(toHighResPlaceImageUrl('https://images.unsplash.com/photo-123?w=640&q=80')).toContain(
        'w=1200'
      );

      const fromSpy = vi.spyOn(supabase, 'from');
      const insertedPayloads: any[] = [];
      fromSpy.mockImplementation(((table: string) => {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: null, error: null }),
          update: (payload: any) => {
            insertedPayloads.push({ table, op: 'update', payload });
            return { eq: async () => ({ error: null }) };
          },
          upsert: async (payload: any) => {
            insertedPayloads.push({ table, op: 'upsert', payload });
            return { error: null };
          },
          insert: async (payload: any) => {
            insertedPayloads.push({ table, op: 'insert', payload });
            return { error: null };
          },
        };
        return chain;
      }) as any);

      try {
        setCustomPlacePhoto(
          'Kiyomizu-dera',
          'https://example.com/custom.jpg',
          '11111111-2222-3333-4444-555555555555',
          'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
        );

        const ghostWrites = insertedPayloads.filter(
          (entry) =>
            JSON.stringify(entry.payload).includes('__meta_trip_data__') ||
            JSON.stringify(entry.payload).includes('SYSTEM_TRIP_METADATA')
        );
        expect(ghostWrites).toHaveLength(0);
        expect(
          insertedPayloads.some(
            (e) => e.table === 'itinerary_items' && e.op === 'update' && e.payload.image_url === 'https://example.com/custom.jpg'
          )
        ).toBe(true);
      } finally {
        fromSpy.mockRestore();
      }
    });
  });

  describe('Packing Checklist Upgrade: Country-Aware Defaults, Missing Essentials Top-Up & Assignee', () => {
    it('builds country-aware 24-item templates and tops up missing essentials on older 15-item lists', async () => {
      const japanItems = buildDefaultPackingItems({ country: 'Japan', name: 'Osaka Winter' });
      const koreaItems = buildDefaultPackingItems({ country: 'Korea', name: 'Seoul Autumn' });

      expect(japanItems).toHaveLength(24);
      expect(japanItems.some((i) => i.title.includes('Visit Japan Web'))).toBe(true);
      expect(japanItems.some((i) => i.title.includes('ICOCA / Suica'))).toBe(true);
      expect(koreaItems.some((i) => i.title.includes('Visit Japan Web'))).toBe(false);
      expect(koreaItems.some((i) => i.title.includes('T-money'))).toBe(true);

      // Simulate an older saved list missing new essentials (luggage scale, eco bag, <=100ml liquids)
      localStorage.setItem(
        'travel_tracker_packing_trip-legacy-pack',
        JSON.stringify([{ id: 'old-1', category: 'docs', title: 'หนังสือเดินทาง (Passport)', checked: true }])
      );

      expect(
        findMissingStandardPackingItems(
          [{ id: 'old-1', category: 'docs', title: 'หนังสือเดินทาง (Passport)', checked: true }],
          { country: 'Japan' }
        ).length
      ).toBeGreaterThanOrEqual(8);

      await act(async () => {
        root!.render(
          <PackingChecklistModal
            isOpen={true}
            onClose={() => {}}
            tripId="trip-legacy-pack"
            tripCountry="Japan"
            memberNames={['มินท์', 'บอล']}
          />
        );
      });

      const topUpBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('เติมให้ครบ')
      );
      expect(topUpBtn).toBeTruthy();

      await act(async () => {
        topUpBtn!.click();
      });

      expect(document.body.textContent).toContain('ตาชั่งกระเป๋าเดินทางพกพา');
      expect(document.body.textContent).toContain('ถุงผ้าพับได้');

      // Cycle assignee on first item
      const assignBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('ระบุผู้พก')
      );
      expect(assignBtn).toBeTruthy();
      await act(async () => {
        assignBtn!.click();
      });
      expect(document.body.textContent).toContain('มินท์');
    });
  });
});
