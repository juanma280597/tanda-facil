import {
  addDays,
  addMonthsAnchored,
  diffInCalendarDays,
  formatDateEsMX,
  formatISODate,
  generateQuincenalDates,
  parseISODate,
  type PlainDate,
} from './dates';

export type Frequency = 'semanal' | 'catorcenal' | 'quincenal' | 'mensual';

export const VALID_FREQUENCIES: readonly Frequency[] = [
  'semanal',
  'catorcenal',
  'quincenal',
  'mensual',
];

export const MIN_PARTICIPANTS = 2;
export const MAX_PARTICIPANTS = 100;
export const MAX_CONTRIBUTION = 1_000_000;

export interface TandaInput {
  readonly participantCount: number;
  readonly contributionAmount: number;
  readonly frequency: Frequency;
  readonly startDate: string; // YYYY-MM-DD
  readonly participantNames?: readonly string[];
}

export interface RoundScheduleItem {
  readonly turnNumber: number; // 1..N
  readonly participantName: string;
  readonly payoutDate: string; // YYYY-MM-DD
  readonly payoutDateFormatted: string;
  readonly poolCents: number;
  readonly poolAmount: number;
}

export interface TandaSchedule {
  readonly participantCount: number;
  readonly frequency: Frequency;
  readonly frequencyLabel: string;
  readonly startDate: string;
  readonly firstPayoutDate: string;
  readonly endDate: string;
  readonly contributionCents: number;
  readonly contributionAmount: number;
  readonly poolPerRoundCents: number;
  readonly poolPerRound: number;
  readonly netReceivedCents: number;
  readonly netReceived: number;
  readonly totalContributionPerPersonCents: number;
  readonly totalContributionPerPerson: number;
  readonly durationDays: number;
  readonly payoutSpanDays: number;
  readonly durationSummary: string;
  readonly rounds: readonly RoundScheduleItem[];
}

export type ValidationResult =
  | { readonly valid: true; readonly errors: readonly [] }
  | { readonly valid: false; readonly errors: readonly string[] };

export function frequencyToLabel(frequency: Frequency): string {
  switch (frequency) {
    case 'semanal':
      return 'Semanal (cada 7 días)';
    case 'catorcenal':
      return 'Catorcenal (cada 14 días)';
    case 'quincenal':
      return 'Quincenal (días 15 y último del mes)';
    case 'mensual':
      return 'Mensual';
  }
}

/**
 * Convierte un monto en pesos a centavos enteros exactos y verifica que no tenga
 * más de 2 decimales significativos.
 */
export function amountToCents(amount: number): number | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  if (amount <= 0 || amount > MAX_CONTRIBUTION) return null;

  const scaled = amount * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    return null;
  }
  if (rounded <= 0) return null;
  return rounded;
}

export function centsToAmount(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

const mxnFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const mxnWholeFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatMXNFromCents(cents: number): string {
  const amount = centsToAmount(cents);
  if (cents % 100 === 0) {
    return mxnWholeFormatter.format(amount);
  }
  return mxnFormatter.format(amount);
}

export function formatMXN(amount: number): string {
  const cents = Math.round(amount * 100);
  return formatMXNFromCents(cents);
}

export function validateTandaInput(input: TandaInput): ValidationResult {
  const errors: string[] = [];

  if (
    typeof input.participantCount !== 'number' ||
    !Number.isInteger(input.participantCount)
  ) {
    errors.push('El número de integrantes debe ser un número entero.');
  } else if (input.participantCount < MIN_PARTICIPANTS) {
    errors.push('Una tanda necesita al menos 2 integrantes.');
  } else if (input.participantCount > MAX_PARTICIPANTS) {
    errors.push(`El máximo permitido es de ${MAX_PARTICIPANTS} integrantes.`);
  }

  if (
    typeof input.contributionAmount !== 'number' ||
    !Number.isFinite(input.contributionAmount) ||
    input.contributionAmount <= 0
  ) {
    errors.push('La aportación por persona debe ser mayor a $0.');
  } else if (input.contributionAmount > MAX_CONTRIBUTION) {
    errors.push('La aportación por persona excede el límite permitido ($1,000,000).');
  } else if (amountToCents(input.contributionAmount) === null) {
    errors.push('La aportación puede tener como máximo 2 decimales (centavos).');
  }

  if (!VALID_FREQUENCIES.includes(input.frequency)) {
    errors.push('Selecciona una frecuencia válida (semanal, catorcenal, quincenal o mensual).');
  }

  if (!parseISODate(input.startDate)) {
    errors.push('Ingresa una fecha de inicio válida en formato AAAA-MM-DD.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true, errors: [] };
}

export function generatePayoutDates(
  start: PlainDate,
  count: number,
  frequency: Frequency,
): PlainDate[] {
  switch (frequency) {
    case 'semanal':
      return Array.from({ length: count }, (_, idx) => addDays(start, idx * 7));
    case 'catorcenal':
      return Array.from({ length: count }, (_, idx) => addDays(start, idx * 14));
    case 'quincenal':
      return generateQuincenalDates(start, count);
    case 'mensual':
      return Array.from({ length: count }, (_, idx) => addMonthsAnchored(start, idx));
  }
}

function buildDurationSummary(
  count: number,
  frequency: Frequency,
  durationDays: number,
): string {
  switch (frequency) {
    case 'semanal':
      return `${count} semanas (${count} cobros, ${durationDays} días entre inicio y último cobro)`;
    case 'catorcenal':
      return `${count} catorcenas (${count * 2} semanas · ${durationDays} días entre inicio y último cobro)`;
    case 'quincenal': {
      const approxMonths = (count / 2).toFixed(count % 2 === 0 ? 0 : 1);
      return `${count} quincenas (~${approxMonths} ${Number(approxMonths) === 1 ? 'mes' : 'meses'} · ${durationDays} días)`;
    }
    case 'mensual':
      return `${count} ${count === 1 ? 'mes' : 'meses'} (${count} cobros · ${durationDays} días entre inicio y último cobro)`;
  }
}

export function calculateTanda(input: TandaInput): TandaSchedule {
  const validation = validateTandaInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const parsedStart = parseISODate(input.startDate)!;
  const contributionCents = amountToCents(input.contributionAmount)!;
  const count = input.participantCount;

  const poolPerRoundCents = contributionCents * count;
  const netReceivedCents = contributionCents * (count - 1);
  const totalContributionPerPersonCents = poolPerRoundCents;

  const payoutPlainDates = generatePayoutDates(parsedStart, count, input.frequency);
  const firstPlain = payoutPlainDates[0]!;
  const lastPlain = payoutPlainDates[payoutPlainDates.length - 1]!;

  const firstPayoutDate = formatISODate(firstPlain);
  const endDate = formatISODate(lastPlain);
  const durationDays = diffInCalendarDays(parsedStart, lastPlain);
  const payoutSpanDays = diffInCalendarDays(firstPlain, lastPlain);

  const rounds: RoundScheduleItem[] = payoutPlainDates.map((plainDate, index) => {
    const iso = formatISODate(plainDate);
    const rawName = input.participantNames?.[index]?.trim();
    const participantName = rawName && rawName.length > 0 ? rawName : `Integrante ${index + 1}`;
    return {
      turnNumber: index + 1,
      participantName,
      payoutDate: iso,
      payoutDateFormatted: formatDateEsMX(iso, 'short'),
      poolCents: poolPerRoundCents,
      poolAmount: centsToAmount(poolPerRoundCents),
    };
  });

  return {
    participantCount: count,
    frequency: input.frequency,
    frequencyLabel: frequencyToLabel(input.frequency),
    startDate: input.startDate,
    firstPayoutDate,
    endDate,
    contributionCents,
    contributionAmount: centsToAmount(contributionCents),
    poolPerRoundCents,
    poolPerRound: centsToAmount(poolPerRoundCents),
    netReceivedCents,
    netReceived: centsToAmount(netReceivedCents),
    totalContributionPerPersonCents,
    totalContributionPerPerson: centsToAmount(totalContributionPerPersonCents),
    durationDays,
    payoutSpanDays,
    durationSummary: buildDurationSummary(count, input.frequency, durationDays),
    rounds,
  };
}
