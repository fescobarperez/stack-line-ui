import { describe, expect, it } from 'vitest';
import {
  porcentajes,
  montoCorto, ticketPromedio, ultimoConteo, usosDelMes, variacion, variacionTicketSemanal,
} from './indicadores.js';

const semana = (total, tickets) => Array.from({ length: 7 }, () => ({ total, tickets }));

describe('indicadores', () => {
  it('la variación no divide entre cero', () => {
    expect(variacion(120, 100)).toBeCloseTo(20);
    expect(variacion(80, 100)).toBeCloseTo(-20);
    expect(variacion(5, 0)).toBeNull();
  });

  it('el ticket promedio pesa por tickets, no por día', () => {
    expect(ticketPromedio([{ total: 100, tickets: 1 }, { total: 100, tickets: 3 }])).toBe(50);
    expect(ticketPromedio([{ total: 0, tickets: 0 }])).toBeNull();
    expect(ticketPromedio([])).toBeNull();
  });

  it('compara los últimos 7 días con los 7 anteriores aunque la serie sea más larga', () => {
    expect(variacionTicketSemanal([...semana(100, 2), ...semana(150, 2)])).toBeCloseTo(50);
    expect(variacionTicketSemanal([...semana(9999, 1), ...semana(100, 2), ...semana(150, 2)])).toBeCloseTo(50);
  });

  it('sin dos semanas con ventas no hay comparación', () => {
    expect(variacionTicketSemanal(semana(100, 2))).toBeNull();
    expect(variacionTicketSemanal([...semana(0, 0), ...semana(150, 2)])).toBeNull();
    expect(variacionTicketSemanal([...semana(150, 2), ...semana(0, 0)])).toBeNull();
  });

  it('suma los usos del mes, y es null si el ERP aún no los envía', () => {
    expect(usosDelMes([{ usesMonth: 3, usesPrevMonth: 1 }, { usesMonth: 2, usesPrevMonth: 4 }])).toEqual({ mes: 5, anterior: 5 });
    expect(usosDelMes([])).toEqual({ mes: 0, anterior: 0 });
    expect(usosDelMes([{ usesMonth: 3, usesPrevMonth: 1 }, { usesMonth: null, usesPrevMonth: null }])).toBeNull();
  });

  it('el último conteo es el completado más reciente', () => {
    const s = [
      { backendId: 1, status: 'completed', date: '2026-10-01' },
      { backendId: 4, status: 'completed', date: '2026-11-30' },
      { backendId: 3, status: 'completed', date: '2026-11-30' },
      { backendId: 5, status: 'cancelled', date: '2026-12-10' },
      { backendId: 6, status: 'in_progress', date: '2026-12-20' },
    ];
    expect(ultimoConteo(s).backendId).toBe(4);
    expect(s.map((x) => x.backendId)).toEqual([1, 4, 3, 5, 6]);
    expect(ultimoConteo(s.slice(3))).toBeNull();
  });

  it('abrevia montos', () => {
    expect(montoCorto(0)).toBe('Q0');
    expect(montoCorto(950.4)).toBe('Q950');
    expect(montoCorto(307600)).toBe('Q307.6k');
    expect(montoCorto(999990)).toBe('Q1.0M');
  });

  it('reparte porcentajes sin negativos ni partes de más de 100', () => {
    expect(porcentajes([75, '25'])).toEqual([75, 25]);
    // Se devolvió más de lo que se vendió en efectivo: antes salía −8 % y 109 %.
    expect(porcentajes([-771.99, 10640, -99.99])).toEqual([0, 100, 0]);
    expect(porcentajes([0, 0])).toEqual([0, 0]);
    expect(porcentajes([])).toEqual([]);
  });
});
