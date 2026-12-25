import { beforeEach, describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../api/catalog.js', () => ({
  listProducts: vi.fn(), listCategories: vi.fn(), createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
}));
vi.mock('../api/inventory.js', () => ({ listStock: vi.fn(async () => [{ productId: 130, quantity: 4 }, { productId: 130, quantity: 3 }]) }));

import { listProducts } from '../api/catalog.js';
import { useProducts } from './useCatalog.js';

beforeEach(() => {
  listProducts.mockReset();
  listProducts.mockImplementation(async ({ page, size }) => ({
    content: Array.from({ length: Math.max(0, Math.min(size, 130 - page * size)) }, (_, i) => ({ id: page * size + i + 1, name: 'P' })),
    totalSize: 130,
  }));
});

describe('useProducts', () => {
  it('sin tamaño trae el catálogo completo: de él vende el POS y sale el valor del inventario', async () => {
    const { result } = renderHook(() => useProducts({ itemType: 'sellable' }));
    await waitFor(() => expect(result.current.items).toHaveLength(130));
    expect(result.current).toMatchObject({ total: 130, hasMore: false });
    expect(result.current.items.at(-1).stock).toBe(7);
    expect(listProducts).toHaveBeenLastCalledWith({ search: '', itemType: 'sellable', page: 1, size: 100 });
  });

  it('con tamaño va por páginas', async () => {
    const { result } = renderHook(() => useProducts({ size: 100 }));
    await waitFor(() => expect(result.current.items).toHaveLength(100));
    expect(result.current).toMatchObject({ total: 130, hasMore: true });
  });
});
