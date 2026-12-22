import { describe, expect, it } from 'vitest';
import {
  amountToCents,
  calculateTanda,
  validateTandaInput,
} from '../src/lib/calculator';
import { daysInMonth, isLeapYear, parseISODate } from '../src/lib/dates';

describe('Validación y casos borde de entradas', () => {
  it('rechaza 1 integrante como inválido (mínimo 2)', () => {
    const validation = validateTandaInput({
      participantCount: 1,
      contributionAmount: 500,
      frequency: 'semanal',
      startDate: '2026-03-01',
    });

    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('al menos 2 integrantes'))).toBe(true);

    expect(() =>
      calculateTanda({
        participantCount: 1,
        contributionAmount: 500,
        frequency: 'semanal',
        startDate: '2026-03-01',
      }),
    ).toThrow(/al menos 2 integrantes/);
  });

  it('rechaza 0 integrantes, negativos, decimales y mayores al máximo', () => {
    for (const invalidCount of [0, -5, 2.5, 101, Number.NaN]) {
      const res = validateTandaInput({
        participantCount: invalidCount,
        contributionAmount: 200,
        frequency: 'quincenal',
        startDate: '2026-01-15',
      });
      expect(res.valid).toBe(false);
    }
  });

  it('rechaza fechas inexistentes como 29 de febrero en año no bisiesto', () => {
    expect(parseISODate('2026-02-29')).toBeNull();
    expect(parseISODate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });

    const invalidDateRes = validateTandaInput({
      participantCount: 5,
      contributionAmount: 300,
      frequency: 'mensual',
      startDate: '2026-02-29',
    });
    expect(invalidDateRes.valid).toBe(false);
  });

  it('maneja montos con decimales con precisión exacta en centavos (sin errores IEEE-754)', () => {
    // En punto flotante directo: 199.99 * 7 === 1399.9299999999998
    const schedule = calculateTanda({
      participantCount: 7,
      contributionAmount: 199.99,
      frequency: 'semanal',
      startDate: '2026-04-06',
    });

    expect(schedule.contributionCents).toBe(19_999);
    expect(schedule.poolPerRoundCents).toBe(139_993);
    expect(schedule.poolPerRound).toBe(1399.93);
    expect(schedule.totalContributionPerPerson).toBe(1399.93);
    expect(schedule.netReceived).toBe(1199.94);

    // Otro decimal común: $125.50 x 10 personas = $1,255.00
    const scheduleFiftyCents = calculateTanda({
      participantCount: 10,
      contributionAmount: 125.5,
      frequency: 'catorcenal',
      startDate: '2026-01-05',
    });
    expect(scheduleFiftyCents.poolPerRound).toBe(1255);
    expect(scheduleFiftyCents.netReceived).toBe(1129.5);

    // Más de 2 decimales se rechaza
    expect(amountToCents(100.129)).toBeNull();
    expect(
      validateTandaInput({
        participantCount: 4,
        contributionAmount: 100.129,
        frequency: 'semanal',
        startDate: '2026-01-05',
      }).valid,
    ).toBe(false);
  });
});

describe('Cálculo de fechas: quincenal (días 15 y último) y meses de 28/29/30/31 días', () => {
  it('calcula quincenas en febrero de año normal (28 días) y meses de 31 días', () => {
    const schedule = calculateTanda({
      participantCount: 5,
      contributionAmount: 1000,
      frequency: 'quincenal',
      startDate: '2026-01-20', // Después del 15 de enero -> primer cobro 31 de enero
    });

    const dates = schedule.rounds.map((r) => r.payoutDate);
    expect(dates).toEqual([
      '2026-01-31', // Mes de 31 días
      '2026-02-15', // Primera quincena feb
      '2026-02-28', // Último día de febrero (no bisiesto)
      '2026-03-15', // Primera quincena mar
      '2026-03-31', // Mes de 31 días
    ]);
  });

  it('calcula quincenas en febrero de año bisiesto (29 días)', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(daysInMonth(2028, 2)).toBe(29);

    const schedule = calculateTanda({
      participantCount: 4,
      contributionAmount: 500,
      frequency: 'quincenal',
      startDate: '2028-02-01',
    });

    expect(schedule.rounds.map((r) => r.payoutDate)).toEqual([
      '2028-02-15',
      '2028-02-29',
      '2028-03-15',
      '2028-03-31',
    ]);
  });

  it('respeta inicio exacto el día 15 y cruce de diciembre a enero en quincenal', () => {
    const schedule = calculateTanda({
      participantCount: 4,
      contributionAmount: 250,
      frequency: 'quincenal',
      startDate: '2026-12-15',
    });

    expect(schedule.rounds.map((r) => r.payoutDate)).toEqual([
      '2026-12-15',
      '2026-12-31',
      '2027-01-15',
      '2027-01-31',
    ]);
  });

  it('ajusta pagos mensuales iniciando en un mes de 31 días sin perder el día ancla 31', () => {
    const schedule = calculateTanda({
      participantCount: 5,
      contributionAmount: 2000,
      frequency: 'mensual',
      startDate: '2026-01-31',
    });

    expect(schedule.rounds.map((r) => r.payoutDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('calcula correctamente frecuencias semanal (+7 días) y catorcenal (+14 días)', () => {
    const semanal = calculateTanda({
      participantCount: 3,
      contributionAmount: 300,
      frequency: 'semanal',
      startDate: '2026-12-24',
    });
    expect(semanal.rounds.map((r) => r.payoutDate)).toEqual([
      '2026-12-24',
      '2026-12-31',
      '2027-01-07',
    ]);
    expect(semanal.durationDays).toBe(14);

    const catorcenal = calculateTanda({
      participantCount: 3,
      contributionAmount: 300,
      frequency: 'catorcenal',
      startDate: '2026-01-31',
    });
    expect(catorcenal.rounds.map((r) => r.payoutDate)).toEqual([
      '2026-01-31',
      '2026-02-14',
      '2026-02-28',
    ]);
    expect(catorcenal.durationDays).toBe(28);
  });
});
