// Para probar un recorrido guiado sobre su pantalla de verdad. Lo único
// simulado es la red: así se ve qué habría salido hacia el servidor.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { TOURS } from '../tours/index.js';
import { useTour } from '../tours/useTour.jsx';

const session = { user: { id: 5, name: 'Ana' }, company: { name: 'Tienda' } };
/** Todo lo que salió hacia el servidor desde `preparar`. */
const pedidos = [];
export const escrituras = () => pedidos.filter((p) => p.method !== 'GET');
export const lecturas = (ruta) => pedidos.filter((p) => p.method === 'GET' && p.ruta === ruta);
export const anotado = (id, status, lastStep = null) => ({ method: 'PUT', ruta: `/api/me/tours/${id}`, body: { version: TOURS[id].version, status, lastStep } });

/** En `beforeEach`. `contesta(ruta)`: lo que da el ERP a una lectura; una lista vacía si no dice. */
export async function preparar(contesta = () => undefined) {
  await i18n.changeLanguage('es');
  pedidos.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url, { method = 'GET', body } = {}) => {
    const ruta = String(url).split('?')[0];
    pedidos.push({ method, ruta, body: body ? JSON.parse(body) : null });
    if (method !== 'GET') return new Response(null, { status: 204 });
    const r = ruta === '/api/me/tours' ? { enabled: true, seen: [] } : contesta(ruta) ?? [];
    return new Response(JSON.stringify(r), { status: 200 });
  }));
  // jsdom no dibuja: sin medidas, nada «se vería».
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 100, right: 200, bottom: 140, width: 100, height: 40 });
}
/** En `afterEach`. */
export function limpiar() { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); }

function Pantalla({ route, Modulo, pushToast }) {
  const tour = useTour({ session, route, permitida: true, pushToast });
  return (
    <>
      <button type="button" onClick={tour.abrir}>Ayuda</button>
      <div key={tour.vuelta}>{tour.envolver(<Modulo pushToast={pushToast} />)}</div>
      {tour.recorrido}
    </>
  );
}
export const paso = (titulo) => screen.findByRole('dialog', { name: titulo }, { timeout: 3000 });
export const tarjeta = () => document.querySelector('.tour-card');
export const siguiente = () => fireEvent.click(within(tarjeta()).getByRole('button', { name: 'Siguiente' }));
export const anterior = () => fireEvent.click(within(tarjeta()).getByRole('button', { name: 'Anterior' }));
export const tocar = (marca) => fireEvent.click(document.querySelector(`[data-tour="${marca}"]`));
export const esperar = (ms) => act(() => new Promise((r) => { setTimeout(r, ms); }));

/** Abre la pantalla como quien entra por primera vez. */
export async function abrir(id, Modulo, modulos) {
  sessionStorage.setItem('maya_session', JSON.stringify({ ...session, enabledModules: modulos }));
  const pushToast = vi.fn();
  render(<MemoryRouter><ConfirmProvider><Pantalla route={id} Modulo={Modulo} pushToast={pushToast} /></ConfirmProvider></MemoryRouter>);
  await paso(i18n.t(...TOURS[id].bienvenida.titulo));
  await esperar(50);   // que carguen los datos de la pantalla
  return pushToast;
}
export async function empezar(id, Modulo, modulos) {
  const pushToast = await abrir(id, Modulo, modulos);
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
  return pushToast;
}
/** En qué paso va, por el título de la tarjeta. */
const actual = (id) => TOURS[id].pasos.find((x) => i18n.t(...x.titulo) === tarjeta()?.querySelector('h3')?.textContent);
/**
 * Avanza con «Siguiente» hasta el paso pedido, o hasta el final. Devuelve por
 * cuáles pasó, y comprueba que cada uno señala algo que está en la pantalla:
 * sin eso la tarjeta sale igual, sin luz.
 */
export async function hasta(id, meta) {
  const pasados = [];
  await waitFor(() => expect(actual(id)).toBeTruthy());
  for (;;) {
    const x = actual(id);
    pasados.push(x.id);
    expect(document.querySelector('.tour-light'), `${id} · ${x.id}`).not.toBeNull();
    if (x.hasta) expect(document.querySelector(`[data-tour="${x.hasta}"]`), `${id} · ${x.id} · ${x.hasta}`).not.toBeNull();
    if (x.id === meta) return pasados;
    // Los que esperan se cumplen con el primer toque y avanzan con el segundo.
    const pendiente = x.espera && document.querySelector('.tour-ask');
    siguiente();
    if (pendiente) {
      await waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
      siguiente();
    }
    await waitFor(() => expect(actual(id) ? actual(id).id !== x.id : document.querySelector('.tour-welcome')).toBeTruthy(), { timeout: 3000 });
    if (!actual(id)) return pasados;
  }
}

/**
 * Con solo «Siguiente» se llega al final, al servidor solo va que ya lo vio y
 * al cerrar no queda nada de ejemplo. Devuelve lo que se leyó de la empresa
 * durante la práctica.
 */
export async function completo(id, Modulo, modulos) {
  const pushToast = await abrir(id, Modulo, modulos);
  const antes = pedidos.length;
  fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
  expect(await hasta(id)).toEqual(TOURS[id].pasos.map((x) => x.id));
  await paso(i18n.t(...TOURS[id].final.titulo));
  const leidos = pedidos.slice(antes).filter((p) => p.method === 'GET').map((p) => p.ruta);
  expect(escrituras()).toEqual([anotado(id, 'completed')]);
  expect(pushToast).not.toHaveBeenCalledWith(expect.anything(), 'danger');
  fireEvent.click(screen.getByRole('button', { name: i18n.t(...TOURS[id].final.boton) }));
  await esperar(100);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText(/EJ-/)).not.toBeInTheDocument();
  return leidos;
}
