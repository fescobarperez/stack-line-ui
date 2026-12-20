import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePermissionCatalog, _resetPermissionCatalog } from './usePermissionCatalog.js';
import { PERM_SECTIONS } from '../lib/permissions.js';

const back = vi.hoisted(() => ({ respuesta: null, falla: false, llamadas: 0 }));

vi.mock('../api/auth.js', () => ({
  getPermissionCatalog: async () => {
    back.llamadas += 1;
    if (back.falla) throw new Error('sin red');
    return back.respuesta;
  },
}));

describe('usePermissionCatalog', () => {
  beforeEach(() => {
    _resetPermissionCatalog();
    // El catálogo de prueba no tiene todas las claves del menú: el aviso es lo esperado.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    back.respuesta = { actions: ['ver'], sections: [{ code: 'op', label: 'Operación', items: [{ key: 'pos', label: 'Punto de venta' }] }] };
    back.falla = false;
    back.llamadas = 0;
  });

  it('arma la matriz con el catálogo del ERP y lo pide una sola vez', async () => {
    const { result } = renderHook(() => usePermissionCatalog());
    expect(result.current.fromErp).toBe(false);   // mientras llega, la lista local
    await waitFor(() => expect(result.current.fromErp).toBe(true));
    expect(result.current.ids).toEqual(['pos']);
    expect(result.current.sections[0].section).toBe('Operación');

    const otra = renderHook(() => usePermissionCatalog());
    expect(otra.result.current.fromErp).toBe(true);
    expect(back.llamadas).toBe(1);
  });

  it('si el ERP falla se queda con la lista local y reintenta la próxima vez', async () => {
    back.falla = true;
    const { result } = renderHook(() => usePermissionCatalog());
    await waitFor(() => expect(back.llamadas).toBe(1));
    expect(result.current.sections).toBe(PERM_SECTIONS);

    back.falla = false;
    const otra = renderHook(() => usePermissionCatalog());
    await waitFor(() => expect(otra.result.current.fromErp).toBe(true));
    expect(back.llamadas).toBe(2);
  });
});
