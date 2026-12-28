import { afterEach, describe, expect, it, vi } from 'vitest';
import { diasDesde, diasVencida, fechaHoraISO, fechaISO, mesActual, rangoDelMes, ultimosMeses } from './fechas.js';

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

describe('meses', () => {
  afterEach(() => vi.useRealTimers());

  it('el mes en curso es el de aquí, y los anteriores cruzan el año', () => {
    // Un día 31: restar meses sin cuidado saltaría noviembre y febrero.
    vi.useFakeTimers({ now: new Date(2026, 0, 31, 20, 0) });
    expect(mesActual()).toBe('2026-01');
    expect(ultimosMeses(4)).toEqual(['2026-01', '2025-12', '2025-11', '2025-10']);
  });

  it('los días que van desde una fecha cuentan hoy, a cualquier hora', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 25, 23, 59) });
    expect(diasDesde('2026-12-25')).toBe(1);
    expect(diasDesde('2026-12-01')).toBe(25);
    expect(diasDesde('2026-01-01')).toBe(359);
    // El último día de un año bisiesto.
    vi.setSystemTime(new Date(2028, 11, 31, 0, 1));
    expect(diasDesde('2028-01-01')).toBe(366);
  });

  it('una fecha se vence al día siguiente, no la noche del mismo día', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 23, 59) });
    expect(['2026-12-27', '2026-12-26', '2027-01-26', null].map(diasVencida)).toEqual([0, 1, -30, 0]);
  });

  it('el rango llega al último día del mes', () => {
    expect(rangoDelMes('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(rangoDelMes('2028-02').to).toBe('2028-02-29');
    expect(rangoDelMes('2026-12').to).toBe('2026-12-31');
  });
});
