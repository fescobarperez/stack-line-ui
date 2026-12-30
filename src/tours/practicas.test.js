import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';
import i18n from 'i18next';
import { cuentasFueraDelArbol } from '../lib/accountTree.js';
import { addDays, gtDate, gtTime, toInstant, todayGt } from '../lib/agenda.js';
import { grandTotal, initialForm, payload } from '../lib/cajaClinica.js';
import { hoyISO } from '../lib/fechas.js';
import { indicadores, unirVentasYFel } from '../lib/billing.js';
import { textoRevision } from '../lib/periods.js';
import { calcPayroll } from '../lib/planilla.js';
import { TOURS } from './index.js';

const session = { user: { id: 5, name: 'Ana' }, company: { name: 'Tienda' } };
let logra;
/** Cómo contesta la práctica de una pantalla. */
const practica = (id, conEjemplos = false) => {
  const responde = TOURS[id].practica({ session, t: i18n.t.bind(i18n), conEjemplos, logra });
  return (method, path, body) => responde({ method, path, body });
};
const redondo = (n) => Math.round(n * 100) / 100;
const suma = (filas, k) => redondo(filas.reduce((s, f) => s + f[k], 0));

describe('qué contestan las prácticas', () => {
  beforeEach(() => { logra = vi.fn(); });

  it('lo que no conocen lo dejan a client.js, que rechaza las escrituras', () => {
    for (const id of Object.keys(TOURS)) {
      const pide = practica(id, true);
      expect(pide('GET', '/api/otra-cosa')).toBeUndefined();
      expect(pide('POST', '/api/otra-cosa', {})).toBeUndefined();
      expect(pide('DELETE', '/api/sales/1')).toBeUndefined();
    }
  });

  it('nunca contestan por un registro de verdad: sus id son negativos', () => {
    const b = practica('billing');
    expect(b('GET', '/api/sales?page=0').content.every((v) => v.id < 0)).toBe(true);
    expect(b('GET', '/api/fel/documents').content.every((d) => d.id < 0)).toBe(true);
    expect(b('POST', '/api/sales/4/void', { reason: 'Error de precio' })).toBeUndefined();
    expect(practica('returns')('GET', '/api/credit-notes').content.every((n) => n.id < 0)).toBe(true);
    const c = practica('cash');
    expect(c('GET', '/api/cash-registers').every((x) => x.id < 0)).toBe(true);
    expect(c('PUT', '/api/cash-registers/1/close', { closingAmount: 1 })).toBeUndefined();
    expect(logra).not.toHaveBeenCalled();
  });

  describe('Dashboard', () => {
    it('solo contesta si la empresa no tiene ventas', () => {
      expect(practica('dashboard', false)('GET', '/api/dashboard?days=14')).toBeUndefined();
    });

    it('las cifras de ejemplo cuadran entre sí en cualquier período', () => {
      for (const dias of [1, 7, 14, 30]) {
        const d = practica('dashboard', true)('GET', `/api/dashboard?days=${dias}`);
        const total = suma(d.salesTrend, 'total');
        expect(d.salesTrend).toHaveLength(dias);
        expect(d.salesTrend.at(-1).date).toBe(hoyISO());
        expect(suma(d.salesByCategory, 'total')).toBe(total);
        expect(suma(d.paymentSales, 'total')).toBe(total);
        expect(suma(d.topProducts, 'total')).toBeLessThan(total);
        expect(d.lowStock.every((p) => p.stock < p.minStock)).toBe(true);
      }
    });
  });

  describe('Facturación', () => {
    const cifras = (b) => indicadores(unirVentasYFel(b('GET', '/api/sales').content, b('GET', '/api/fel/documents').content));

    it('anular saca la venta de lo facturado y anula su DTE', () => {
      const b = practica('billing');
      const antes = cifras(b);
      expect(antes).toMatchObject({ vigentes: 4, conFel: 2, sinFel: 1, rechazadas: 1, anuladas: 0 });
      b('POST', '/api/sales/-3/void', { reason: 'Error de precio' });
      expect(logra).toHaveBeenCalledWith('anulada');
      expect(cifras(b)).toMatchObject({ vigentes: 3, conFel: 1, anuladas: 1, montoAnulado: 66, facturado: antes.facturado - 66 });
      const { ticket, html } = b('GET', '/api/sales/-3/document');
      expect(ticket).toMatchObject({ status: 'cancelled', voidReason: 'Error de precio' });
      expect(html).toMatch(/ANULADA[^]*Motivo: Error de precio/);
    });

    it('el ticket cuadra con la venta, y no tiene PDF', () => {
      const b = practica('billing');
      for (const v of b('GET', '/api/sales').content) {
        const { ticket } = b('GET', `/api/sales/${v.id}/document`);
        expect(ticket).toMatchObject({ docNumber: v.docNumber, total: v.total, tax: v.tax, companyName: 'Tienda' });
        expect(suma(ticket.lines, 'total')).toBe(v.total);
      }
      expect(() => b('GET', '/api/sales/-4/ticket.pdf')).toThrow('la venta es de práctica.');
    });

    it('la que no tiene DTE se puede certificar', () => {
      const b = practica('billing');
      b('POST', '/api/fel/certify', { saleId: -1 });
      expect(cifras(b)).toMatchObject({ conFel: 3, sinFel: 0 });
    });

    it('la rechazada se corrige y se reenvía, y al anularla no queda factura', () => {
      const b = practica('billing');
      const rechazada = b('GET', '/api/fel/documents').content.find((d) => d.status === 'rechazado');
      expect(rechazada.lastError).toBe('El NIT del receptor está inactivo.');
      expect(b('POST', `/api/fel/documents/${rechazada.id}/retry`, { receptorNit: 'CF' })).toMatchObject({ status: 'autorizado', receptorNit: 'CF' });
      expect(cifras(b)).toMatchObject({ conFel: 3, rechazadas: 0 });
      expect(b('POST', '/api/fel/documents/7/retry', {})).toBeUndefined();

      const otra = practica('billing');
      otra('POST', '/api/sales/-2/void', { reason: 'Error de precio' });
      expect(otra('GET', '/api/fel/documents').content.find((d) => d.saleId === -2).status).toBe('descartado');
    });
  });

  it('Devoluciones: la nota lleva lo que se devolvió, al precio de la venta', () => {
    const r = practica('returns');
    const nota = r('POST', '/api/credit-notes', { saleId: -1, noteType: 'devolucion', reason: 'Dañado', refundMethod: 'efectivo', items: [{ saleItemId: 1, quantity: 1 }] });
    expect(nota).toMatchObject({ docNumber: 'EJ-NC-2', ticketRef: 'EJ-104', total: 65, tax: 6.96, items: [{ quantity: 1, unitPrice: 65, lineTotal: 65 }] });
    expect(logra).toHaveBeenCalledWith('emitida');
    expect(r('GET', '/api/credit-notes').content[0]).toBe(nota);
    expect(r('POST', '/api/credit-notes', { noteType: 'descuento', reason: 'Demora', amount: 10 })).toMatchObject({ total: 10, items: [] });
  });

  it('Caja: el corte compara lo contado con el fondo más lo vendido en efectivo', () => {
    const c = practica('cash');
    expect(c('GET', '/api/cash-points')).toEqual([expect.objectContaining({ openSessionId: null })]);
    const turno = c('POST', '/api/cash-registers/open', { cashPointId: -1, openingAmount: 300 });
    expect(c('POST', '/api/cash-registers/open', { cashPointId: -1, openingAmount: 300 })).toBe(turno);
    expect(redondo(turno.salesCash + turno.salesCard)).toBe(turno.salesTotal);
    expect(c('GET', '/api/cash-points')[0].openSessionId).toBe(turno.id);
    const detalle = c('GET', `/api/cash-registers/${turno.id}/detail`);
    expect(detalle).toMatchObject({ expectedCash: 625, ticketCount: 5 });
    expect(suma(detalle.lastSales, 'total')).toBe(turno.salesTotal);
    expect(c('PUT', `/api/cash-registers/${turno.id}/close`, { closingAmount: 630 })).toMatchObject({ status: 'closed', difference: 5 });
    expect(logra.mock.calls.flat()).toEqual(['abierto', 'cerrado']);
    // El corte de ejemplo de ayer también cuadra.
    const ayer = c('GET', '/api/cash-registers').at(-1);
    expect(ayer.closingAmount - ayer.openingAmount - ayer.salesCash).toBe(ayer.difference);
  });

  describe('Inventario', () => {
    const lista = (r) => (Array.isArray(r) ? r : r.content);
    /** Cuánto hay de un producto en una sucursal. */
    const hay = (b, producto, sucursal) => b('GET', '/api/stock').filter((r) => r.productId === producto && r.branchId === sucursal).reduce((s, r) => s + r.quantity, 0);

    it('todo lo que enseñan es de ejemplo: ningún id es de un registro de verdad', () => {
      const propias = {
        inventory: ['/api/stock/movements', '/api/stock/lots', '/api/stock/alerts'], rawmaterials: [], variants: ['/api/product-variants'],
        stockcount: ['/api/stock-counts'], uom: ['/api/uom/units'], purchases: ['/api/purchase-orders'], transfers: ['/api/transfers'],
      };
      for (const [id, rutas] of Object.entries(propias)) {
        const b = practica(id);
        for (const ruta of ['/api/products', '/api/stock', '/api/categories', '/api/branches', '/api/suppliers?page=0', ...rutas]) {
          const r = b('GET', ruta);
          const filas = r.items ?? lista(r);
          expect(filas.length, `${id} ${ruta}`).toBeGreaterThan(0);
          expect(filas.every((f) => (f.id ?? f.lotId ?? f.productId) < 0), `${id} ${ruta}`).toBe(true);
        }
        expect(b('PUT', '/api/products/7', { name: 'x' })).toBeUndefined();
        expect(b('POST', '/api/transfers/7/dispatch')).toBeUndefined();
        expect(b('POST', '/api/purchase-orders/7/receive', {})).toBeUndefined();
        expect(b('POST', '/api/stock-counts/7/close')).toBeUndefined();
      }
      expect(logra).not.toHaveBeenCalled();
    });

    it('la búsqueda de productos encuentra sin tildes, y lo que está por revisar sale vacío', () => {
      const b = practica('inventory');
      expect(b('GET', '/api/products?search=cafe').content).toHaveLength(1);
      expect(b('GET', '/api/products?review=pending').content).toEqual([]);
    });

    it('el ajuste cambia las existencias y las alertas, y no saca más de lo que hay', () => {
      const b = practica('inventory');
      const bajos = () => b('GET', '/api/stock/alerts').summary.below_min;
      expect(bajos()).toBe(1);
      b('POST', '/api/stock/adjustments', { productId: -3, branchId: -1, quantity: 10 });
      expect(hay(b, -3, -1)).toBe(14);
      expect(bajos()).toBe(0);
      expect(b('GET', '/api/stock/movements').content[0]).toMatchObject({ movementType: 'adjustment', quantity: 10, productId: -3, sku: 'EJ-3' });
      expect(() => b('POST', '/api/stock/adjustments', { productId: -3, branchId: -1, quantity: -15 })).toThrow('No hay tantas existencias de Aceite vegetal en Central.');
      expect(hay(b, -3, -1)).toBe(14);
    });

    it('un material tiene un solo proveedor preferido', () => {
      const b = practica('rawmaterials');
      b('POST', '/api/products/-3/suppliers', { supplierId: -1, unitCost: 26, preferred: true });
      const { suppliers } = b('GET', '/api/products').content.find((p) => p.id === -3);
      expect(suppliers.map((s) => [s.supplierName, s.unitCost, s.preferred])).toEqual([['Mayoreo del Sur', 28, false], ['Distribuidora Maya', 26, true]]);
      b('PUT', '/api/products/-3/category', { categoryId: null });
      expect(b('GET', '/api/products').content.find((p) => p.id === -3)).toMatchObject({ categoryId: null, categoryName: null });
    });

    it('el conteo deja las existencias como se contaron, una sola vez', () => {
      const b = practica('stockcount');
      const { items } = b('POST', '/api/stock-counts', { branchId: -1, responsible: 'Ana', categoryId: -2 });
      expect(items.map((i) => [i.productName, i.systemQty])).toEqual([['Agua pura', 60], ['Jugo de naranja', 18]]);
      const lines = items.map((i) => ({ itemId: i.id, countedQty: i.systemQty - 3, lineNotes: '' }));
      expect(b('PUT', '/api/stock-counts/-2/counts', { lines, status: 'review' })).toMatchObject({ status: 'review', discrepancies: 2, adjustedQty: 6 });
      expect(hay(b, -4, -1)).toBe(60);   // en revisión todavía no cambia nada
      b('POST', '/api/stock-counts/-2/close');
      b('POST', '/api/stock-counts/-2/close');
      expect([hay(b, -4, -1), hay(b, -5, -1)]).toEqual([57, 15]);
    });

    it('la compra entra al recibirla, por partes y nunca de más', () => {
      const b = practica('purchases');
      const po = b('POST', '/api/purchase-orders', { supplierId: -1, branchId: -2, items: [{ productId: -1, qtyOrdered: 10, unitCost: 42 }] });
      expect(po).toMatchObject({ status: 'pending', total: 420, supplierName: 'Distribuidora Maya', branchName: 'Norte' });
      expect(hay(b, -1, -2)).toBe(12);
      const recibir = (quantity) => b('POST', `/api/purchase-orders/${po.id}/receive`, { items: [{ itemId: po.items[0].id, quantity }] });
      expect(recibir(4)).toMatchObject({ status: 'partial', items: [{ qtyReceived: 4 }] });
      expect(recibir(99)).toMatchObject({ status: 'received', items: [{ qtyReceived: 10 }] });
      expect(hay(b, -1, -2)).toBe(22);
    });

    it('el traslado sale de una sucursal al despachar y entra a la otra al recibir, sin repetirse', () => {
      const b = practica('transfers');
      const { id } = b('POST', '/api/transfers', { fromBranchId: -1, toBranchId: -2, items: [{ productId: -1, quantity: 5 }] });
      const donde = () => [hay(b, -1, -1), hay(b, -1, -2)];
      expect(donde()).toEqual([24, 12]);
      b('POST', `/api/transfers/${id}/dispatch`);
      b('POST', `/api/transfers/${id}/dispatch`);
      expect(donde()).toEqual([19, 12]);
      b('POST', `/api/transfers/${id}/receive`);
      b('POST', `/api/transfers/${id}/receive`);
      expect(donde()).toEqual([19, 17]);
    });

    it('la unidad de compra se cambia en la tienda de ejemplo, no en un producto de verdad', () => {
      const b = practica('uom');
      const agua = () => b('GET', '/api/products').content.find((p) => p.id === -4);
      expect(agua()).toMatchObject({ purchaseUnit: 'Caja', purchaseFactor: 24 });
      b('PUT', '/api/uom/products/-4', { purchaseUnit: null, purchaseFactor: 1 });
      expect(agua()).toMatchObject({ purchaseUnit: null, purchaseFactor: 1 });
      expect(b('PUT', '/api/uom/products/7', { purchaseUnit: 'Caja', purchaseFactor: 2 })).toBeUndefined();
    });

    it('dos toques seguidos no crean dos', () => {
      const dosVeces = [
        ['inventory', '/api/products', { sku: 'X', name: 'X' }],
        ['variants', '/api/product-variants', { productId: -1, sku: 'X' }],
        ['stockcount', '/api/stock-counts', { branchId: -1 }],
        ['uom', '/api/uom/units', { code: 'QQ' }],
        ['purchases', '/api/purchase-orders', { branchId: -1, items: [] }],
        ['transfers', '/api/transfers', { fromBranchId: -1, toBranchId: -2, items: [] }],
      ];
      for (const [id, ruta, datos] of dosVeces) {
        const b = practica(id);
        const antes = lista(b('GET', ruta)).length;
        b('POST', ruta, datos);
        b('POST', ruta, datos);
        expect(lista(b('GET', ruta)), id).toHaveLength(antes + 1);
      }
    });
  });

  describe('Análisis', () => {
    const filas = (r) => (Array.isArray(r) ? r : r.content);

    it('todo lo que enseñan es de ejemplo: ningún id es de un registro de verdad', () => {
      const rutas = {
        reports: ['/api/purchase-orders?page=0', '/api/suppliers?page=0'], quotes: ['/api/projects', '/api/quotes?partyType=client'],
        projects: ['/api/projects', '/api/clients', '/api/products?itemType=raw_material', '/api/suppliers'], promotions: ['/api/promotions', '/api/branches', '/api/categories'],
        pricelists: ['/api/price-lists', '/api/price-lists/-1/prices?page=0', '/api/products?size=1'],
      };
      for (const [id, suyas] of Object.entries(rutas)) {
        const b = practica(id, true);
        for (const ruta of suyas) {
          expect(filas(b('GET', ruta)).length, `${id} ${ruta}`).toBeGreaterThan(0);
          expect(filas(b('GET', ruta)).every((f) => f.id < 0), `${id} ${ruta}`).toBe(true);
        }
        expect(b('PUT', '/api/quotes/7/status', { status: 'enviada' })).toBeUndefined();
        expect(b('POST', '/api/projects/7/quotes', { lines: [] })).toBeUndefined();
        expect(b('PUT', '/api/promotions/7', { status: 'paused' })).toBeUndefined();
        expect(b('PUT', '/api/price-lists/7', { name: 'x' })).toBeUndefined();
        expect(b('PUT', '/api/price-lists/7/prices', { productId: -1, price: 1 })).toBeUndefined();
      }
      expect(logra).not.toHaveBeenCalled();
    });

    describe('Reportería', () => {
      it('con ventas de verdad no contesta nada', () => {
        expect(practica('reports', false)('GET', '/api/reports/sales?days=30')).toBeUndefined();
      });

      it('cada reporte suma lo mismo en cualquier período', () => {
        for (const dias of [1, 7, 30, 366]) {
          const r = practica('reports', true)('GET', `/api/reports/sales?days=${dias}`);
          for (const parte of [r.trend, r.byBranch, r.byPayment, r.salesBook, r.salesDetail]) expect(suma(parte, 'total'), `${dias} días`).toBe(r.totalSales);
          for (const parte of [r.trend, r.byBranch, r.salesBook]) expect(suma(parte, 'tickets')).toBe(r.totalTickets);
          expect(suma(r.byCategory, 'sales')).toBe(r.totalSales);
          expect(r.byCategory.every((c) => redondo(c.cost + c.profit) === c.sales)).toBe(true);
          expect(suma(r.salesBook, 'iva')).toBe(suma(r.salesDetail, 'tax'));
          expect(r.salesDetail.every((v) => v.total > 0 && redondo(v.subtotal + v.tax) === v.total)).toBe(true);
        }
      });

      it('los proyectos también: lo gastado, los tramos y lo cobrado al final', () => {
        const r = practica('reports', true)('GET', '/api/reports/project-profitability?limit=5&orderBy=amount&status=closed');
        expect(suma(r.best, 'margin')).toBe(r.totalMargin);
        expect(suma(r.composition, 'amount')).toBe(suma(r.best, 'executed'));
        expect(suma(r.distribution, 'count')).toBe(r.evaluated);
        expect(r.cashflow.at(-1)).toMatchObject({ collected: suma(r.best, 'contracted'), spent: suma(r.best, 'executed') });
      });
    });

    describe('Cotizaciones y Proyectos', () => {
      const LINEA = { description: '', sourceGroupId: -2, sellPrice: 555, materialIds: [-4, -5] };
      const cotizar = (b) => b('POST', '/api/projects/-3/quotes', { quoteDate: hoyISO(), validUntil: hoyISO(), lines: [LINEA], profitCalcType: 'percent', profitValue: '25' }).quoteId;

      it('el total de la lista, el del resumen y el del plan son el mismo', () => {
        const b = practica('quotes');
        cotizar(b);
        for (const q of b('GET', '/api/quotes?partyType=client').content) {
          const resumen = b('GET', `/api/quotes/${q.id}/charges`);
          expect(resumen).toMatchObject({ total: q.total, tax: q.tax, adjustedBase: q.subtotal });
          expect(redondo(resumen.operatingCost + resumen.profitAmount + resumen.tax)).toBe(q.total);
          expect(b('GET', `/api/quotes/${q.id}/plan`).quoteTotal).toBe(q.total);
          expect(suma(q.items, 'unitPrice')).toBe(resumen.materialsCost);
        }
        // Las que ya salieron del borrador llevan su plan completo: sin él no se podrían haber enviado.
        expect(b('GET', '/api/quotes/-1/plan')).toMatchObject({ balanced: true, collected: 7945, pending: 7945 });
        expect(b('GET', '/api/quotes/-2/plan').balanced).toBe(true);
      });

      it('las cuotas suman exacto y vencen cada mes, aunque se empiece el 31', () => {
        const b = practica('quotes');
        const id = cotizar(b);
        const plan = b('POST', `/api/quotes/${id}/plan/generate`, { installments: 3, frequency: 'mensual', startDate: '2027-01-31', advanceCalcType: 'percent', advanceValue: 20 });
        expect(plan).toMatchObject({ balanced: true, remaining: 0, planTotal: 777 });
        expect(plan.terms.map((x) => [x.amount, x.dueDate])).toEqual([[155.4, '2027-01-31'], [207.2, '2027-02-28'], [207.2, '2027-03-31'], [207.2, '2027-04-30']]);
        expect(b('DELETE', `/api/quotes/${id}/plan/terms/${plan.terms[0].id}`)).toMatchObject({ balanced: false, remaining: 155.4 });
        expect(() => b('POST', `/api/quotes/${id}/plan/generate`, { installments: 1, frequency: 'mensual', advanceCalcType: 'percent', advanceValue: 100 })).toThrow('El anticipo no puede cubrir');
      });

      it('lo que ya va en una cotización no se cotiza dos veces', () => {
        const b = practica('quotes');
        const id = cotizar(b);
        const pintura = b('GET', '/api/projects/-3/materials').groups.find((g) => g.id === -2);
        expect(pintura.materials.every((m) => m.quoteId === id && m.quoteDocNumber === 'EJ-COT-3')).toBe(true);
        expect(logra).toHaveBeenCalledWith('cotizada');
      });

      it('aprobarla abre su proyecto y cuenta como contratado', () => {
        const b = practica('projects');
        const id = cotizar(b);
        expect(b('GET', '/api/projects/-3')).toMatchObject({ status: 'draft', contracted: 0, margin: 0, quoteCount: 1 });
        b('PUT', `/api/quotes/${id}/status`, { status: 'aprobada' });
        expect(b('GET', '/api/projects/-3')).toMatchObject({ status: 'open', contracted: 777, margin: 777 });
      });

      it('el proyecto en marcha cuadra: contratado, gastado, margen y lo que falta', () => {
        const p = practica('projects')('GET', '/api/projects/-1');
        expect(p).toMatchObject({ contracted: 15890, executed: 9550, margin: 6340, marginPct: 39.9, projectedMargin: 2540, collected: 7945, pendingToInvoice: 7945, pendingToCollect: 7945 });
        expect(redondo(suma(p.costs, 'amount') + suma(p.quotes[0].charges, 'computedAmount'))).toBe(p.executed);
      });
    });

    it.each([
      ['quotes', '/api/projects/-3/quotes', { quoteDate: null, validUntil: null, lines: [{ sellPrice: 5, materialIds: [-4] }], profitCalcType: 'fixed', profitValue: 0 }, '/api/quotes'],
      ['projects', '/api/projects', { name: 'Oficina', clientId: -1 }, '/api/projects'],
      ['projects', '/api/projects/-3/materials', { productId: -5, quantityPlanned: 1 }, '/api/projects/-3/materials'],
      ['promotions', '/api/promotions', { name: 'Aniversario', promoType: 'pct_desc', value: 15 }, '/api/promotions'],
      ['pricelists', '/api/price-lists', { name: 'Contratista', percentOff: 8 }, '/api/price-lists'],
    ])('%s: dos toques seguidos no crean dos (%s)', (id, ruta, datos, lista) => {
      const b = practica(id);
      const cuantos = () => { const r = b('GET', lista); return r.materialCount ?? filas(r).length; };
      const antes = cuantos();
      const uno = b('POST', ruta, datos);
      expect(b('POST', ruta, datos)).toEqual(uno);
      expect(cuantos()).toBe(antes + 1);
    });

    it('Promociones: pausarla la quita de las activas sin borrarla', () => {
      const b = practica('promotions');
      expect(b('GET', '/api/products?search=caf&size=20').content.map((p) => p.name)).toEqual(['Café molido']);
      expect(b('POST', '/api/promotions', { name: 'La otra semana', promoType: 'pct_desc', value: 5, status: 'active', dateStart: '2999-01-01' }).status).toBe('scheduled');
      expect(b('PUT', '/api/promotions/-1', { name: 'x', status: 'paused' })).toMatchObject({ id: -1, status: 'paused', uses: 164 });
      expect(logra).toHaveBeenCalledWith('promoPausada');
      expect(b('GET', '/api/promotions')).toHaveLength(3);
    });
  });

  describe('CRM', () => {
    const aging = (b) => b('GET', '/api/receivables/aging');
    const saldo = (b, id) => b('GET', '/api/clients').content.find((c) => c.id === id).balance;

    it('nada de lo que dan lleva un id de verdad, ni aceptan uno', () => {
      const LISTAS = {
        clients: ['/api/clients', '/api/leads', '/api/payments'], cxc: ['/api/payments'],
        loyalty: ['/api/loyalty/accounts', '/api/loyalty/movements'], cxp: ['/api/purchase-invoices', '/api/supplier-payments', '/api/suppliers'],
      };
      for (const [id, rutas] of Object.entries(LISTAS)) {
        for (const ruta of rutas) {
          const r = practica(id)('GET', `${ruta}?page=0&size=20`);
          const filas = r.content ?? r;
          expect(filas.length, ruta).toBeGreaterThan(0);
          expect(filas.every((f) => f.id < 0), ruta).toBe(true);
        }
      }
      expect(practica('clients')('PUT', '/api/clients/7', { name: 'x' })).toBeUndefined();
      expect(practica('clients')('PATCH', '/api/leads/3/status', { status: 'convertido' })).toBeUndefined();
      expect(practica('cxc')('POST', '/api/payments', { clientId: 7, amount: 5 })).toBeUndefined();
      expect(practica('cxc')('POST', '/api/payments/4/printed')).toBeUndefined();
      expect(practica('loyalty')('POST', '/api/loyalty/accounts/1/movements', { points: 5 })).toBeUndefined();
      expect(practica('cxp')('POST', '/api/supplier-payments', { supplierId: -1, purchaseInvoiceId: 7, amount: 5 })).toBeUndefined();
      expect(logra).not.toHaveBeenCalled();
    });

    it('lo que se debe cuadra por documento, por antigüedad y por cliente', () => {
      const b = practica('cxc');
      const a = aging(b);
      expect(a.totalReceivable).toBe(5530);
      expect(suma(a.invoices, 'outstanding')).toBe(a.totalReceivable);
      expect(suma(a.summary, 'total')).toBe(a.totalReceivable);
      expect(suma(a.byClient, 'total')).toBe(a.netReceivable);
      expect(suma(b('GET', '/api/clients').content, 'balance')).toBe(a.netReceivable);
      expect(a.invoices.map((d) => [d.docNumber, d.daysOverdue, d.bucket])).toEqual([
        ['EJ-171', 85, '61-90'], ['EJ-187', 45, '31-60'], ['EJ-198', 15, '1-30'], ['EJ-204', -20, 'current'],
      ]);
      expect(a.criticalCount).toBe(1);
      expect(a.overdue).toBe(4280);
    });

    it('un cobro baja el documento, y lo que paga de más le queda a favor', () => {
      const b = practica('cxc');
      const cobro = { clientId: -1, saleId: -4, amount: 200, method: 'efectivo', reference: null, paymentDate: hoyISO() };
      const uno = b('POST', '/api/payments', cobro);
      expect(b('POST', '/api/payments', cobro)).toEqual(uno);   // dos toques seguidos no cobran dos veces
      expect(aging(b).invoices.find((d) => d.saleId === -4)).toMatchObject({ paid: 560, outstanding: 300 });
      b('POST', '/api/payments', { ...cobro, amount: 350 });
      const a = aging(b);
      expect(a.invoices.some((d) => d.saleId === -4)).toBe(false);
      expect(a.byClient.find((c) => c.clientId === -1)).toMatchObject({ unapplied: 50, total: 1200 });
      expect(saldo(b, -1)).toBe(1200);
      expect(a.netReceivable).toBe(redondo(a.totalReceivable - 50));
      expect(b('POST', `/api/payments/${uno.id}/printed`).receiptPrintedAt).toBeTruthy();
    });

    it('Clientes: dos toques no crean dos, y el prospecto queda con su cliente', () => {
      const b = practica('clients');
      const datos = { name: 'Restaurante El Patio', nit: 'CF', clientType: 'CF', creditLimit: 0, paymentTerms: 0, status: 'active', birthDate: '' };
      const nuevo = b('POST', '/api/clients', datos);
      expect(b('POST', '/api/clients', datos)).toEqual(nuevo);
      expect(b('GET', '/api/clients').content).toHaveLength(4);
      expect(b('PATCH', '/api/leads/-1/status', { status: 'contactado' })).toMatchObject({ status: 'contactado', clientId: null });
      expect(logra).not.toHaveBeenCalledWith('convertido');
      expect(b('PATCH', '/api/leads/-1/status', { status: 'convertido', clientId: nuevo.id })).toMatchObject({ clientId: nuevo.id, clientName: 'Restaurante El Patio' });
      expect(logra).toHaveBeenCalledWith('convertido');
      expect(b('PUT', `/api/clients/${nuevo.id}`, { ...datos, phone: '5555-0199' })).toMatchObject({ id: nuevo.id, phone: '5555-0199', balance: 0 });
    });

    it('Fidelización: los puntos cuadran con sus movimientos y no bajan de cero', () => {
      const b = practica('loyalty');
      const cuentas = () => b('GET', '/api/loyalty/accounts');
      for (const c of cuentas()) {
        expect(suma(b('GET', `/api/loyalty/accounts/${c.id}/movements`), 'points')).toBe(c.pointsBalance);
        expect(c.pointsEarned - c.pointsRedeemed).toBe(c.pointsBalance);
      }
      expect(cuentas()[0]).toMatchObject({ name: 'Tienda El Sol', pointsBalance: 440, pointsEarned: 640, tier: 'plata', totalSpent: 6400 });
      const uno = b('POST', '/api/loyalty/accounts', { clientId: -2, memberCode: null });
      expect(b('POST', '/api/loyalty/accounts', { clientId: -2, memberCode: null })).toEqual(uno);
      expect(uno).toMatchObject({ name: 'Comedor La Esquina', pointsBalance: 0, tier: 'basico' });
      expect(cuentas()).toHaveLength(3);
      const ajuste = { movementType: 'ajuste', points: 50, reference: 'Regalo' };
      expect(b('POST', '/api/loyalty/accounts/-1/movements', ajuste)).toEqual(b('POST', '/api/loyalty/accounts/-1/movements', ajuste));
      expect(cuentas()[0].pointsBalance).toBe(490);
      expect(() => b('POST', '/api/loyalty/accounts/-1/movements', { ...ajuste, points: -491 })).toThrow('no puede quedar bajo cero');
    });

    it('Cuentas por Pagar: un pago no pasa de lo que se debe, y ni la factura ni el pago se repiten', () => {
      const b = practica('cxp');
      const facturas = () => b('GET', '/api/purchase-invoices').content;
      const pagos = () => b('GET', '/api/supplier-payments').content;
      for (const f of facturas()) expect(suma(pagos().filter((p) => p.purchaseInvoiceId === f.id), 'amount'), f.docNumber).toBe(f.paidAmount);
      const datos = { docNumber: 'A-55', supplierId: -1, purchaseOrderId: -1, invoiceDate: hoyISO(), dueDate: null, amount: 1680, taxAmount: 180 };
      const nueva = b('POST', '/api/purchase-invoices', datos);
      expect(b('POST', '/api/purchase-invoices', datos)).toEqual(nueva);
      expect(facturas()).toHaveLength(5);
      expect(facturas()[0].purchaseOrderNumber).toBe('EJ-OC-1');
      expect(b('GET', '/api/purchase-invoices/form').orders).toEqual([]);   // la orden ya quedó facturada
      const pago = { supplierId: -1, purchaseInvoiceId: nueva.id, amount: 1000, method: 'efectivo' };
      expect(b('POST', '/api/supplier-payments', pago)).toEqual(b('POST', '/api/supplier-payments', pago));
      expect(facturas()[0].paidAmount).toBe(1000);
      expect(() => b('POST', '/api/supplier-payments', { ...pago, amount: 681 })).toThrow('solo se deben Q 680.00');
      expect(pagos()).toHaveLength(3);
    });
  });

  describe('Salud', () => {
    const hoy = todayGt();
    const mes = `from=${hoy.slice(0, 8)}01&to=${hoy}`;

    it('nada de lo que dan lleva un id de verdad, ni aceptan uno', () => {
      const LISTAS = {
        patients: ['/api/salud/patients', '/api/salud/patients/candidates', '/api/users'],
        agenda: [`/api/salud/appointments?from=${addDays(hoy, -7)}T00:00:00-06:00&to=${addDays(hoy, 7)}T00:00:00-06:00`,
          '/api/salud/professionals', '/api/salud/resources', '/api/salud/appointment-types', '/api/branches'],
        salud_billing: ['/api/salud/caja/queue', '/api/clients'],
        salud_followup: ['/api/salud/follow-ups', '/api/salud/professionals'],
      };
      for (const [id, rutas] of Object.entries(LISTAS)) {
        for (const ruta of rutas) {
          const r = practica(id)('GET', ruta);
          const filas = r.content ?? r;
          expect(filas.length, ruta).toBeGreaterThan(0);
          expect(filas.every((f) => (f.id ?? f.appointmentId ?? f.clientId ?? f.userId) < 0), ruta).toBe(true);
        }
      }
      expect(practica('patients')('GET', '/api/salud/patients/7')).toBeUndefined();
      expect(practica('patients')('GET', '/api/salud/patients/7/clinical-history')).toBeUndefined();
      expect(practica('patients')('PUT', '/api/salud/patients/7', {})).toBeUndefined();
      expect(practica('agenda')('POST', '/api/salud/appointments', { patientId: 7 })).toBeUndefined();
      expect(practica('agenda')('POST', '/api/salud/appointments/7/status', { status: 'en_sala' })).toBeUndefined();
      expect(practica('agenda')('POST', '/api/salud/appointments/-2/encounter')).toBeUndefined();
      expect(practica('salud_billing')('POST', '/api/salud/caja/preview', { appointmentIds: [-1, 7] })).toBeUndefined();
      expect(practica('salud_billing')('POST', '/api/salud/caja/charge', { appointments: [{ appointmentId: 7 }] })).toBeUndefined();
      expect(practica('salud_followup')('POST', '/api/salud/follow-ups/7/feedback', { feeling: 'mejor' })).toBeUndefined();
      expect(logra).not.toHaveBeenCalled();
    });

    it('Pacientes: dos toques no registran dos, y lo que se escribió queda en su expediente', () => {
      const b = practica('patients');
      const alta = { client: { name: 'Elena Castillo', nit: 'CF', phone: '5555-0177' }, patient: { birthDate: '1990-05-14', sex: 'F' }, clinical: null };
      const nuevo = b('POST', '/api/salud/patients', alta);
      expect(b('POST', '/api/salud/patients', alta)).toEqual(nuevo);
      expect(b('GET', '/api/salud/patients?status=activo').content).toHaveLength(7);
      expect(b('GET', `/api/salud/patients/${nuevo.patient.id}`)).toMatchObject({ client: { name: 'Elena Castillo', phone: '5555-0177' }, patient: { birthDate: '1990-05-14' } });
      expect(b('GET', `/api/salud/patients/${nuevo.patient.id}/clinical-history`)).toEqual({ cases: [], drafts: [] });
      expect(b('GET', '/api/salud/patients?search=carmen').content).toHaveLength(1);
    });

    it('sin permiso clínico no se enseña nada clínico, tampoco de ejemplo', () => {
      const pide = (id, path) => TOURS[id].practica({
        session: { ...session, user: { ...session.user, perms: ['patients|ver', 'agenda|ver', 'agenda|editar'] } }, t: i18n.t.bind(i18n), logra,
      })({ method: 'GET', path });
      expect(pide('patients', '/api/salud/patients/-1')).toMatchObject({ clinicalVisible: false, clinical: null });
      expect(practica('patients')('GET', '/api/salud/patients/-1').clinical.alerts).toBe('Toma anticoagulante');
      expect(pide('salud_followup', '/api/salud/follow-ups').every((f) => f.caseTitle == null && f.feeling == null)).toBe(true);
    });

    it('Agenda: solo ofrece horas libres por venir, y no deja dos citas encima', () => {
      const b = practica('agenda');
      const dia = addDays(hoy, 1);
      const libres = () => b('GET', `/api/salud/availability?professionalId=-1&date=${dia}&typeId=-1`).slots;
      const antes = libres();
      expect(antes.every((s) => gtDate(s.startsAt) === dia && Date.parse(s.startsAt) > Date.now())).toBe(true);
      expect(b('GET', `/api/salud/availability?professionalId=-1&date=${addDays(hoy, -1)}&typeId=-1`).slots).toEqual([]);
      const cita = { patientId: -1, professionalId: -1, typeId: -1, startsAt: toInstant(dia, '10:00'), status: 'confirmada' };
      const nueva = b('POST', '/api/salud/appointments', cita);
      expect(nueva).toMatchObject({ patientName: 'Carmen López', status: 'confirmada', price: 200 });
      expect(gtTime(nueva.startsAt)).toBe('10:00');
      expect(b('POST', '/api/salud/appointments', cita)).toEqual(nueva);
      expect(libres()).toHaveLength(antes.length - 1);
      expect(() => b('POST', '/api/salud/appointments', { ...cita, patientId: -2 })).toThrow('Ese horario ya está ocupado');
      expect(() => b('POST', '/api/salud/appointments', { ...cita, startsAt: toInstant(addDays(hoy, -3), '10:00') })).toThrow('Esa hora ya pasó');
    });

    it('Agenda: una cita solo pasa a los estados que deja el ERP', () => {
      const b = practica('agenda');
      const pasa = (status) => b('POST', '/api/salud/appointments/-2/status', { status });
      expect(pasa('completada')).toMatchObject({ status: 'confirmada' });
      expect(logra).not.toHaveBeenCalled();
      expect(pasa('en_sala')).toMatchObject({ status: 'en_sala', nextStatuses: ['en_atencion', 'cancelada'] });
      expect(logra).toHaveBeenCalledWith('llego');
    });

    it('Caja de la clínica: el total es la consulta, sus insumos y los extras, y la cita sale de la cola', () => {
      const b = practica('salud_billing');
      const cola = () => b('GET', '/api/salud/caja/queue?from=x&to=y').map((c) => c.appointmentId);
      expect(cola()).toEqual([-4, -5, -1]);   // lo atrasado primero
      const cuenta = b('POST', '/api/salud/caja/preview', { appointmentIds: [-4, -5] });
      expect(cuenta.billTo).toMatchObject({ kind: 'responsable', name: 'Andrea Méndez' });
      expect(cuenta.billToOptions.map((x) => x.kind)).toEqual(['responsable', 'paciente', 'paciente', 'cf']);
      expect(cuenta.appointments.map((a) => suma(a.supplies, 'total'))).toEqual(cuenta.appointments.map((a) => a.suppliesTotal));
      const form = { ...initialForm(cuenta), received: '' };
      const cobro = b('POST', '/api/salud/caja/charge', payload(cuenta, form));
      expect(cobro.total).toBe(grandTotal(cuenta, form));
      expect(cobro).toMatchObject({ total: 355, billToName: 'Andrea Méndez', paymentMethod: 'efectivo' });
      expect(b('POST', '/api/salud/caja/charge', payload(cuenta, form))).toEqual(cobro);
      expect(cola()).toEqual([-1]);
      // Con descuento, a consumidor final y todo gratis: no hay pagos que mandar.
      const sola = b('POST', '/api/salud/caja/preview', { appointmentIds: [-1] });
      const gratis = { ...initialForm(sola), billTo: 'cf', lines: { [-1]: { price: '', discount: '50', extras: [{ productId: -9, quantity: '2', unitPrice: '10', priceEdited: true }] } } };
      expect(b('POST', '/api/salud/caja/charge', { ...payload(sola, gratis), payments: null })).toMatchObject({ total: 200, billToName: 'Consumidor final' });
    });

    it('Reportes: las cifras de ejemplo cuadran entre sí en cualquier período', () => {
      for (const rango of [mes, `from=${hoy}&to=${hoy}`, `from=${addDays(hoy, -29)}&to=${hoy}`, `from=${addDays(hoy, -400)}&to=${addDays(hoy, -370)}`]) {
        const b = practica('salud_reports', true);
        const { totals, byDay, byProfessional, byService, overdueFollowUps } = b('GET', `/api/salud/reports?${rango}`);
        for (const k of ['appointments', 'completed', 'noShow', 'cancelled']) {
          expect(suma(byDay, k)).toBe(totals[k]);
          expect(suma(byProfessional, k)).toBe(totals[k]);
        }
        expect(totals.appointments).toBeGreaterThan(0);
        expect(totals.completed + totals.noShow + totals.cancelled).toBe(totals.appointments);
        expect(suma(byService, 'charges')).toBe(totals.charges);
        expect(suma(byService, 'serviceValue')).toBe(totals.serviceValue);
        expect(suma(byService, 'cash')).toBe(totals.chargesCash);
        expect(totals.cashIn).toBe(redondo(totals.chargesCash + totals.packagesSold + totals.deposits));
        expect(overdueFollowUps.every((f) => f.daysLeft < 0)).toBe(true);
        const insumos = b('GET', `/api/salud/reports/supplies?${rango}`);
        for (const k of ['cost', 'saleValue']) {
          for (const por of ['byType', 'byProfessional', 'byProduct']) expect(suma(insumos[por], k), `${por} ${k}`).toBe(insumos.totals[k]);
        }
        expect(insumos.totals.appointments).toBe(totals.completed);
        expect(insumos.byProduct.every((p) => p.saleValue > p.cost)).toBe(true);
      }
      expect(practica('salud_reports', false)('GET', `/api/salud/reports?${mes}`)).toBeUndefined();
    });
  });

  describe('Contabilidad', () => {
    const cuentasDe = (b) => new Map(b('GET', '/api/accounts').map((c) => [c.code, c]));
    /** Los días en que podría pasar la práctica: a medio mes, el primero de enero y al terminar febrero. */
    const DIAS = ['2026-12-28T12:00:00', '2027-01-01T12:00:00', '2027-02-28T23:30:00', '2027-03-01T00:30:00'];
    afterEach(() => vi.useRealTimers());

    it('el plan está completo: cada cuenta cuelga de una del nivel anterior y solo las de detalle reciben partidas', () => {
      const cuentas = practica('accounting')('GET', '/api/accounts');
      expect(cuentasFueraDelArbol(cuentas)).toEqual([]);
      expect(new Set(cuentas.map((c) => c.id)).size).toBe(cuentas.length);
      expect(cuentas.every((c) => c.id < 0 && c.allowsEntries === (c.level === 4))).toBe(true);
    });

    it.each(DIAS)('el %s las partidas cuadran, ninguna es de mañana y todas tienen período', (dia) => {
      vi.useFakeTimers({ now: new Date(dia) });
      const b = practica('accounting');
      const partidas = b('GET', '/api/journal-entries?page=0').content;
      const periodos = b('GET', '/api/accounting-periods');
      expect(partidas.length).toBeGreaterThan(20);
      for (const e of partidas) {
        expect(e.id).toMatch(/^EJ-/);
        expect(suma(e.lines, 'debit'), e.description).toBe(suma(e.lines, 'credit'));
        expect(e.totalDebit).toBe(suma(e.lines, 'debit'));
        expect(e.entryDate <= hoyISO()).toBe(true);
        expect(e.periodId, e.entryDate).toBeLessThan(0);
      }
      expect(partidas.map((e) => e.entryDate)).toEqual(partidas.map((e) => e.entryDate).sort().reverse());
      // La de la venta es la primera automática con tres líneas: la que enseña el recorrido.
      expect(partidas.find((e) => e.entryType === 'auto' && e.lines.length > 2)).toMatchObject({ sourceType: 'sale' });
      expect(periodos.map((p) => [p.status, p.canClose, p.canReopen])).toEqual([['open', false, false], ['open', true, false], ['closed', false, true]]);
      expect(suma(periodos, 'entries')).toBe(partidas.length);
    });

    it.each(DIAS)('el %s los saldos, el mayor y los estados financieros dicen lo mismo', (dia) => {
      vi.useFakeTimers({ now: new Date(dia) });
      const m = practica('ledger', true);
      const f = practica('financials', true);
      const periodos = m('GET', '/api/accounting-periods');
      for (const id of [null, ...periodos.map((p) => p.id)]) {
        const q = id ? `?periodId=${id}` : '';
        const saldos = m('GET', `/api/accounting/ledger/trial-balance${q}`);
        expect(saldos.balanced).toBe(true);
        expect(saldos.totals.periodDebit).toBe(saldos.totals.periodCredit);
        expect(saldos.totals.openingDebit).toBe(saldos.totals.openingCredit);
        for (const r of saldos.rows) {
          const cuenta = m('GET', `/api/accounting/ledger/account/${r.accountId}${q}`);
          expect(cuenta.openingBalance).toBe(redondo(r.openingDebit - r.openingCredit));
          expect(cuenta.closingBalance, r.name).toBe(redondo(r.closingDebit - r.closingCredit));
          expect([suma(cuenta.movements, 'debit'), suma(cuenta.movements, 'credit')]).toEqual([r.periodDebit, r.periodCredit]);
          // Ninguna cuenta queda al revés: sin dinero, con el inventario en rojo o con la venta en el debe.
          expect(/^[15]/.test(r.code) ? r.closingCredit : r.code === '210201' ? 0 : r.closingDebit, `${r.name} ${dia} ${id}`).toBe(0);
        }
        const res = f('GET', `/api/accounting/income-statement${q}`);
        expect([suma(res.income, 'amount'), suma(res.expenses, 'amount')]).toEqual([res.totalIncome, res.totalExpenses]);
        expect(res.netIncome).toBe(redondo(res.totalIncome - res.totalExpenses));
        const bal = f('GET', `/api/accounting/balance-sheet${q}`);
        expect(bal.totalAssets).toBe(bal.totalLiabilitiesAndEquity);
        expect(suma(bal.assets, 'amount')).toBe(bal.totalAssets);
      }
      expect(f('GET', '/api/accounting/income-statement').netIncome).toBeGreaterThan(0);
    });

    it('Mayor y Estados Financieros solo contestan si la empresa no tiene partidas', () => {
      expect(practica('ledger', false)('GET', '/api/accounting-periods')).toBeUndefined();
      expect(practica('financials', false)('GET', '/api/accounting/balance-sheet')).toBeUndefined();
      expect(practica('ledger', true)('GET', '/api/accounting/ledger/account/7')).toBeUndefined();
    });

    it('una partida de dos toques queda una vez, y no se registra descuadrada, en un mes cerrado ni con una cuenta de verdad', () => {
      const b = practica('accounting');
      const cuentas = cuentasDe(b);
      const [gasto, banco] = ['520301', '110102'].map((c) => cuentas.get(c).id);
      const pedida = (credit, entryDate = hoyISO()) => ({ entryDate, entryType: 'manual', description: 'Comisión', reference: null, lines: [{ accountId: gasto, debit: 75, credit: 0 }, { accountId: banco, debit: 0, credit }] });
      const antes = b('GET', '/api/journal-entries').content.length;
      expect(() => b('POST', '/api/journal-entries', pedida(70))).toThrow('no cuadra');
      expect(() => b('POST', '/api/journal-entries', pedida(75, b('GET', '/api/accounting-periods')[2].startDate))).toThrow('cerrado');
      expect(b('POST', '/api/journal-entries', { ...pedida(75), lines: [{ accountId: 12, debit: 75, credit: 0 }, { accountId: banco, debit: 0, credit: 75 }] })).toBeUndefined();
      expect(logra).not.toHaveBeenCalled();
      const hecha = b('POST', '/api/journal-entries', pedida(75));
      expect(b('POST', '/api/journal-entries', pedida(75))).toBe(hecha);
      expect(b('GET', '/api/journal-entries').content).toHaveLength(antes + 1);
      expect(b('GET', '/api/journal-entries').content.find((e) => e.id === hecha.id)).toMatchObject({ entryType: 'manual', totalDebit: 75, status: 'posted' });
      // También con una cuenta que se acaba de crear.
      const { id } = b('POST', '/api/accounts', { code: '520302', name: 'Comisiones', parentId: cuentas.get('5203').id, level: 4, normalBalance: 'debit', allowsEntries: true });
      const otra = pedida(75);
      expect(b('POST', '/api/journal-entries', { ...otra, lines: [{ ...otra.lines[0], accountId: id }, otra.lines[1]] }).lines[0]).toMatchObject({ accountCode: '520302', accountName: 'Comisiones' });
    });

    it('se cierra el más antiguo; el de este mes, que no termina, no', () => {
      const b = practica('accounting');
      expect(b('PUT', '/api/accounting-periods/-1/close', { acceptWarnings: false })).toBeUndefined();
      const revision = b('GET', '/api/accounting-periods/-2/closing');
      expect(revision.checks.every((c) => c.level === 'ok' && textoRevision(i18n.t.bind(i18n), c).ok)).toBe(true);
      expect(revision.result).toBe(redondo(revision.income - revision.expenses));
      expect(revision.result).toBeGreaterThan(0);
      b('PUT', '/api/accounting-periods/-2/close', { acceptWarnings: false });
      expect(b('GET', '/api/accounting-periods').map((p) => p.status)).toEqual(['open', 'closed', 'closed']);
      expect(b('PUT', '/api/accounting-periods/-1/close', { acceptWarnings: false })).toBeUndefined();
      expect(b('PUT', '/api/accounting-periods/12/close', {})).toBeUndefined();
    });

    it('Cuadre: la partida que propone iguala los dos inventarios', () => {
      const b = practica('accounting');
      const c = b('GET', '/api/accounting/inventory-check');
      expect(redondo(c.ledger + c.difference)).toBe(c.warehouse);
      expect(suma(c.lines, 'debit')).toBe(suma(c.lines, 'credit'));
      expect(b('POST', '/api/accounting/inventory-check', { difference: c.difference })).toBeUndefined();
    });

    it('Partidas automáticas: cada plantilla de ejemplo cuadra, y una mal hecha dice qué le falta', () => {
      const b = practica('postingtemplates');
      const probar = (template) => b('POST', '/api/accounting/journal-templates/preview', { template });
      const plantillas = b('GET', '/api/accounting/journal-templates');
      for (const p of plantillas) expect(probar(p), p.name).toMatchObject({ balanced: true, errors: [] });
      const [venta] = plantillas;
      expect(probar({ ...venta, lines: venta.lines.slice(0, 2) })).toMatchObject({ balanced: false, totalDebit: 112, totalCredit: 100 });
      expect(probar({ ...venta, lines: [{ ...venta.lines[0], accountId: null, amounts: [] }] }).errors).toHaveLength(3);
      const nueva = b('POST', '/api/accounting/journal-templates', { ...venta, id: undefined, name: 'Otra', used: undefined });
      expect(b('GET', '/api/accounting/journal-templates')).toHaveLength(plantillas.length + 1);
      logra.mockClear();
      const regla = '/api/accounting/posting-rules/pos.venta.contado';
      b('PUT', regla, { templateId: venta.id, active: false });
      expect(logra).not.toHaveBeenCalled();   // apagar la que ya estaba no es cambiarla
      expect(b('PUT', regla, { templateId: nueva.id, active: true })).toMatchObject({ templateName: 'Otra', active: true });
      expect(logra).toHaveBeenCalledWith('plantillaAsociada');
      expect(b('PUT', regla, { templateId: 4, active: true })).toBeUndefined();
    });

    it('Centros de costo: no se repite el código, salvo por un segundo toque', () => {
      const b = practica('costcenters');
      const antes = b('GET', '/api/cost-centers').length;
      const taller = { code: 'EJ-TAL', name: 'Taller', costGroup: 'Sucursales', centerType: 'cost', budget: 4000, active: true };
      b('POST', '/api/cost-centers', taller);
      b('POST', '/api/cost-centers', taller);
      expect(b('GET', '/api/cost-centers')).toHaveLength(antes + 1);
      expect(() => b('POST', '/api/cost-centers', { ...taller, name: 'Otro' })).toThrow('EJ-TAL');
      expect(b('PUT', '/api/cost-centers/3', taller)).toBeUndefined();
      const [persona] = b('GET', '/api/users');
      expect(b('PUT', '/api/cost-centers/-1', { ...taller, responsibleUserId: persona.id })).toMatchObject({ responsibleName: persona.name });
      expect(b('PUT', '/api/cost-centers/-1', { ...taller, responsibleUserId: null })).toMatchObject({ responsibleName: null });
    });

    it.each(DIAS)('Presupuestos, el %s: doce meses por línea y lo real solo hasta hoy', (dia) => {
      vi.useFakeTimers({ now: new Date(dia) });
      const b = practica('presupuestos');
      const [p] = b('GET', '/api/budgets');
      expect(p.lines.every((l) => l.id < 0)).toBe(true);
      expect(new Set(p.lines.map((l) => l.id)).size).toBe(p.lines.length);
      expect(suma(p.lines, 'budgetedAmount')).toBe(p.totalBudget);
      const mes = new Date().getMonth() + 1;
      expect(p.lines.every((l) => (l.periodMonth <= mes ? l.actualAmount > 0 : l.actualAmount === 0))).toBe(true);
      const nueva = { accountCode: '520201', name: 'Publicidad', department: 'Marketing y Ventas', isIncome: false, budgetedAmount: 1200, periodMonth: null };
      b('POST', '/api/budgets/-1/lines', nueva);
      b('POST', '/api/budgets/-1/lines', nueva);
      expect(b('GET', '/api/budgets')[0].lines).toHaveLength(p.lines.length + 12);
      expect(b('POST', '/api/budgets/1/lines', nueva)).toBeUndefined();
    });

    it('Bancos y Conciliación: el saldo de la cuenta es el del último movimiento', () => {
      for (const id of ['banks', 'bankrec']) {
        const b = practica(id);
        for (const c of b('GET', '/api/bank-accounts')) {
          const movs = b('GET', `/api/bank-accounts/${c.id}/movements`);
          expect(movs[0].runningBalance).toBe(c.balance);
          expect(c.bookBalance).toBe(c.balance);
          movs.forEach((m, i) => { if (movs[i + 1]) expect(m.runningBalance).toBe(redondo(movs[i + 1].runningBalance + m.amount)); });
        }
        expect(b('GET', '/api/bank-accounts/1/movements')).toBeUndefined();
      }
    });

    it('Bancos: un traslado baja de una y sube en la otra', () => {
      const b = practica('banks');
      const saldos = () => b('GET', '/api/bank-accounts').map((c) => c.balance);
      const [a, c] = saldos();
      const pasar = (cambios) => b('POST', '/api/bank-accounts/transfers', { fromAccountId: -1, toAccountId: -2, amount: 2500,
        receivedAmount: null, baseAmount: null, transferDate: hoyISO(), description: 'Planilla', allowNegative: false, ...cambios });
      expect(() => pasar({ amount: a + 1 })).toThrow();   // no alcanza
      expect(saldos().slice(0, 2)).toEqual([a, c]);
      expect(logra).not.toHaveBeenCalled();
      expect(pasar().movements.map((m) => m.amount)).toEqual([-2500, 2500]);
      pasar();   // un segundo toque no la repite
      expect(logra).toHaveBeenCalledWith('trasladada');
      expect(saldos().slice(0, 2)).toEqual([a - 2500, c + 2500]);
    });

    it.each(['banks', 'bankrec'])('%s: una comisión sale, un interés entra, y en dólares se pide su valor', (id) => {
      const b = practica(id);
      const saldo = (cuenta) => b('GET', '/api/bank-accounts').find((c) => c.id === cuenta).balance;
      const anotar = (cuenta, datos) => b('POST', `/api/bank-accounts/${cuenta}/movements`, { kind: 'comision', amount: 35, baseAmount: null, contraAccountId: null, movementDate: hoyISO(), description: null, reference: null, ...datos });
      const antes = saldo(-1);
      const uno = anotar(-1, {});
      expect(uno).toMatchObject({ amount: -35, movementType: 'comision', description: 'Comisión' });
      expect(anotar(-1, {})).toEqual(uno);   // un segundo toque no la repite
      anotar(-1, { kind: 'interes', amount: 5 });
      expect(saldo(-1)).toBe(antes - 30);
      expect(b('GET', '/api/bank-accounts/-1/movements')[0].runningBalance).toBe(antes - 30);
      expect(() => anotar(-3, {})).toThrow('Revisa el monto');
      expect(() => anotar(-1, { kind: 'cargo' })).toThrow('Revisa el monto');
      expect(anotar(-3, { baseAmount: 273 })).toMatchObject({ amount: -35 });
      expect(anotar(1, {})).toBeUndefined();
      expect(b('GET', '/api/accounts').length).toBeGreaterThan(0);
    });

    it('Conciliación: con el mismo saldo queda conciliada, y con otro, abierta con su diferencia', () => {
      const b = practica('bankrec');
      const ruta = '/api/bank-accounts/-1/reconciliations';
      const antes = b('GET', ruta).length;
      const [{ bookBalance }] = b('GET', '/api/bank-accounts');
      const con = (bankBalance) => b('POST', ruta, { statementDate: hoyISO(), bankBalance, notes: null });
      expect(con(bookBalance)).toMatchObject({ status: 'reconciled', difference: 0 });
      con(bookBalance);
      expect(b('GET', ruta)).toHaveLength(antes + 1);
      expect(b('GET', '/api/bank-accounts/-1/movements').every((m) => m.reconciled)).toBe(true);
      expect(con(bookBalance - 75)).toMatchObject({ status: 'open', difference: -75 });
      expect(b('GET', '/api/bank-accounts')[0]).toMatchObject({ lastStatementDate: hoyISO(), lastDifference: -75 });
    });
  });

  describe('Administración', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 6, 15, 10)); });
    afterEach(() => { vi.useRealTimers(); });

    it('nada de lo que dan lleva un id de verdad, ni aceptan uno', () => {
      const LISTAS = {
        maintenance: ['/api/branches', '/api/suppliers', '/api/categories', '/api/cash-points', '/api/quotes/charge-categories'],
        users: ['/api/users', '/api/roles', '/api/branches', '/api/authorization-config/levels'],
        payroll: ['/api/employees', '/api/payroll-periods'],
        fixedassets: ['/api/fixed-assets', '/api/branches'],
        audit: ['/api/audit-log'],
      };
      for (const [id, rutas] of Object.entries(LISTAS)) {
        for (const ruta of rutas) {
          const r = practica(id, true)('GET', `${ruta}?page=0&size=100`);
          const filas = Array.isArray(r) ? r : r.content;
          expect(filas.length, `${id} ${ruta}`).toBeGreaterThan(0);
          expect(filas.every((x) => x.id < 0), `${id} ${ruta}`).toBe(true);
          expect(new Set(filas.map((x) => x.id)).size).toBe(filas.length);
        }
      }
      expect(practica('maintenance')('PUT', '/api/suppliers/2', { name: 'X' })).toBeUndefined();
      expect(practica('users')('PUT', '/api/users/1', { status: 'inactive' })).toBeUndefined();
      expect(practica('users')('POST', '/api/users/-1/password-link', {})).toBeUndefined();
      expect(practica('payroll')('POST', '/api/payroll-periods/3/close')).toBeUndefined();
      expect(practica('payroll')('GET', '/api/payroll-periods/3/igss')).toBeUndefined();
      expect(practica('fixedassets')('POST', '/api/fixed-assets/4/dispose', {})).toBeUndefined();
      expect(logra).not.toHaveBeenCalled();
    });

    it('Mantenimientos: dos toques no crean dos proveedores', () => {
      const p = practica('maintenance');
      const antes = p('GET', '/api/suppliers').content.length;
      const datos = { name: 'Importadora', nit: '1-1' };
      expect(p('POST', '/api/suppliers', datos).id).toBe(p('POST', '/api/suppliers', datos).id);
      expect(p('GET', '/api/suppliers').content).toHaveLength(antes + 1);
      expect(logra).toHaveBeenCalledWith('proveedorCreado');
    });

    it('Usuarios: dos toques no crean dos, el correo no se repite y la contraseña no se queda', () => {
      const p = practica('users');
      const datos = { name: 'Caja', email: 'caja@ejemplo.com', roleId: -2, branchId: -1, password: 'practica-1', status: 'active' };
      const creado = p('POST', '/api/users', datos);
      expect(creado).toMatchObject({ roleName: 'Cajero', branchName: 'Central' });
      expect(p('POST', '/api/users', datos).id).toBe(creado.id);
      expect(p('GET', '/api/users')).toHaveLength(4);
      expect(JSON.stringify(p('GET', '/api/users'))).not.toContain('practica-1');
      expect(() => p('POST', '/api/users', { ...datos, name: 'Otra' })).toThrow('Ya hay un usuario con ese correo.');
      expect(p('PUT', `/api/users/${creado.id}`, { ...datos, status: 'inactive' }).status).toBe('inactive');
    });

    it('Planilla: las cuentas son las del ERP y sus reportes cuadran con ella', () => {
      const p = practica('payroll');
      // PayrollService: 9,500 → IGSS 458.85, renta 48,493.80, ISR 2,424.69 al año.
      expect(calcPayroll({ salary: 9500 })).toMatchObject({ isrAnual: expect.closeTo(2424.69, 2), neto: expect.closeTo(9089.09, 2) });
      const nuevo = { employeeCode: 'EJ-004', name: 'Nuevo', salary: 4500, status: 'active' };
      p('POST', '/api/employees', nuevo);
      p('POST', '/api/employees', nuevo);
      expect(() => p('POST', '/api/employees', { ...nuevo, name: 'Otro' })).toThrow('EJ-004');
      const { id, total, employeeCount, status } = p('POST', '/api/payroll-periods/generate', {});
      expect({ employeeCount, status }).toEqual({ employeeCount: 4, status: 'processed' });
      const igss = p('GET', `/api/payroll-periods/${id}/igss`), isr = p('GET', `/api/payroll-periods/${id}/isr`);
      expect(igss.totalIgss).toBe(redondo(suma(igss.lines, 'igssLaboral') + suma(igss.lines, 'igssPatronal')));
      expect(redondo(igss.totalBase + 250 * 4 - igss.totalLaboral - isr.totalIsrMonthly)).toBe(total);
      // Se puede generar otra vez mientras no se cierre.
      expect(p('POST', '/api/payroll-periods/generate', {}).id).toBe(id);
      expect(p('POST', `/api/payroll-periods/${id}/close`).status).toBe('closed');
      expect(() => p('POST', '/api/payroll-periods/generate', {})).toThrow('ya está cerrada');
      expect(p('GET', '/api/payroll-periods').map((x) => x.month)).toEqual([7, 6, 5]);
    });

    it.each([31, 1])('Planilla, el %s de marzo: tres meses seguidos, sin repetir ni saltar uno', (dia) => {
      vi.setSystemTime(new Date(2026, 2, dia, 10));
      const p = practica('payroll');
      p('POST', '/api/payroll-periods/generate', {});
      expect(p('GET', '/api/payroll-periods').map((x) => x.month)).toEqual([3, 2, 1]);
    });

    it('Activos fijos: dos toques no registran dos, y el nuevo lleva su código', () => {
      const p = practica('fixedassets');
      const datos = { name: 'Vitrina', category: 'mobiliario', purchaseCost: 900, acquiredDate: '2026-07-15', status: 'active' };
      const creado = p('POST', '/api/fixed-assets', datos);
      expect(creado.assetCode).toBe('EJ-AF-05');
      expect(p('POST', '/api/fixed-assets', datos).id).toBe(creado.id);
      expect(p('GET', '/api/fixed-assets')).toHaveLength(5);
      const mes = (m) => p('GET', `/api/fixed-assets/depreciation?period=${m}`);
      expect(mes('2026-06').assets).toEqual([]);
      const { pending, entry, assets } = mes('2026-07');
      // Los tres en uso y el nuevo; el dado de baja, no. La partida cuadra.
      expect(assets.map((a) => a.assetId)).toEqual([-1, -2, -3, creado.id]);
      expect(entry.map((l) => [l.debit, l.credit])).toEqual([[pending, 0], [0, pending]]);
      expect(p('POST', '/api/fixed-assets/depreciation', { period: '2026-07' })).toMatchObject({ pending: 0, registered: pending, entry: [] });
      expect(p('POST', '/api/fixed-assets/depreciation', { period: '2026-07' })).toMatchObject({ pending: 0, registered: pending });
    });

    it('Auditoría solo contesta si la empresa no tiene registros, y los de ejemplo van del más nuevo al más viejo', () => {
      expect(practica('audit')('GET', '/api/audit-log?page=0')).toBeUndefined();
      const horas = practica('audit', true)('GET', '/api/audit-log?page=0').content.map((x) => x.occurredAt);
      expect([...horas].sort().reverse()).toEqual(horas);
    });

    it('Configuración: contesta lo que se guarda, sin devolver la contraseña del correo, y no toca las lecturas', () => {
      const p = practica('config');
      expect(p('GET', '/api/settings')).toBeUndefined();
      expect(p('PUT', '/api/settings/tax.iva_rate', { settingValue: '12' })).toMatchObject({ settingKey: 'tax.iva_rate', settingValue: '12' });
      // El correo solo se manda si se tocó: con los ajustes ya quedó guardada.
      expect(logra).toHaveBeenCalledWith('configGuardada');
      expect(p('PUT', '/api/company/mail-settings', { host: 'x', password: 'abc' })).toEqual({ host: 'x', hasPassword: true });
      expect(p('POST', '/api/company/mail-settings/test', {})).toBeUndefined();
      expect(p('PUT', '/api/company/invoice-designs', { areas: [{ area: 'pos', designId: 5, footer: null }] })).toEqual({ areas: [{ area: 'pos', designId: 5, footer: null }] });
      expect(p('POST', '/api/quote-conditions', {})).toBeUndefined();
    });
  });
});
