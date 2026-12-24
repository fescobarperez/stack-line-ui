import { describe, expect, it } from 'vitest';
import { cerradoHasta, fechaDia, periodoDe, problemaDeFecha, siguientePeriodo, textoRevision } from './periods.js';

const NOV = { id: 12, name: 'Noviembre 2026', startDate: '2026-11-01', endDate: '2026-11-30', status: 'closed' };
const DIC = { id: 13, name: 'Diciembre 2026', startDate: '2026-12-01', endDate: '2026-12-31', status: 'open' };
const PERIODOS = [DIC, NOV];
const HOY = '2026-12-23';

describe('períodos contables', () => {
  it('el período de una partida sale de su fecha', () => {
    expect(periodoDe(PERIODOS, '2026-12-31')).toBe(DIC);
    expect(periodoDe(PERIODOS, '2026-11-01')).toBe(NOV);
    expect(periodoDe(PERIODOS, '2027-01-01')).toBeNull();
    expect(periodoDe(PERIODOS, '')).toBeNull();
    expect(cerradoHasta(PERIODOS)).toBe('2026-11-30');
    expect(cerradoHasta([DIC])).toBeNull();
  });

  it('avisa de lo mismo que rechazaría el ERP', () => {
    expect(problemaDeFecha(PERIODOS, '2026-12-01', HOY)).toBeNull();
    expect(problemaDeFecha(PERIODOS, '2026-11-30', HOY)).toEqual({ tipo: 'cerrado', nombre: 'Noviembre 2026' });
    expect(problemaDeFecha(PERIODOS, '2026-10-15', HOY)).toEqual({ tipo: 'anterior', fecha: '30/11/2026' });
    expect(problemaDeFecha(PERIODOS, '2031-01-01', HOY)).toEqual({ tipo: 'futuro' });
    // Sin período, el mes en curso y los pasados los abre el ERP al guardar.
    expect(problemaDeFecha([], '2026-12-31', HOY)).toBeNull();
    expect(problemaDeFecha([], '2026-10-15', HOY)).toBeNull();
    expect(problemaDeFecha([], '2027-01-01', HOY)).toEqual({ tipo: 'futuro' });
    const enero = { ...DIC, name: 'Enero', startDate: '2027-01-01', endDate: '2027-01-31' };
    expect(problemaDeFecha([enero, ...PERIODOS], '2027-01-10', HOY)).toBeNull();
  });

  it('propone el mes que sigue, también al cambiar de año', () => {
    expect(siguientePeriodo(PERIODOS, 'es', HOY)).toEqual({ name: 'Enero 2027', startDate: '2027-01-01', endDate: '2027-01-31' });
    expect(siguientePeriodo([], 'es', HOY)).toEqual({ name: 'Diciembre 2026', startDate: '2026-12-01', endDate: '2026-12-31' });
    // Después de un período que no terminó en fin de mes, el resto de ese mes.
    expect(siguientePeriodo([{ ...DIC, endDate: '2026-12-15' }], 'es', HOY))
      .toEqual({ name: 'Diciembre 2026', startDate: '2026-12-16', endDate: '2026-12-31' });
  });

  it('una fecha no cambia de día por la zona horaria', () => {
    expect(fechaDia('2026-11-01')).toBe('01/11/2026');
  });

  it('nombra los pendientes y dice cuando hay más de los que caben', () => {
    const t = (_, texto, d = {}) => texto.replace(/{{(\w+)}}/g, (m, k) => d[k]);
    expect(textoRevision(t, { code: 'sales_without_entry', count: 7, items: ['F1', 'F2'] }).falta)
      .toBe('Ventas o notas sin partida (7): F1, F2…');
    // El ERP no manda las listas vacías.
    expect(textoRevision(t, { code: 'fel_pending', count: 0 }).ok).toBe('No hay documentos sin certificar');
  });
});
