import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';
import { api, enPractica, iniciarPractica } from './client.js';

/** El freno de los recorridos guiados: practicando no se guarda nada, pase lo que pase. */
const json = (v) => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
let apagar;

describe('client · práctica', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => json({ real: true }))); });
  afterEach(() => { apagar?.(); vi.unstubAllGlobals(); });

  it('ninguna escritura sale a la red: o la contesta la práctica o se rechaza', async () => {
    apagar = iniciarPractica(({ path }) => (path === '/api/sales' ? { id: 0 } : undefined));
    await expect(api.post('/api/sales', { total: 5 })).resolves.toEqual({ id: 0 });
    for (const escribir of [api.post, api.put, api.patch]) {
      await expect(escribir('/api/lo-que-sea', {})).rejects.toThrow('Estás practicando: esto no se guarda.');
    }
    await expect(api.del('/api/products/1')).rejects.toThrow('Estás practicando');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('las lecturas que la práctica no contesta sí van al servidor', async () => {
    apagar = iniciarPractica(() => undefined);
    await expect(api.get('/api/products')).resolves.toEqual({ real: true });
  });

  it('una lectura que termina después de la práctica corta lo que venía detrás', async () => {
    let responder;
    fetch.mockImplementation(() => new Promise((r) => { responder = () => r(json([])); }));
    apagar = iniciarPractica(() => undefined);
    const cobro = (async () => { await api.get('/api/clients'); return api.post('/api/sales', {}); })();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    apagar();
    responder();
    await expect(cobro).rejects.toThrow('Estás practicando');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('anotar que ya vio el recorrido sí se guarda', async () => {
    apagar = iniciarPractica(() => undefined);
    await api.put('/api/me/tours/pos', {}, { fueraDePractica: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('al apagarla todo vuelve al servidor, y apagar una vieja no apaga la nueva', async () => {
    const vieja = iniciarPractica(() => ({ de: 'vieja' }));
    apagar = iniciarPractica(() => ({ de: 'nueva' }));
    vieja();
    expect(enPractica()).toBe(true);
    await expect(api.get('/api/x')).resolves.toEqual({ de: 'nueva' });
    apagar();
    expect(enPractica()).toBe(false);
    await expect(api.post('/api/sales', {})).resolves.toEqual({ real: true });
  });
});
