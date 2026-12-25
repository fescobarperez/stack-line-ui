import { describe, it, expect, vi } from 'vitest';
import { primeras, todasLasPaginas } from './pages.js';

const servidor = (n) => vi.fn(async ({ page, size }) => ({
  content: Array.from({ length: Math.max(0, Math.min(size, n - page * size)) }, (_, i) => page * size + i),
  totalSize: n,
}));

describe('todasLasPaginas', () => {
  it('trae todas las filas en orden aunque sean varias páginas', async () => {
    const pedir = servidor(730);
    const r = await todasLasPaginas(pedir, { search: 'a' });
    expect(r).toEqual(Array.from({ length: 730 }, (_, i) => i));
    expect(pedir).toHaveBeenCalledTimes(8);
    expect(pedir).toHaveBeenLastCalledWith({ search: 'a', page: 7, size: 100 });
  });

  it('con una página basta una llamada, y acepta listas sin paginar', async () => {
    const pedir = servidor(100);
    expect(await todasLasPaginas(pedir)).toHaveLength(100);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(await todasLasPaginas(async () => [1, 2])).toEqual([1, 2]);
    expect(await todasLasPaginas(async () => null)).toEqual([]);
  });

  it('no repite filas si la primera respuesta ya las trae todas', async () => {
    const pedir = vi.fn(async () => ({ content: Array.from({ length: 150 }, (_, i) => i), totalSize: 150 }));
    expect(await todasLasPaginas(pedir)).toHaveLength(150);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('si entra una fila nueva mientras se piden, no sale dos veces', async () => {
    const fila = (id) => ({ id });
    const pedir = vi.fn(async ({ page }) => (page === 0
      ? { content: Array.from({ length: 100 }, (_, i) => fila(200 - i)), totalSize: 150 }
      : { content: Array.from({ length: 50 }, (_, i) => fila(101 - i)), totalSize: 151 }));
    const r = await todasLasPaginas(pedir);
    expect(new Set(r.map((x) => x.id)).size).toBe(r.length);
    expect(r).toHaveLength(149);
  });
});

describe('primeras', () => {
  it('se detiene en el tope y dice cuántas hay', async () => {
    const pedir = servidor(730);
    const { items, total } = await primeras(pedir, 300);
    expect(items).toHaveLength(300);
    expect(total).toBe(730);
    expect(pedir).toHaveBeenCalledTimes(3);
  });
});
