const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

const ENG_MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseSafeDate(input?: string | Date | null): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const clean = String(input).trim();
  const isoDayMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDayMatch) {
    const y = Number(isoDayMatch[1]);
    const m = Number(isoDayMatch[2]) - 1;
    const d = Number(isoDayMatch[3]);
    return new Date(y, m, d, 0, 0, 0, 0);
  }
  const parsed = new Date(clean);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Unified Thai Buddhist Era date formatter across the entire app (e.g. "4 ธ.ค. 2569").
 */
export function formatThaiDate(
  input?: string | Date | null,
  options?: { includeYear?: boolean }
): string {
  const dt = parseSafeDate(input);
  if (!dt) return input ? String(input) : '-';
  const day = dt.getDate();
  const month = THAI_SHORT_MONTHS[dt.getMonth()] || '';
  if (options?.includeYear === false) {
    return `${day} ${month}`;
  }
  const rawYear = dt.getFullYear();
  const buddhistYear = rawYear < 2400 ? rawYear + 543 : rawYear;
  return `${day} ${month} ${buddhistYear}`;
}

/**
 * Formats a start–end date range cleanly in unified Thai format (e.g. "4 – 15 ธ.ค. 2569").
 */
export function formatThaiDateRange(
  startInput?: string | Date | null,
  endInput?: string | Date | null
): string {
  const start = parseSafeDate(startInput);
  if (!start) return 'รอกำหนดวันเดินทาง';
  const end = parseSafeDate(endInput);
  if (!end) return formatThaiDate(start);

  const startYear = start.getFullYear() < 2400 ? start.getFullYear() + 543 : start.getFullYear();
  const endYear = end.getFullYear() < 2400 ? end.getFullYear() + 543 : end.getFullYear();

  if (start.getTime() === end.getTime()) {
    return formatThaiDate(start);
  }

  if (startYear === endYear && start.getMonth() === end.getMonth()) {
    return `${start.getDate()} – ${end.getDate()} ${THAI_SHORT_MONTHS[start.getMonth()]} ${endYear}`;
  }

  if (startYear === endYear) {
    return `${start.getDate()} ${THAI_SHORT_MONTHS[start.getMonth()]} – ${end.getDate()} ${THAI_SHORT_MONTHS[end.getMonth()]} ${endYear}`;
  }

  return `${formatThaiDate(start)} – ${formatThaiDate(end)}`;
}

/**
 * Normalizes mixed English day labels like "04-Dec" or "Day 1 (04-Dec)" into unified Thai "4 ธ.ค."
 */
export function formatDayLabelThai(rawLabel?: string | null): string {
  if (!rawLabel) return '';
  return String(rawLabel).replace(/\b0?(\d{1,2})[-/\s]([A-Za-z]{3})\b/g, (full, dStr, mStr) => {
    const mIdx = ENG_MONTH_MAP[String(mStr).toLowerCase()];
    if (mIdx === undefined) return full;
    return `${Number(dStr)} ${THAI_SHORT_MONTHS[mIdx]}`;
  });
}
