import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';
import i18n from 'i18next';
import { practicaPos } from './posPractice.js';

const session = { user: { id: 5, name: 'Ana' }, company: { name: 'Tienda' } };
const VENTA = { paymentMethod: 'cash', clientId: null, discountTotal: 5, items: [{ productId: 7, quantity: 2, unitPrice: 65, discount: 13 }] };
let responde;
const post = (path, body) => responde({ path, method: 'POST', body });
const get = (path) => responde({ path, method: 'GET' });
const ticketDe = async (mas) => { post('/api/sales', { ...VENTA, ...mas }); return (await get('/api/sales/0/document')).ticket; };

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

  it('la factura de práctica se ve como la de verdad: con el cambio, y sin pasar por el ERP', async () => {
    post('/api/promotions/apply', { items: [{ productId: 7, name: 'Puerta <b>' }] });
    post('/api/sales', VENTA);
    const conCambio = (await get('/api/sales/0/document?cash=120')).html;
    ['<!doctype html>', 'PRÁCTICA', 'Puerta &lt;b&gt;', 'Q 117.00', '-Q 18.00', 'Q 120.00', 'Cambio</td><td>Q 8.00', 'sin certificación FEL']
      .forEach((x) => expect(conCambio).toContain(x));
    expect((await get('/api/sales/0/document')).html).not.toContain('Cambio');

    post('/api/sales', { ...VENTA, payments: [{ method: 'efectivo', amount: 100 }, { method: 'tarjeta', amount: 12, reference: '44' }] });
    const dividido = (await get('/api/sales/0/document?cash=200')).html;
    ['Pago: MIXTO</td><td>Q 112.00', 'Tarjeta · Ref. 44</td><td>Q 12.00', 'Efectivo recibido</td><td>Q 200.00', 'Cambio</td><td>Q 100.00'].forEach((x) => expect(dividido).toContain(x));
    expect(fetch.mock.calls.filter(([url]) => /\/api\/sales/.test(url))).toEqual([]);
  });

  it('el ticket va a nombre del cliente elegido, o del que se escribió', async () => {
    expect(await ticketDe({ clientId: 32 })).toMatchObject({ clientName: 'Marta', clientNit: '123-4' });
    const alCliente = () => fetch.mock.calls.filter(([url]) => /\/api\/clients\/32$/.test(url));
    expect(alCliente()).toHaveLength(1);
    const { id } = post('/api/clients', { name: 'Luis', nit: null });
    expect(await ticketDe({ clientId: id })).toMatchObject({ clientName: 'Luis', clientNit: 'CF' });
    expect(alCliente()).toHaveLength(1);
  });

  it('cada renglón dice en qué unidad salió', async () => {
    fetch.mockImplementation(async () => new Response(JSON.stringify({ content: [
      { id: 7, unit: 'Libra', saleUnits: [{ id: 3, name: 'Quintal' }] },
    ] }), { status: 200 }));
    const items = [{ productId: 7, saleUnitId: 3, quantity: 1, unitPrice: 590 }, { productId: 7, saleUnitId: null, quantity: 15, unitPrice: 6.5 }];
    expect((await ticketDe({ items })).lines.map((l) => l.unit)).toEqual(['Quintal', 'Libra']);
    // Y con los productos de ejemplo no se pregunta nada.
    fetch.mockClear();
    responde = practicaPos({ session, t: i18n.t.bind(i18n), conEjemplos: true });
    expect((await ticketDe({ items: [{ productId: 2, saleUnitId: 1, quantity: 1, unitPrice: 130 }] })).lines[0].unit).toBe('Caja');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('el turno es del que practica y no se consulta el NIT con el certificador', () => {
    expect(get('/api/cash-registers?size=20')).toEqual([expect.objectContaining({ id: 0, status: 'open', userId: 5 })]);
    expect(get('/api/fel/receptor?nit=123')).toEqual({ estado: 'SIN_CONSULTA' });
  });

  it('sin productos propios, la caja busca en los de ejemplo', () => {
    expect(get('/api/pos/products?q=caf')).toBeUndefined();
    responde = practicaPos({ session, t: i18n.t.bind(i18n), conEjemplos: true });
    const nombres = (path) => get(path).content.map((x) => x.name);
    expect(nombres('/api/pos/products?page=0&size=40')).toHaveLength(6);
    expect(nombres('/api/pos/products?q=caf%C3%A9')).toHaveLength(1);
    expect(nombres('/api/pos/products?categoryId=1')).toHaveLength(2);
    expect(nombres('/api/pos/products?ids=1&ids=4')).toHaveLength(2);
    expect(get('/api/pos/products?q=ej-2').content).toEqual([expect.objectContaining({ id: 2, sellStep: 1, exact: true })]);
  });

  it('vende como la empresa, pero sin frenarse por la existencia', async () => {
    fetch.mockImplementation(async () => new Response(JSON.stringify({ creditEnabled: true, creditRequiresLimit: true, stockPolicy: 'bloquear' }), { status: 200 }));
    expect(await get('/api/pos/options')).toEqual({ creditEnabled: true, creditRequiresLimit: true, stockPolicy: 'avisar' });
    fetch.mockRejectedValue(new Error('sin red'));
    expect(await get('/api/pos/options')).toEqual({ stockPolicy: 'avisar' });
  });

  it('al crédito, el ticket dice cuándo vencería', async () => {
    fetch.mockImplementation(async () => new Response(JSON.stringify({ name: 'Marta', nit: '123-4', dueDate: '2027-01-28' }), { status: 200 }));
    expect(await ticketDe({ clientId: 32, credit: true, paymentMethod: 'credito', payments: null }))
      .toMatchObject({ credit: true, paymentMethod: 'credito', onCredit: { dueDate: '2027-01-28', signature: true } });
    expect((await ticketDe()).onCredit).toBeNull();
  });

  it('lo que no conoce lo deja a client.js', () => {
    expect(get('/api/pos/products')).toBeUndefined();
    expect(post('/api/cash-registers', {})).toBeUndefined();
    expect(responde({ path: '/api/clients/32', method: 'DELETE' })).toBeUndefined();
  });
});
