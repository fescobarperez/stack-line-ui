import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../api/catalog.js', () => ({
  listProducts: vi.fn(), productSummary: vi.fn(), listCategories: vi.fn(), createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
}));

import { listProducts, productSummary } from '../api/catalog.js';
import { useProductPage, useProductSummary } from './useProductPage.js';

let cuantos;
beforeEach(() => {
  cuantos = 25;
  listProducts.mockReset();
  listProducts.mockImplementation(async ({ page, size, search }) => ({
    content: Array.from({ length: Math.max(0, Math.min(size, cuantos - page * size)) }, (_, i) => ({ id: page * size + i + 1, name: search || 'P' })),
    totalSize: cuantos,
  }));
  productSummary.mockReset();
});

describe('useProductPage', () => {
  it('trae solo la página que se ve; otro filtro empieza por la primera', async () => {
    const { result, rerender } = renderHook((filtro) => useProductPage(filtro), { initialProps: {} });
    await waitFor(() => expect(result.current.items).toHaveLength(12));
    act(() => result.current.remote.onChange({ page: 2 }));
    await waitFor(() => expect(result.current.items.map((p) => p.id)).toEqual([25]));
    rerender({ stock: 'low' });
    expect(result.current.remote.page).toBe(0);
    await waitFor(() => expect(listProducts).toHaveBeenLastCalledWith(expect.objectContaining({ stock: 'low', page: 0, size: 12 })));
  });

  it('si se borra lo último de la última página, enseña la que quedó de última', async () => {
    const { result } = renderHook(() => useProductPage());
    await waitFor(() => expect(result.current.total).toBe(25));
    act(() => result.current.remote.onChange({ page: 2 }));
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    cuantos = 24;
    await act(() => result.current.reload());
    await waitFor(() => expect(result.current.remote.page).toBe(1));
    expect(result.current.items).toHaveLength(12);
  });

  it('una respuesta que llega tarde no pisa la última búsqueda', async () => {
    const { result, rerender } = renderHook((filtro) => useProductPage(filtro), { initialProps: {} });
    await waitFor(() => expect(result.current.items).toHaveLength(12));
    let soltar;
    listProducts.mockImplementationOnce(() => new Promise((r) => { soltar = () => r({ content: [{ id: 1, name: 'tarde' }], totalSize: 1 }); }));
    rerender({ stock: 'low' });
    await waitFor(() => expect(soltar).toBeDefined());
    rerender({ stock: 'out' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => soltar());
    expect(result.current.items).toHaveLength(12);
  });
});

describe('useProductSummary', () => {
  it('si no se pudo traer, no enseña un cero como si no hubiera nada', async () => {
    productSummary.mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce({ products: 25 });
    const { result } = renderHook(() => useProductSummary());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.ver('0')).toBe('—');
    await act(() => result.current.reload());
    expect(result.current.ver(String(result.current.products))).toBe('25');
  });
});
