import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import POSModule from '../modules/POS.jsx';
import { useTour } from './useTour.jsx';

/**
 * El recorrido del Punto de venta sobre la pantalla de verdad. Lo único
 * simulado es la red: así se ve qué habría salido hacia el servidor.
 */
const session = { user: { id: 5, name: 'Ana' }, company: { name: 'Tienda' } };
const PRODUCTOS = [
  { id: 7, sku: 'P-7', name: 'Puerta', price: 65, categoryId: 1, categoryName: 'Madera', sellStep: 1, tracksStock: false },
  { id: 8, sku: 'P-8', name: 'Marco', price: 20, categoryId: 1, categoryName: 'Madera', sellStep: 1, tracksStock: false },
];
let servidor;
let pedidos;
const escrituras = () => pedidos.filter((p) => p.method !== 'GET');

function responder(ruta) {
  if (ruta === '/api/me/tours') return servidor.tours;
  if (ruta === '/api/pos/products') return { content: servidor.productos, totalSize: servidor.productos.length };
  if (ruta === '/api/categories') return servidor.productos.length ? [{ id: 1, name: 'Madera', status: 'active' }] : [];
  return [];
}

function Pantalla({ route = 'pos', permitida = true, pushToast }) {
  const tour = useTour({ session, route, permitida, pushToast });
  return (
    <>
      <button type="button" onClick={tour.abrir}>Ayuda</button>
      <div key={`${route}${tour.vuelta}`}>
        {route === 'pos' ? tour.envolver(<POSModule pushToast={pushToast} />) : <p>Otra pantalla</p>}
      </div>
      {tour.recorrido}
    </>
  );
}
const arbol = (props) => <MemoryRouter><ConfirmProvider><Pantalla {...props} /></ConfirmProvider></MemoryRouter>;
function montar(props = {}) {
  const pushToast = vi.fn();
  const r = render(arbol({ pushToast, ...props }));
  return { ...r, pushToast, cambiar: (mas) => r.rerender(arbol({ pushToast, ...props, ...mas })) };
}
const paso = (titulo) => screen.findByRole('dialog', { name: new RegExp(titulo) }, { timeout: 3000 });
const boton = (name) => screen.getByRole('button', { name });
const tocar = (name) => fireEvent.click(boton(name));
const esperar = (ms) => act(() => new Promise((r) => { setTimeout(r, ms); }));

async function empezar(props) {
  const m = montar(props);
  await paso('Soy Tino');
  tocar('Empezar');
  await paso('Busca o escanea');
  return m;
}
/** Avanza con «Siguiente» hasta el paso pedido. */
async function hasta(...titulos) {
  for (const titulo of titulos) { tocar('Siguiente'); await paso(titulo); }
}

describe('Recorrido del Punto de venta', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    servidor = { tours: { enabled: true, seen: [] }, productos: PRODUCTOS };
    pedidos = [];
    sessionStorage.setItem('maya_session', JSON.stringify(session));
    vi.stubGlobal('fetch', vi.fn(async (url, { method = 'GET', body } = {}) => {
      const ruta = String(url).split('?')[0];
      pedidos.push({ method, ruta, body: body ? JSON.parse(body) : null });
      if (method === 'PUT') return new Response(null, { status: 204 });
      return new Response(JSON.stringify(responder(ruta)), { status: 200 });
    }));
    // jsdom no dibuja: sin medidas, nada «se vería».
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 100, right: 200, bottom: 140, width: 100, height: 40 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

  it('con solo «Siguiente» llega al ticket sin que ninguna venta salga hacia el servidor', async () => {
    const { pushToast } = await empezar();
    expect(screen.getByText('Paso 1 de 10')).toBeInTheDocument();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad', 'nombre de quién', 'Aplica un descuento', 'Cobra la venta', 'Recibe el pago');
    tocar('Siguiente');   // pone el monto…
    expect(await screen.findByText('Q 35.00')).toBeInTheDocument();   // …y deja ver el cambio de Q 100
    await hasta('Confirma y entrega');
    tocar('Siguiente');
    await paso('ya sabes vender');
    expect(await screen.findByText('Puerta', { selector: '.ticket *' })).toBeInTheDocument();
    expect(screen.getAllByText('PRÁCTICA').length).toBeGreaterThan(0);
    expect(screen.getByText('Consumidor final', { selector: '.ticket *' })).toBeInTheDocument();

    expect(escrituras()).toEqual([{ method: 'PUT', ruta: '/api/me/tours/pos', body: { version: 2, status: 'completed', lastStep: null } }]);
    expect(pushToast).not.toHaveBeenCalledWith(expect.anything(), 'danger');

    // Al cerrar queda el POS de verdad, vacío, y no vuelve a salir.
    tocar('Empezar a vender');
    expect(await screen.findByText('Sin productos en el carrito')).toBeInTheDocument();
    expect(screen.queryByText(/de práctica/)).not.toBeInTheDocument();
    await esperar(100);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('enseña la etiqueta «100 ×» puesta, y la quita al seguir', async () => {
    await empezar();
    await hasta('Son muchos');
    expect(await screen.findByRole('button', { name: 'Quitar la cantidad 100' })).toBeInTheDocument();
    await hasta('O ve por categoría');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Quitar la cantidad 100' })).not.toBeInTheDocument());
    tocar('Anterior');
    await paso('Son muchos');
    tocar('Anterior');
    await paso('Busca o escanea');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Quitar la cantidad 100' })).not.toBeInTheDocument());
  });

  it('también avanza solo cuando la persona hace lo que se le pide', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto');
    expect(screen.getByText('Toca cualquier producto')).toBeInTheDocument();
    fireEvent.click(boton(/Marco/));
    await paso('Ajusta la cantidad');
  });

  it('«Anterior» regresa y no se salta el paso ya hecho', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad');
    tocar('Anterior');
    await paso('Agrega un producto');
    await esperar(400);
    expect(screen.getByRole('dialog', { name: /Agrega un producto/ })).toBeInTheDocument();
    expect(screen.queryByText('Toca cualquier producto')).not.toBeInTheDocument();
  });

  it('«Anterior» desde el pago cierra el cobro y lo vuelve a pedir', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad', 'nombre de quién', 'Aplica un descuento', 'Cobra la venta', 'Recibe el pago');
    tocar('Anterior');
    await paso('Cobra la venta');
    expect(await screen.findByText('Toca «Cobrar»')).toBeInTheDocument();
    await hasta('Recibe el pago');
  });

  it('si quita el producto a medio recorrido, vuelve al paso de agregarlo', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad');
    fireEvent.click(boton('Quitar'));
    await paso('Agrega un producto');
    expect(screen.getByText('Toca cualquier producto')).toBeInTheDocument();
  });

  it('mientras hay otra ventana abierta espera, y sigue al cerrarla', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad', 'nombre de quién');
    fireEvent.click(boton(/Cambiar/));
    await waitFor(() => expect(screen.queryByText('Paso 6 de 10')).not.toBeInTheDocument());
    fireEvent.click(document.querySelector('.modal-overlay'));
    await paso('nombre de quién');
  });

  it('«Omitir» lo quita todo, anota en qué paso y deja la venta de verdad', async () => {
    await empezar();
    await hasta('Son muchos', 'O ve por categoría', 'Agrega un producto', 'Ajusta la cantidad');
    tocar('Omitir');
    expect(await screen.findByText('Sin productos en el carrito')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(escrituras()).toEqual([{ method: 'PUT', ruta: '/api/me/tours/pos', body: { version: 2, status: 'skipped', lastStep: 'cantidad' } }]);
  });

  it('se maneja con el teclado, menos mientras se escribe', async () => {
    await empezar();
    const buscador = screen.getByRole('textbox', { name: /Busca un producto/ });
    fireEvent.keyDown(buscador, { key: 'ArrowRight' });
    await esperar(100);
    expect(screen.getByText('Paso 1 de 10')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    await paso('Son muchos');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    await paso('Busca o escanea');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('una empresa sin productos practica con ejemplos, y se van al terminar', async () => {
    servidor.productos = [];
    montar();
    await paso('Soy Tino');
    expect(await screen.findByText('Ningún producto coincide')).toBeInTheDocument();
    tocar('Empezar');
    await paso('Busca o escanea');
    expect(await screen.findByText('Café molido')).toBeInTheDocument();
    tocar('Omitir');
    await waitFor(() => expect(screen.queryByText('Café molido')).not.toBeInTheDocument());
  });

  it('no sale solo si ya lo vio, si la empresa lo apagó o si el ERP no contesta; la ayuda sí lo abre', async () => {
    for (const tours of [{ enabled: true, seen: [{ tour: 'pos', version: 2, status: 'previous' }] }, { enabled: false, seen: [] }, null]) {
      servidor.tours = tours;
      montar();
      await esperar(80);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      tocar('Ayuda');
      await paso('Soy Tino');
      cleanup();
    }
  });

  it('vuelve a salir si el recorrido cambió de versión', async () => {
    servidor.tours = { enabled: true, seen: [{ tour: 'pos', version: 0, status: 'completed' }] };
    montar();
    await paso('Soy Tino');
  });

  it('con una venta a medias la ayuda no la borra: pide terminarla', async () => {
    servidor.tours = { enabled: false, seen: [] };
    const { pushToast } = montar();
    fireEvent.click(await screen.findByRole('button', { name: /Puerta/ }));
    tocar('Ayuda');
    expect(pushToast).toHaveBeenCalledWith('Termina o vacía la venta actual antes de ver el recorrido.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Sin productos en el carrito')).not.toBeInTheDocument();
  });

  it('si se va a otra pantalla se cierra, la práctica se apaga y no queda anotado', async () => {
    const { cambiar, pushToast } = await empezar();
    cambiar({ route: 'sin-recorrido' });
    expect(await screen.findByText('Otra pantalla')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(escrituras()).toEqual([]);
    tocar('Ayuda');
    expect(pushToast).toHaveBeenCalledWith('Esta pantalla todavía no tiene un recorrido guiado.');
    const { enPractica } = await import('../api/client.js');
    expect(enPractica()).toBe(false);
  });

  it('no se ofrece a quien no puede ver la pantalla', async () => {
    montar({ permitida: false });
    await esperar(80);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pedidos.some((p) => p.ruta === '/api/me/tours')).toBe(false);
  });
});
