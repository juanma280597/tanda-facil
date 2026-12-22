import { describe, expect, it } from 'vitest';
import { calculateTanda } from '../src/lib/calculator';
import {
  buildWhatsAppShareUrl,
  createEmptyPayments,
  decodeStateFromHash,
  encodeStateToHash,
  exportPaymentsToCSV,
  formatWhatsAppMessage,
  permutePaymentsByTurnOrder,
  type TandaState,
} from '../src/lib/state';

describe('Estado compartible por URL hash, WhatsApp y exportación CSV', () => {
  const sampleState: TandaState = {
    title: 'Tanda Familia López',
    participantCount: 4,
    contributionAmount: 250.5,
    frequency: 'quincenal',
    startDate: '2026-02-15',
    participants: ['Mamá María', 'José Ángel', 'Ñoño Peña', 'Integrante 4'],
    orderMode: 'sorteo',
    raffleTimestamp: '15 feb 2026, 10:30',
    payments: [
      [true, true, false, true],
      [true, false, false, false],
      [false, false, false, false],
      [false, false, false, true],
    ],
  };

  it('codifica y decodifica el estado completo en el hash de la URL sin servidor', () => {
    const hash = encodeStateToHash(sampleState);
    expect(hash.startsWith('#t=')).toBe(true);

    const decoded = decodeStateFromHash(`https://tandafacil-mx.pages.dev/${hash}`);
    expect(decoded).toEqual(sampleState);
  });

  it('devuelve null ante hashes inválidos, corruptos o con 1 integrante', () => {
    expect(decodeStateFromHash('')).toBeNull();
    expect(decodeStateFromHash('#t=!!!invalido!!!')).toBeNull();

    const invalidPayload = btoa(
      JSON.stringify({
        v: 1,
        t: 'Inválida',
        n: 1,
        a: 500,
        f: 'semanal',
        s: '2026-03-01',
        p: ['Solo uno'],
        m: 'manual',
        r: null,
        b: '',
      }),
    );
    expect(decodeStateFromHash(`#t=${invalidPayload}`)).toBeNull();
  });

  it('conserva los pagos de cada persona al reordenar turnos', () => {
    const payments = createEmptyPayments(3);
    // Ronda 0: pagó turno 0 (Ana), no turno 1 (Beto), sí turno 2 (Carla)
    payments[0] = [true, false, true];
    // Nuevo orden de turnos proviene de índices antiguos [2 (Carla), 0 (Ana), 1 (Beto)]
    const permuted = permutePaymentsByTurnOrder(payments, [2, 0, 1]);
    expect(permuted[0]).toEqual([true, true, false]);
  });

  it('genera texto limpio para WhatsApp y enlace wa.me válido', () => {
    const schedule = calculateTanda({
      participantCount: sampleState.participantCount,
      contributionAmount: sampleState.contributionAmount,
      frequency: sampleState.frequency,
      startDate: sampleState.startDate,
      participantNames: sampleState.participants,
    });

    const text = formatWhatsAppMessage(
      sampleState,
      schedule,
      'https://tandafacil-mx.pages.dev/#t=abc',
    );
    expect(text).toContain('*Tanda Familia López*');
    expect(text).toContain('1. Mamá María');
    expect(text).toContain('2. José Ángel');
    expect(text).toContain('28 de feb de 2026');
    expect(text).toContain('https://tandafacil-mx.pages.dev/#t=abc');

    const waUrl = buildWhatsAppShareUrl(text);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(waUrl.replace('https://wa.me/?text=', ''))).toBe(text);
  });

  it('exporta CSV con BOM UTF-8 y neutraliza prefijos de fórmulas peligrosos', () => {
    const dangerousState: TandaState = {
      ...sampleState,
      participants: ['=CMD()', 'José, "El Güero"', 'Ñoño', 'Ana'],
    };

    const csv = exportPaymentsToCSV(dangerousState);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain('"José, ""El Güero"""');
    expect(csv).toContain('Pagado');
    expect(csv).toContain('Pendiente');
  });
});
