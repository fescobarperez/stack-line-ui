import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  convertidasDelMes, marcasEje, porcentajes,
  montoCorto, porMes, ticketPromedio, ultimoConteo, usosDelMes, variacion, variacionTicketSemanal,
} from './indicadores.js';

const semana = (total, tickets) => Array.from({ length: 7 }, () => ({ total, tickets }));

afterEach(() => vi.useRealTimers());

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

  it('suma la serie por mes, sin perder los meses sin ventas ni dejar residuos', () => {
    expect(porMes([
      { d: '2026-10-31', total: 0.1, tickets: 1 }, { d: '2026-11-01', total: 0, tickets: 0 }, { d: '2026-11-30', total: 0, tickets: 0 },
      { d: '2026-12-01', total: 0.1, tickets: 1 }, { d: '2026-12-02', total: 0.2, tickets: 2 }, { d: '2026-12-03', total: -50, tickets: 0 },
    ])).toEqual([{ d: '2026-10', total: 0.1, tickets: 1 }, { d: '2026-11', total: 0, tickets: 0 }, { d: '2026-12', total: -49.7, tickets: 3 }]);
    expect(porMes([])).toEqual([]);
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

  it('las convertidas del mes se cuentan por cuándo se convirtieron, no por cuándo se hicieron', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 12, 0) });
    const q = (status, a, m, d) => ({ status, date: '2026-10-02', convertedAt: a ? new Date(a, m - 1, d, 23, 30).toISOString() : null });
    expect(convertidasDelMes([q('convertida', 2026, 12, 1), q('convertida', 2026, 12, 27), q('convertida', 2026, 11, 30), q('convertida', 2025, 12, 5), q('aprobada')])).toBe(2);
    expect(convertidasDelMes([q('aprobada')])).toBe(0);
    expect(convertidasDelMes([q('convertida')])).toBeNull();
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

  it('el eje dice justo lo que vale cada línea, cubre todos los montos y pasa por cero', () => {
    const vale = (texto) => parseFloat(texto) * ({ k: 1000, M: 1e6 }[texto.at(-1)] ?? 1);
    expect(marcasEje([5000]).map(([, texto]) => texto)).toEqual(['6k', '4.5k', '3k', '1.5k', '0']);
    for (const montos of [[0], [0.35], [4.99], [97], [999], [1083, 1000], [14409.99], [98765], [1e6], [47e6], [5000, -300], [-80], [0, -12500]]) {
      const marcas = marcasEje(montos);
      const valores = marcas.map(([valor]) => valor);
      expect(marcas.map(([, texto]) => vale(texto)), `${montos}`).toEqual(valores);
      expect(new Set(valores).size).toBe(valores.length);
      expect(valores).toContain(0);
      expect(valores[0]).toBeGreaterThanOrEqual(Math.max(...montos));
      expect(valores.at(-1)).toBeLessThanOrEqual(Math.min(...montos));
      expect(valores.length).toBeLessThanOrEqual(7);
      // Lo que cabe a la izquierda de la gráfica.
      expect(Math.max(...marcas.map(([, texto]) => texto.length))).toBeLessThanOrEqual(5);
    }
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
