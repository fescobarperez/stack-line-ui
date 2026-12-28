import { describe, expect, it } from 'vitest';
import { depreciacion, mesesEntre, ultimosMeses } from './activos.js';

const HOY = '2026-12-28';
const camion = { purchase: 120000, acquired: '2026-12-01', cat: 'vehiculos', rate: 0.2, acumulada: 0 };

describe('lo que pierde de valor un activo', () => {
  it('el día 1 cuenta en su mes, no en el anterior', () => {
    expect(mesesEntre('2026-12-01', HOY)).toBe(0);
    expect(depreciacion(camion, HOY)).toMatchObject({ monthsOwned: 0, deprMensual: 2000, porRegistrar: 2000, valorLibros: 120000 });
  });

  it('vale lo que dice la contabilidad y avisa de lo que falta registrar', () => {
    expect(depreciacion({ ...camion, acquired: '2026-10-15', acumulada: 2000 }, HOY))
      .toMatchObject({ deprAcum: 2000, valorLibros: 118000, porRegistrar: 4000, monthsOwned: 2 });
  });

  it('usa la tasa guardada del activo; sin ella, la de su categoría', () => {
    expect(depreciacion({ ...camion, rate: 0.1 }, HOY).deprMensual).toBe(1000);
    expect(depreciacion({ ...camion, rate: null }, HOY).deprMensual).toBe(2000);
    expect(depreciacion({ purchase: 9000, acquired: '2026-06-01', cat: 'computo', acumulada: 0 }, HOY).deprMensual).toBe(249.98);
  });

  it('la última cuota es lo que falta y después ninguna', () => {
    expect(depreciacion({ ...camion, acumulada: 119500 }, HOY).deprMensual).toBe(500);
    expect(depreciacion({ ...camion, acumulada: 120000 }, HOY)).toMatchObject({ deprMensual: 0, fullyDepr: true, yearsLeft: 0, porRegistrar: 0 });
  });

  it('los meses van del que corre hacia atrás y cruzan el año', () => {
    expect(ultimosMeses('2026-02-10', 4)).toEqual(['2026-02', '2026-01', '2025-12', '2025-11']);
  });
});
