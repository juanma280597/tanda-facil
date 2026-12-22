export type RandomValuesSource = (array: Uint32Array) => Uint32Array;

function defaultGetRandomValues(array: Uint32Array): Uint32Array {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    return globalThis.crypto.getRandomValues(array);
  }
  throw new Error('crypto.getRandomValues no está disponible en este entorno.');
}

/**
 * Genera un entero aleatorio uniforme en [0, maxExclusive) usando crypto.getRandomValues
 * con muestreo por rechazo para eliminar el sesgo de módulo.
 */
export function cryptoRandomInt(
  maxExclusive: number,
  getRandomValues: RandomValuesSource = defaultGetRandomValues,
): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x1_0000_0000) {
    throw new RangeError(`Rango inválido para sorteo: ${maxExclusive}`);
  }
  if (maxExclusive === 1) return 0;

  const range = 0x1_0000_0000; // 2^32
  const limit = range - (range % maxExclusive);
  const buffer = new Uint32Array(1);

  while (true) {
    getRandomValues(buffer);
    const sample = buffer[0]!;
    if (sample < limit) {
      return sample % maxExclusive;
    }
  }
}

/**
 * Barajado justo Fisher–Yates usando crypto.getRandomValues.
 * No muta el arreglo de entrada.
 */
export function fisherYatesShuffle<T>(
  items: readonly T[],
  getRandomValues: RandomValuesSource = defaultGetRandomValues,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1, getRandomValues);
    const temp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = temp;
  }
  return copy;
}

/**
 * Mueve un elemento de `fromIndex` a `toIndex` para permitir ajuste manual de turnos.
 */
export function moveTurn<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved!);
  return copy;
}

/**
 * Normaliza una lista o texto multilínea de nombres a exactamente `targetCount` integrantes.
 */
export function parseParticipantLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function normalizeParticipants(
  names: readonly string[],
  targetCount: number,
): string[] {
  const result: string[] = [];
  for (let i = 0; i < targetCount; i++) {
    const cleaned = names[i]?.trim().slice(0, 80) ?? '';
    result.push(cleaned.length > 0 ? cleaned : `Integrante ${i + 1}`);
  }
  return result;
}
