import { convertCurrency } from '@/lib/currency';

export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export interface TripBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  trip: any;
  itinerary: any[];
  expenses: any[];
  sharedSettings: {
    expenseSplits?: Record<string, string[]>;
    paymentMethods?: Record<string, string>;
    settledTransfers?: Record<string, boolean>;
    categories?: any[];
    categoryBudgets?: Record<string, number>;
    memberBudgets?: Record<string, number>;
    accommodations?: any[];
    flights?: any[];
    starredPlaces?: any[];
    fxRate?: number;
  };
}

export function buildTripBackupJson(bundle: Omit<TripBackupBundle, 'schemaVersion' | 'exportedAt'>): string {
  const payload: TripBackupBundle = {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    ...bundle,
  };
  return JSON.stringify(payload, null, 2);
}

export function buildTripExpensesCsv(params: {
  expenses: any[];
  tripCurrency?: string;
  fxRate?: number;
  categoryNames?: Record<string, string>;
}): string {
  const { expenses = [], tripCurrency = 'JPY', fxRate = 0.21, categoryNames = {} } = params;
  const headers = [
    'ลำดับ',
    'วันที่',
    'รายการ',
    'หมวดหมู่',
    'จำนวนเงิน',
    'สกุลเงิน',
    'เรทแลกเปลี่ยน',
    'เทียบเท่าบาท (THB)',
    'ผู้จ่าย',
    'วิธีชำระเงิน',
    'หมายเหตุ',
  ];

  const escapeCsv = (raw: unknown) => {
    const clean = sanitizeSpreadsheetCell(raw).replace(/"/g, '""');
    return `"${clean}"`;
  };

  const rows = expenses.map((e, idx) => {
    const rawAmount = Number(e.amount || 0);
    const curr = String(e.currency || tripCurrency).toUpperCase();
    const rowRate = Number(e.exchange_rate || fxRate || 0.21);
    const thbAmt = Math.round(convertCurrency(rawAmount, curr, 'THB', rowRate));
    return [
      idx + 1,
      e.spent_at ? String(e.spent_at).slice(0, 10) : '',
      e.title || e.merchant || '',
      categoryNames[e.category] || e.category || 'ทั่วไป',
      rawAmount.toFixed(2),
      curr,
      curr === 'THB' ? '1.0000' : rowRate.toFixed(4),
      thbAmt,
      e.payer_name || 'สมาชิก',
      e.payment_method || 'cash',
      e.note || '',
    ].map(escapeCsv).join(',');
  });

  // Include UTF-8 BOM so Thai characters open cleanly in Excel & Numbers
  return '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
}

function triggerBrowserDownload(content: string, fileName: string, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadTripBackupJson(
  tripName: string,
  bundle: Omit<TripBackupBundle, 'schemaVersion' | 'exportedAt'>
): void {
  const safeName = (tripName || 'trip').replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 48);
  const dateStr = new Date().toISOString().slice(0, 10);
  const json = buildTripBackupJson(bundle);
  triggerBrowserDownload(json, `${safeName}_backup_${dateStr}.json`, 'application/json;charset=utf-8');
}

export function downloadTripExpensesCsv(
  tripName: string,
  params: {
    expenses: any[];
    tripCurrency?: string;
    fxRate?: number;
    categoryNames?: Record<string, string>;
  }
): void {
  const safeName = (tripName || 'trip').replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 48);
  const dateStr = new Date().toISOString().slice(0, 10);
  const csv = buildTripExpensesCsv(params);
  triggerBrowserDownload(csv, `${safeName}_expenses_${dateStr}.csv`, 'text/csv;charset=utf-8');
}
