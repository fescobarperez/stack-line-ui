import { useCallback } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useConsulta } from './useConsulta.js';

/** Una consulta por días en la que cada respuesta llega cuando la prueba quiere. */
function porDias(inicial) {
  const pendientes = {};
  const pedir = (dias) => new Promise((ok, mal) => { pendientes[dias] = { ok, mal }; });
  const hook = renderHook(({ dias }) => useConsulta(useCallback(() => pedir(dias), [dias]), 'vacío'), { initialProps: { dias: inicial } });
  const ver = () => [hook.result.current.data, hook.result.current.loading];
  return { pendientes, ver, cambiar: (dias) => hook.rerender({ dias }), actual: () => hook.result.current };
}

describe('useConsulta', () => {
  it('la respuesta del filtro anterior, si llega tarde, se descarta', async () => {
    const c = porDias(359);
    c.cambiar(25);
    await act(async () => c.pendientes[25].ok('mes'));
    expect(c.ver()).toEqual(['mes', false]);
    await act(async () => c.pendientes[359].ok('año'));
    expect(c.ver()).toEqual(['mes', false]);
  });

  it('si la anterior llega o falla primero, sigue cargando hasta que llega la suya', async () => {
    const c = porDias(359);
    c.cambiar(90);
    c.cambiar(25);
    await act(async () => c.pendientes[359].ok('año'));
    await act(async () => c.pendientes[90].mal(new Error('sin red')));
    expect([...c.ver(), c.actual().error]).toEqual(['vacío', true, null]);
    await act(async () => c.pendientes[25].ok('mes'));
    expect(c.ver()).toEqual(['mes', false]);
  });

  it('mientras carga conserva lo anterior; si falla, queda vacío con su error', async () => {
    const c = porDias(30);
    await act(async () => c.pendientes[30].ok('treinta'));
    c.cambiar(25);
    expect(c.ver()).toEqual(['treinta', true]);
    await act(async () => c.pendientes[25].mal(new Error('sin red')));
    expect([...c.ver(), c.actual().error.message]).toEqual(['vacío', false, 'sin red']);
  });
});
