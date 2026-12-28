import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';
import i18n from 'i18next';
import { practicaPos } from './posPractice.js';

const session = { user: { id: 5, name: 'Ana' }, company: { name: 'Tienda' } };
const VENTA = { paymentMethod: 'cash', clientId: null, discountTotal: 5, items: [{ productId: 7, quantity: 2, unitPrice: 65, discount: 13 }] };
let responde;
const post = (path, body) => responde({ path, method: 'POST', body });
const get = (path) => responde({ path, method: 'GET' });
const ticketDe = async (mas) => { post('/api/sales', { ...VENTA, ...mas }); return get('/api/sales/0/ticket'); };

describe('práctica del Punto de venta · qué contesta', () => {
  beforeEach(() => {
    responde = practicaPos({ session, t: i18n.t.bind(i18n), conEjemplos: false });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 32, name: 'Marta', nit: '123-4' }), { status: 200 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('el ticket cuadra con la venta y lleva los nombres del carrito', async () => {
    post('/api/promotions/apply', { items: [{ productId: 7, name: 'Puerta' }] });
    const ticket = await ticketDe();
    expect(ticket).toMatchObject({ docNumber: 'PRÁCTICA', cashier: 'Ana', clientName: 'Consumidor final', clientNit: 'CF', subtotal: 130, discountTotal: 18, total: 112, taxableBase: 100, tax: 12 });
    expect(ticket.lines).toEqual([expect.objectContaining({ description: 'Puerta', quantity: 2, total: 117 })]);
  });

  it('el ticket va a nombre del cliente elegido, o del que se escribió', async () => {
    expect(await ticketDe({ clientId: 32 })).toMatchObject({ clientName: 'Marta', clientNit: '123-4' });
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/clients\/32$/);
    const { id } = post('/api/clients', { name: 'Luis', nit: null });
    expect(await ticketDe({ clientId: id })).toMatchObject({ clientName: 'Luis', clientNit: 'CF' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('el turno es del que practica y no se consulta el NIT con el certificador', () => {
    expect(get('/api/cash-registers?size=20')).toEqual([expect.objectContaining({ id: 0, status: 'open', userId: 5 })]);
    expect(get('/api/fel/receptor?nit=123')).toEqual({ estado: 'SIN_CONSULTA' });
  });

  it('lo que no conoce lo deja a client.js', () => {
    expect(get('/api/products')).toBeUndefined();
    expect(post('/api/cash-registers', {})).toBeUndefined();
    expect(responde({ path: '/api/clients/32', method: 'DELETE' })).toBeUndefined();
  });
});
