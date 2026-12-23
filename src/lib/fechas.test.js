import { describe, expect, it } from 'vitest';
import { fechaHoraISO, fechaISO } from './fechas.js';

describe('fechas locales', () => {
  // Las 20:05 de aquí: en Guatemala ya es el día siguiente en UTC.
  const noche = new Date(2026, 11, 22, 20, 5, 9);

  it('un instante en UTC sale con el día y la hora de aquí', () => {
    expect(fechaHoraISO(noche.toISOString())).toBe('2026-12-22 20:05:09');
    expect(fechaISO(noche.toISOString())).toBe('2026-12-22');
  });

  it('lo que no es una fecha queda vacío', () => {
    expect(fechaHoraISO('x')).toBe('');
  });
});
