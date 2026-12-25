import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/authorizations.js', () => ({ evaluateAuthorization: vi.fn(), createAuthorization: vi.fn() }));
vi.mock('./useOperations.js', () => ({ usePendingAuthorizations: { refresh: vi.fn() } }));

import { createAuthorization, evaluateAuthorization } from '../api/authorizations.js';
import useAuthorization from './useAuthorization.js';

const DESCUENTO = {
  type: 'pos_discount', branchId: 1, amount: 150, percent: 15, reference: 'TURNO-3',
  payload: { cliente: 'Ana', lineas: [{ producto: 'Puerta', cantidad: 1, precio: 1000 }] },
};

// Pide la autorización y, si sale el diálogo, la concede.
async function autorizar(result, req = DESCUENTO) {
  let espera;
  act(() => { espera = result.current.require(req); });
  await waitFor(() => expect(result.current.prompt).not.toBeNull());
  await act(async () => { await result.current.prompt.onSubmit('jefe@x.gt', 'clave', ''); });
  return espera;
}
const pedir = async (result, req = DESCUENTO) => {
  let auth;
  await act(async () => { auth = await result.current.require(req); });
  return auth;
};

describe('useAuthorization · autorización sin usar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    let id = 10;
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Supervisor' });
    createAuthorization.mockImplementation(async () => ({ id: ++id, status: 'approved' }));
  });

  it('conservada, sirve para reintentar lo mismo sin volver a pedir la contraseña', async () => {
    const { result } = renderHook(() => useAuthorization());
    const auth = await autorizar(result);
    act(() => result.current.conservar(auth));
    expect(await pedir(result)).toMatchObject({ granted: true, id: 11, reused: true });
    expect(await pedir(result)).toMatchObject({ granted: true, id: 11 });   // también al tercer intento
    expect(createAuthorization).toHaveBeenCalledTimes(1);
  });

  it('si el módulo no la conserva, se vuelve a pedir', async () => {
    const { result } = renderHook(() => useAuthorization());
    await autorizar(result);
    expect(await autorizar(result)).toMatchObject({ id: 12 });
  });

  it('usada u olvidada, no sirve para otra operación aunque sea igual', async () => {
    const { result } = renderHook(() => useAuthorization());
    const auth = await autorizar(result);
    act(() => { result.current.conservar(auth); result.current.olvidar(); });
    expect(await autorizar(result)).toMatchObject({ id: 12 });
  });

  it.each([
    ['el monto', { ...DESCUENTO, amount: 160, percent: 16 }],
    ['los productos', { ...DESCUENTO, payload: { ...DESCUENTO.payload, lineas: [{ producto: 'Ventana', cantidad: 1, precio: 1000 }] } }],
    ['el cliente', { ...DESCUENTO, payload: { ...DESCUENTO.payload, cliente: 'Luis' } }],
    ['la sucursal', { ...DESCUENTO, branchId: 2 }],
  ])('si cambia %s, se pide otra', async (_que, otro) => {
    const { result } = renderHook(() => useAuthorization());
    const auth = await autorizar(result);
    act(() => result.current.conservar(auth));
    expect(await autorizar(result, otro)).toMatchObject({ id: 12 });
  });

  it('si ahora se exige otro nivel, se pide otra', async () => {
    const { result } = renderHook(() => useAuthorization());
    const auth = await autorizar(result);
    act(() => result.current.conservar(auth));
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Gerente' });
    expect(await autorizar(result)).toMatchObject({ id: 12 });
  });

  it('guarda una de cada tipo: una factura puede llevar la del contrato y la del crédito', async () => {
    const { result } = renderHook(() => useAuthorization());
    const CREDITO = { type: 'credit_limit', amount: 150, percent: 120, payload: { clienteId: 7 } };
    const uno = await autorizar(result);
    act(() => result.current.conservar(uno));
    const dos = await autorizar(result, CREDITO);
    act(() => result.current.conservar(dos));
    expect(await pedir(result)).toMatchObject({ id: 11, reused: true });
    expect(await pedir(result, CREDITO)).toMatchObject({ id: 12, reused: true });
  });

  it('una cancelada o rechazada no se conserva', async () => {
    const { result } = renderHook(() => useAuthorization());
    act(() => result.current.conservar({ granted: false, cancelled: true }));
    act(() => result.current.conservar({ granted: true, id: null, skipped: true }));
    expect(await autorizar(result)).toMatchObject({ id: 11 });
  });
});
