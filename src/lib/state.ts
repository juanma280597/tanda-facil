import {
  calculateTanda,
  formatMXNFromCents,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  VALID_FREQUENCIES,
  validateTandaInput,
  type Frequency,
  type TandaSchedule,
} from './calculator';
import { formatDateEsMX, todayISODate } from './dates';
import { normalizeParticipants } from './raffle';

export type OrderMode = 'manual' | 'sorteo';

export interface TandaState {
  readonly title: string;
  readonly participantCount: number;
  readonly contributionAmount: number;
  readonly frequency: Frequency;
  readonly startDate: string;
  readonly participants: readonly string[];
  readonly orderMode: OrderMode;
  readonly raffleTimestamp: string | null;
  /** payments[roundIndex][turnIndex] = si el integrante del turno `turnIndex` ya pagó en la ronda `roundIndex` */
  readonly payments: readonly (readonly boolean[])[];
}

interface CompactHashPayload {
  v: 1;
  t: string;
  n: number;
  a: number;
  f: Frequency;
  s: string;
  p: string[];
  m: OrderMode;
  r: string | null;
  b: string; // bitmask Base64URL de matriz N x N
}

export const STORAGE_KEY = 'tandafacil_state_v1';

export function createEmptyPayments(count: number): boolean[][] {
  return Array.from({ length: count }, () => Array.from({ length: count }, () => false));
}

export function resizePaymentsMatrix(
  existing: readonly (readonly boolean[])[],
  newCount: number,
): boolean[][] {
  return Array.from({ length: newCount }, (_, r) =>
    Array.from({ length: newCount }, (__, p) => Boolean(existing[r]?.[p])),
  );
}

/**
 * Cuando cambia el orden de los turnos (por sorteo o ajuste manual) mediante una permutación
 * donde `newTurnOrder[newIdx]` proviene de `oldIdx`, reordena las columnas de pagos para que
 * cada persona conserve sus pagos registrados.
 */
export function permutePaymentsByTurnOrder(
  existing: readonly (readonly boolean[])[],
  oldIndicesInNewOrder: readonly number[],
): boolean[][] {
  const count = oldIndicesInNewOrder.length;
  return Array.from({ length: count }, (_, roundIdx) =>
    oldIndicesInNewOrder.map((oldTurnIdx) => Boolean(existing[roundIdx]?.[oldTurnIdx])),
  );
}

export function createDefaultState(startDate: string = todayISODate()): TandaState {
  const participantCount = 10;
  return {
    title: 'Tanda entre amigos',
    participantCount,
    contributionAmount: 500,
    frequency: 'quincenal',
    startDate,
    participants: normalizeParticipants([], participantCount),
    orderMode: 'manual',
    raffleTimestamp: null,
    payments: createEmptyPayments(participantCount),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]*$/.test(b64url)) return null;
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function packPaymentsBitmask(payments: readonly (readonly boolean[])[], count: number): string {
  const totalBits = count * count;
  const byteLength = Math.ceil(totalBits / 8);
  const bytes = new Uint8Array(byteLength);
  let hasAnyTrue = false;

  for (let r = 0; r < count; r++) {
    for (let p = 0; p < count; p++) {
      if (payments[r]?.[p]) {
        hasAnyTrue = true;
        const bitIndex = r * count + p;
        const byteIndex = bitIndex >> 3;
        const bitOffset = bitIndex & 7;
        bytes[byteIndex] = (bytes[byteIndex] ?? 0) | (1 << bitOffset);
      }
    }
  }

  if (!hasAnyTrue) return '';
  return bytesToBase64Url(bytes);
}

export function unpackPaymentsBitmask(encoded: string, count: number): boolean[][] {
  if (!encoded) return createEmptyPayments(count);
  const bytes = base64UrlToBytes(encoded);
  if (!bytes) return createEmptyPayments(count);

  const matrix = createEmptyPayments(count);
  for (let r = 0; r < count; r++) {
    for (let p = 0; p < count; p++) {
      const bitIndex = r * count + p;
      const byteIndex = bitIndex >> 3;
      const bitOffset = bitIndex & 7;
      if (byteIndex < bytes.length && ((bytes[byteIndex]! >> bitOffset) & 1) === 1) {
        matrix[r]![p] = true;
      }
    }
  }
  return matrix;
}

export function encodeStateToHash(state: TandaState): string {
  const count = state.participantCount;
  const normalizedNames = normalizeParticipants(state.participants, count).map((name, idx) =>
    name === `Integrante ${idx + 1}` ? '' : name,
  );
  // Recorta elementos vacíos al final para mantener el hash más corto
  while (normalizedNames.length > 0 && normalizedNames[normalizedNames.length - 1] === '') {
    normalizedNames.pop();
  }

  const payload: CompactHashPayload = {
    v: 1,
    t: state.title.trim().slice(0, 80),
    n: count,
    a: state.contributionAmount,
    f: state.frequency,
    s: state.startDate,
    p: normalizedNames,
    m: state.orderMode,
    r: state.raffleTimestamp,
    b: packPaymentsBitmask(state.payments, count),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return `#t=${bytesToBase64Url(jsonBytes)}`;
}

export function decodeStateFromHash(hashOrUrl: string): TandaState | null {
  if (!hashOrUrl) return null;
  const hashIndex = hashOrUrl.indexOf('#');
  const rawHash = hashIndex >= 0 ? hashOrUrl.slice(hashIndex + 1) : hashOrUrl;
  const params = new URLSearchParams(rawHash);
  const token = params.get('t');
  if (!token) return null;

  const bytes = base64UrlToBytes(token);
  if (!bytes) return null;

  try {
    const jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed = JSON.parse(jsonText) as Partial<CompactHashPayload>;
    if (parsed.v !== 1) return null;
    if (
      typeof parsed.n !== 'number' ||
      !Number.isInteger(parsed.n) ||
      parsed.n < MIN_PARTICIPANTS ||
      parsed.n > MAX_PARTICIPANTS
    ) {
      return null;
    }
    if (typeof parsed.a !== 'number' || typeof parsed.s !== 'string' || typeof parsed.f !== 'string') {
      return null;
    }
    if (!VALID_FREQUENCIES.includes(parsed.f as Frequency)) {
      return null;
    }

    const frequency = parsed.f as Frequency;
    const validation = validateTandaInput({
      participantCount: parsed.n,
      contributionAmount: parsed.a,
      frequency,
      startDate: parsed.s,
    });
    if (!validation.valid) return null;

    const rawNames = Array.isArray(parsed.p)
      ? parsed.p.map((item) => (typeof item === 'string' ? item : ''))
      : [];
    const participants = normalizeParticipants(rawNames, parsed.n);
    const title =
      typeof parsed.t === 'string' && parsed.t.trim().length > 0
        ? parsed.t.trim().slice(0, 80)
        : 'Mi Tanda';
    const orderMode: OrderMode = parsed.m === 'sorteo' ? 'sorteo' : 'manual';
    const raffleTimestamp =
      typeof parsed.r === 'string' && parsed.r.trim().length > 0
        ? parsed.r.trim().slice(0, 64)
        : null;
    const payments = unpackPaymentsBitmask(
      typeof parsed.b === 'string' ? parsed.b : '',
      parsed.n,
    );

    return {
      title,
      participantCount: parsed.n,
      contributionAmount: parsed.a,
      frequency,
      startDate: parsed.s,
      participants,
      orderMode,
      raffleTimestamp,
      payments,
    };
  } catch {
    return null;
  }
}

export function formatWhatsAppMessage(
  state: TandaState,
  schedule: TandaSchedule,
  shareUrl?: string,
): string {
  const title = state.title.trim() || 'Tanda';
  const lines: string[] = [
    `*${title}* — Calendario de turnos`,
    `Integrantes: ${schedule.participantCount}`,
    `Aportación: ${formatMXNFromCents(schedule.contributionCents)} · ${schedule.frequencyLabel}`,
    `Bolsa por ronda: *${formatMXNFromCents(schedule.poolPerRoundCents)}*`,
    `Inicio: ${formatDateEsMX(schedule.startDate, 'long')} · Fin: ${formatDateEsMX(schedule.endDate, 'long')}`,
    '',
    '*Orden de turnos y fechas de cobro:*',
  ];

  for (const round of schedule.rounds) {
    lines.push(
      `${round.turnNumber}. ${round.participantName} — ${formatDateEsMX(round.payoutDate, 'short')}`,
    );
  }

  if (state.orderMode === 'sorteo' && state.raffleTimestamp) {
    lines.push('', `Sorteo realizado: ${state.raffleTimestamp}`);
  }

  if (shareUrl) {
    lines.push('', `Ver calendario y avances: ${shareUrl}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function escapeCSVCell(value: string | number): string {
  const text = String(value);
  // Previene ejecución accidental de fórmulas en hojas de cálculo si empieza con =, +, -, @
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
  if (/[",\r\n]/.test(safeText)) {
    return `"${safeText.replace(/"/g, '""')}"`;
  }
  return safeText;
}

export function exportPaymentsToCSV(state: TandaState, schedule?: TandaSchedule): string {
  const computed =
    schedule ??
    calculateTanda({
      participantCount: state.participantCount,
      contributionAmount: state.contributionAmount,
      frequency: state.frequency,
      startDate: state.startDate,
      participantNames: state.participants,
    });

  const roundHeaders = computed.rounds.map(
    (r) => `Ronda ${r.turnNumber} (${r.payoutDate})`,
  );

  const headers = [
    'Turno',
    'Integrante',
    'Fecha de cobro',
    'Bolsa a recibir (MXN)',
    ...roundHeaders,
    'Pagos realizados',
    'Total aportado (MXN)',
  ];

  const rows: string[] = [headers.map(escapeCSVCell).join(',')];

  for (let turnIdx = 0; turnIdx < computed.participantCount; turnIdx++) {
    const turnInfo = computed.rounds[turnIdx]!;
    let paidCount = 0;
    const paymentMarks = computed.rounds.map((_, roundIdx) => {
      const paid = Boolean(state.payments[roundIdx]?.[turnIdx]);
      if (paid) paidCount += 1;
      return paid ? 'Pagado' : 'Pendiente';
    });

    const totalPaidAmount = ((paidCount * computed.contributionCents) / 100).toFixed(2);

    const row = [
      turnInfo.turnNumber,
      turnInfo.participantName,
      turnInfo.payoutDate,
      turnInfo.poolAmount.toFixed(2),
      ...paymentMarks,
      `${paidCount}/${computed.participantCount}`,
      totalPaidAmount,
    ];
    rows.push(row.map(escapeCSVCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
