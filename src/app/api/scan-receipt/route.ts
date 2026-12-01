// src/app/api/scan-receipt/route.ts
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

const SCAN_RATE_WINDOW_MS = 60_000;
const MAX_SCAN_REQ_PER_MIN = 15;
const MAX_TRACKED_SCAN_IPS = 300;
const scanIpBuckets = new Map<string, number[]>();

const OCR_DEDUP_TTL_MS = 60_000;
const MAX_OCR_DEDUP_ITEMS = 100;
const ocrDedupCache = new Map<string, { expiresAt: number; data: any }>();

function pruneOcrDedupCache(nowMs: number = Date.now()): void {
  for (const [k, v] of ocrDedupCache.entries()) {
    if (v.expiresAt <= nowMs) ocrDedupCache.delete(k);
  }
  while (ocrDedupCache.size >= MAX_OCR_DEDUP_ITEMS) {
    const oldest = ocrDedupCache.keys().next().value;
    if (oldest === undefined) break;
    ocrDedupCache.delete(oldest);
  }
}

export function resetScanReceiptRateLimiterForTests(): void {
  scanIpBuckets.clear();
  ocrDedupCache.clear();
}

export function checkScanReceiptRateLimit(
  ip: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const key = (ip || 'unknown').trim().slice(0, 80);
  if (!scanIpBuckets.has(key) && scanIpBuckets.size >= MAX_TRACKED_SCAN_IPS) {
    const oldest = scanIpBuckets.keys().next().value;
    if (oldest !== undefined) scanIpBuckets.delete(oldest);
  }
  const cutoff = nowMs - SCAN_RATE_WINDOW_MS;
  const active = (scanIpBuckets.get(key) || []).filter((t) => t > cutoff);
  if (active.length >= MAX_SCAN_REQ_PER_MIN) {
    const retryMs = Math.max(1000, active[0] + SCAN_RATE_WINDOW_MS - nowMs);
    scanIpBuckets.set(key, active);
    return { allowed: false, retryAfterSec: Math.ceil(retryMs / 1000) };
  }
  active.push(nowMs);
  scanIpBuckets.set(key, active);
  return { allowed: true, retryAfterSec: 0 };
}

export function isAllowedScanReceiptOrigin(req: Request): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite === 'cross-site') return false;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const origin = req.headers.get('origin');
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function buildReceiptDedupKey(imageBase64: string, currency: string): string {
  const len = imageBase64.length;
  const head = imageBase64.slice(0, 48);
  const mid = imageBase64.slice(Math.floor(len / 2), Math.floor(len / 2) + 48);
  const tail = imageBase64.slice(Math.max(0, len - 48));
  return `${currency}:${len}:${head}:${mid}:${tail}`;
}

function buildOcrPrompt(contextCurrency: string = 'THB'): string {
  return `You are a high-precision receipt scanner and OCR engine.
Analyze this receipt image and extract ONLY information that is physically printed on the receipt.

CRITICAL INSTRUCTIONS:
1. TRUTHFULNESS & ACCURACY: Extract ONLY what is visible on the receipt. NEVER guess, hallucinate, assume, or extrapolate.
2. NO FOOD BIAS: Do NOT assume this is a food/restaurant bill unless clearly indicated! If this is an electronics store (e.g. Bic Camera, Yodobashi Camera, Apple, Power Buy, Suning), pharmacy, clothing store, hotel, train/metro pass, or amusement park, accurately record the ACTUAL store name, ACTUAL category, and ACTUAL line items.
3. CATEGORY CLASSIFICATION:
   - "shopping": electronics, gadgets, appliances, cosmetics, clothing, souvenirs, general merchandise
   - "food": restaurants, cafes, food stalls, beverages, dining
   - "transport": trains, subways, Shinkansen, taxis, buses, flights, fuel, parking, tolls
   - "hotel": hotels, hostels, accommodation
   - "ticket": theme parks, museums, concerts, attractions
   - "other": medical, utilities, services, miscellaneous
4. LINE ITEMS (items):
   - Extract distinct items/products/services clearly listed on the receipt with prices.
   - "name": Exact product/model/dish name as printed on the receipt (Japanese, Thai, Chinese, or English).
   - "amount": Line price as a positive number.
   - "qty": Quantity purchased as a number (default 1).
   - If the receipt does NOT have clearly distinguishable line items, or the itemized rows are illegible/blurred, return "items": []. DO NOT make up items!
5. TOTAL AMOUNT & CURRENCY:
   - "amount": The grand total paid as a number.
   - "currency": The 3-letter currency code (e.g., "THB", "JPY", "CNY", "USD", "EUR"). Look for symbols like ฿, ¥, 元, $, €.
   - The user is traveling on a trip with primary currency: "${contextCurrency}". If the currency symbol or text is missing or ambiguous, default to "${contextCurrency}".
6. UNREADABLE / NOT A RECEIPT:
   - If the image is not a receipt or completely illegible, set "unreadable": true.

Return ONLY a JSON object matching this schema without any markdown formatting or extra text:
{
  "unreadable": false,
  "merchant": "Exact store or merchant name as printed",
  "amount": 0.00,
  "currency": "${contextCurrency}",
  "category": "shopping",
  "date": "YYYY-MM-DD",
  "items": [
    { "name": "Item name as printed", "amount": 0.00, "qty": 1 }
  ]
}`;
}

export async function POST(req: Request) {
  try {
    if (!isAllowedScanReceiptOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Cross-origin request denied' },
        { status: 403 }
      );
    }

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'local';
    const rateCheck = checkScanReceiptRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `สแกนใบเสร็จถี่เกินไป กรุณารอ ${rateCheck.retryAfterSec} วินาทีแล้วลองใหม่`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSec) },
        }
      );
    }

    // Auth Check: Protect AI vision quotas from unauthorized bots
    const authHeader = req.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '');
    if (token) {
      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (error || !user) {
        return NextResponse.json({ success: false, error: 'Unauthorized: Invalid session token' }, { status: 401 });
      }
    } else if (process.env.NODE_ENV === 'production') {
      return NextResponse.json({ success: false, error: 'Unauthorized: Authentication required' }, { status: 401 });
    }

    const { imageBase64, mimeType, tripCurrency } = await req.json();
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return NextResponse.json({ success: false, error: 'กรุณาแนบรูปภาพใบเสร็จ' }, { status: 400 });
    }
    if (imageBase64.length > 8_000_000) {
      return NextResponse.json(
        { success: false, error: 'ไฟล์ภาพใหญ่เกินไป (กรุณาย่อรูปให้ไม่เกิน ~6MB แล้วลองใหม่)' },
        { status: 413 }
      );
    }

    const contextCurrency = String(tripCurrency || 'THB').toUpperCase().trim().substring(0, 3) || 'THB';
    const dedupKey = buildReceiptDedupKey(imageBase64, contextCurrency);
    const cachedDedup = ocrDedupCache.get(dedupKey);
    if (cachedDedup && cachedDedup.expiresAt > Date.now()) {
      return NextResponse.json({
        success: true,
        deduplicated: true,
        data: cachedDedup.data,
      });
    }
    const ocrPrompt = buildOcrPrompt(contextCurrency);

    // Server-side API Keys ONLY (never read keys from localStorage / untrusted client headers)
    const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
    const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim() || '';

    if (!geminiKey && !anthropicKey) {
      return NextResponse.json({
        success: false,
        noKey: true,
        error: 'ระบบสแกนใบเสร็จอัตโนมัติกำลังปิดปรับปรุงชั่วคราว กรุณากรอกยอดเงินจากรูปใบเสร็จด้วยตนเอง',
      }, { status: 200 });
    }

    let parsedData: any = null;

    // 1. Try Google Gemini Flash Vision if configured
    if (geminiKey) {
      const modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash'];
      for (const model of modelsToTry) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      inlineData: {
                        mimeType: mimeType || 'image/jpeg',
                        data: imageBase64,
                      },
                    },
                    {
                      text: ocrPrompt,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              },
            }),
            signal: AbortSignal.timeout(20000),
          });

          if (res.ok) {
            const gJson = await res.json();
            const candidateText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const gMatch = candidateText.match(/\{[\s\S]*\}/);
            if (gMatch) {
              parsedData = JSON.parse(gMatch[0]);
              break;
            }
          } else {
            const errBody = await res.text();
            console.warn(`Gemini model ${model} error:`, errBody);
          }
        } catch (geminiErr) {
          console.warn(`Gemini OCR failed on ${model}:`, geminiErr);
        }
      }
    }

    // 2. Try Anthropic Claude Vision if Gemini wasn't available or didn't parse
    if (!parsedData && anthropicKey) {
      const claudeModels = ['claude-sonnet-4-6', 'claude-sonnet-4-5-20250929', 'claude-haiku-4-5-20251001', 'claude-3-5-sonnet-20241022'];
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const anthropic = new Anthropic({ apiKey: anthropicKey, timeout: 20000 });

      for (const cModel of claudeModels) {
        try {
          const response = await anthropic.messages.create({
            model: cModel,
            max_tokens: 1500,
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image',
                    source: {
                      type: 'base64',
                      media_type: mimeType || 'image/jpeg',
                      data: imageBase64,
                    },
                  },
                  {
                    type: 'text',
                    text: ocrPrompt,
                  },
                ],
              },
            ],
          });

          const textBlock = response.content.find((c) => c.type === 'text');
          const textContent = textBlock?.type === 'text' ? textBlock.text : '{}';
          const jsonMatch = textContent.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            parsedData = JSON.parse(jsonMatch[0]);
            break;
          }
        } catch (anthropicErr: any) {
          console.warn(`Anthropic OCR failed with ${cModel}:`, anthropicErr?.message || anthropicErr);
        }
      }
    }

    // 3. Handle unreadable or failed results
    if (!parsedData || parsedData.unreadable) {
      return NextResponse.json({
        success: false,
        error: 'ไม่สามารถอ่านข้อความจากใบเสร็จนี้ได้ หรือภาพไม่ชัดเจน กรุณากรอกรายการด้วยตนเอง',
      }, { status: 200 });
    }

    // 4. Sanitize and validate extracted data (STRICT: no hallucination)
    const rawItems = Array.isArray(parsedData.items) ? parsedData.items : [];
    const sanitizedItems = rawItems
      .filter((it: any) => it && typeof it === 'object' && it.name)
      .map((it: any) => ({
        name: String(it.name || '').trim(),
        amount: Math.abs(Number(it.amount) || 0),
        qty: Math.max(1, Math.floor(Number(it.qty) || 1)),
      }))
      .filter((it: any) => it.amount > 0);

    let totalAmount = Math.abs(Number(parsedData.amount) || 0);
    if (totalAmount === 0 && sanitizedItems.length > 0) {
      totalAmount = sanitizedItems.reduce((sum: number, it: any) => sum + (it.amount * it.qty), 0);
    }

    const validCategories = ['shopping', 'food', 'transport', 'hotel', 'ticket', 'other'];
    const category = validCategories.includes(parsedData.category) ? parsedData.category : 'shopping';

    const resultData = {
      merchant: String(parsedData.merchant || '').trim() || 'ร้านค้าตามใบเสร็จ',
      amount: totalAmount,
      currency: String(parsedData.currency || contextCurrency).toUpperCase().trim().substring(0, 3) || contextCurrency,
      category,
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsedData.date)
        ? parsedData.date
        : new Date().toISOString().split('T')[0],
      items: sanitizedItems,
    };

    pruneOcrDedupCache();
    ocrDedupCache.set(dedupKey, {
      expiresAt: Date.now() + OCR_DEDUP_TTL_MS,
      data: resultData,
    });

    return NextResponse.json({
      success: true,
      data: resultData,
    });

  } catch (error: any) {
    console.error('OCR Route Error:', error);
    return NextResponse.json({
      success: false,
      error: 'เกิดข้อผิดพลาดในการสแกนใบเสร็จ กรุณาลองใหม่อีกครั้ง หรือกรอกข้อมูลด้วยตนเอง',
    }, { status: 500 });
  }
}
