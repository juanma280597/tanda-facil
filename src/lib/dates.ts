export interface PlainDate {
  readonly year: number;
  readonly month: number; // 1..12
  readonly day: number; // 1..31
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12 || !Number.isInteger(month) || !Number.isInteger(year)) {
    throw new RangeError(`Mes o año inválido: ${year}-${month}`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseISODate(iso: string): PlainDate | null {
  if (typeof iso !== 'string') return null;
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1970 || year > 2100) return null;
  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;

  return { year, month, day };
}

export function formatISODate(date: PlainDate): string {
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month).padStart(2, '0');
  const d = String(date.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISODate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  return formatISODate({ year, month, day });
}

export function addDays(date: PlainDate, days: number): PlainDate {
  const utcMs = Date.UTC(date.year, date.month - 1, date.day + days);
  const next = new Date(utcMs);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

/**
 * Suma meses preservando el día ancla original y ajustando al último día del mes
 * cuando el mes destino tiene menos días (ej. 31 ene -> 28/29 feb -> 31 mar -> 30 abr).
 */
export function addMonthsAnchored(anchor: PlainDate, monthsToAdd: number): PlainDate {
  const totalMonths = anchor.year * 12 + (anchor.month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  return {
    year: targetYear,
    month: targetMonth,
    day: Math.min(anchor.day, maxDay),
  };
}

/**
 * Genera fechas quincenales estrictamente en los días 15 y último día de cada mes,
 * comenzando en la primera fecha quincenal igual o posterior a `start`.
 */
export function generateQuincenalDates(start: PlainDate, count: number): PlainDate[] {
  if (count <= 0) return [];

  const results: PlainDate[] = [];
  let currentYear = start.year;
  let currentMonth = start.month;
  let isFifteenthSlot = start.day <= 15;

  for (let i = 0; i < count; i++) {
    if (isFifteenthSlot) {
      results.push({ year: currentYear, month: currentMonth, day: 15 });
      isFifteenthSlot = false;
    } else {
      const lastDay = daysInMonth(currentYear, currentMonth);
      results.push({ year: currentYear, month: currentMonth, day: lastDay });
      isFifteenthSlot = true;
      currentMonth += 1;
      if (currentMonth > 12) {
        currentMonth = 1;
        currentYear += 1;
      }
    }
  }

  return results;
}

export function diffInCalendarDays(start: PlainDate, end: PlainDate): number {
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endUtc - startUtc) / 86_400_000);
}

const shortFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const longFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const compactFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
});

export function formatDateEsMX(
  iso: string,
  style: 'short' | 'long' | 'compact' = 'short',
): string {
  const parsed = parseISODate(iso);
  if (!parsed) return iso;
  const utcDate = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  if (style === 'long') return longFormatter.format(utcDate);
  if (style === 'compact') return compactFormatter.format(utcDate);
  return shortFormatter.format(utcDate);
}
