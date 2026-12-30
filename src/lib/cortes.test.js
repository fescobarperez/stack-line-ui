import { describe, expect, it } from 'vitest';
import { filtrarCortes } from './cortes.js';

const cortes = [
  { id: 1, branch: 'Bodega Central', cashPoint: 'CAJA-01 — CAJA-01', cashier: 'José Pérez', openedAt: '2026-11-28 11:42', closedAt: '2026-12-24 00:16' },
  { id: 2, branch: 'Zona 4', cashPoint: 'CC1 — Consultorio 1', cashier: 'Ana López', openedAt: '2026-12-23 18:05', closedAt: '2026-12-23 18:13' },
  { id: 3, branch: 'Zona 4', cashPoint: 'CC1 — Consultorio 1', cashier: 'José Pérez', openedAt: '2026-12-23 23:38', closedAt: null },
];
const ids = (filtros) => filtrarCortes(cortes, filtros).map((c) => c.id);

describe('Historial de cortes', () => {
  it('sin filtros salen todos', () => expect(ids({})).toEqual([1, 2, 3]));

  it('un solo campo busca en la sucursal, la caja, el cajero y las fechas, sin importar tildes ni orden', () => {
    expect(ids({ texto: 'bodega' })).toEqual([1]);
    expect(ids({ texto: 'cc1' })).toEqual([2, 3]);
    expect(ids({ texto: 'perez consultorio' })).toEqual([3]);
    expect(ids({ texto: '2026-11' })).toEqual([1]);
    expect(ids({ texto: '23/12/2026' })).toEqual([2, 3]);
    expect(ids({ texto: 'nadie' })).toEqual([]);
  });

  it('la apertura y el cierre se eligen por día, y se combinan con lo escrito', () => {
    expect(ids({ apertura: '2026-12-23' })).toEqual([2, 3]);
    expect(ids({ cierre: '2026-12-24' })).toEqual([1]);
    expect(ids({ apertura: '2026-12-23', cierre: '2026-12-23' })).toEqual([2]);
    expect(ids({ apertura: '2026-12-23', texto: 'josé' })).toEqual([3]);
  });
});
