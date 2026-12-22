import { describe, expect, it } from 'vitest';
import {
  cryptoRandomInt,
  fisherYatesShuffle,
  moveTurn,
  normalizeParticipants,
  parseParticipantLines,
} from '../src/lib/raffle';

describe('Sorteo justo Fisher–Yates y orden manual', () => {
  it('conserva exactamente los mismos participantes sin mutar el arreglo original', () => {
    const original = ['Ana', 'Beto', 'Carla', 'Diego', 'Elena', 'Fernando'];
    const snapshot = [...original];
    const shuffled = fisherYatesShuffle(original);

    expect(original).toEqual(snapshot);
    expect(shuffled).toHaveLength(original.length);
    expect([...shuffled].sort()).toEqual([...original].sort());
  });

  it('aplica rechazo de muestras fuera del límite para evitar sesgo de módulo', () => {
    // Para maxExclusive = 3: 2^32 = 4_294_967_296; 2^32 % 3 = 1 -> limit = 4_294_967_295.
    // El valor 0xFFFF_FFFF (4_294_967_295) debe ser rechazado y pedir otra muestra.
    const samples = [0xffff_ffff, 5];
    let callCount = 0;
    const fakeRng = (arr: Uint32Array): Uint32Array => {
      arr[0] = samples[callCount] ?? 0;
      callCount += 1;
      return arr;
    };

    const result = cryptoRandomInt(3, fakeRng);
    expect(callCount).toBe(2);
    expect(result).toBe(5 % 3);
  });

  it('produce una permutación determinista cuando se inyecta una fuente RNG controlada', () => {
    const seq = [0, 0, 0]; // Siempre intercambia con índice 0
    let idx = 0;
    const rng = (arr: Uint32Array): Uint32Array => {
      arr[0] = seq[idx++] ?? 0;
      return arr;
    };

    const out = fisherYatesShuffle(['A', 'B', 'C', 'D'], rng);
    // i=3 swap(3,0): [D,B,C,A]; i=2 swap(2,0): [C,B,D,A]; i=1 swap(1,0): [B,C,D,A]
    expect(out).toEqual(['B', 'C', 'D', 'A']);
  });

  it('permite mover turnos manualmente hacia arriba o abajo', () => {
    const list = ['Lupita', 'Jorge', 'Marisol', 'Raúl'];
    expect(moveTurn(list, 2, 0)).toEqual(['Marisol', 'Lupita', 'Jorge', 'Raúl']);
    expect(moveTurn(list, 0, 3)).toEqual(['Jorge', 'Marisol', 'Raúl', 'Lupita']);
    expect(moveTurn(list, -1, 2)).toEqual(list);
  });

  it('normaliza listas de nombres rellenando vacíos', () => {
    const parsed = parseParticipantLines('  Sofía \n\n Mateo\r\nValentina  ');
    expect(parsed).toEqual(['Sofía', 'Mateo', 'Valentina']);

    const normalized = normalizeParticipants(parsed, 5);
    expect(normalized).toEqual([
      'Sofía',
      'Mateo',
      'Valentina',
      'Integrante 4',
      'Integrante 5',
    ]);
  });
});
