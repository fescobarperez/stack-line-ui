// Los clientes de ejemplo que comparten las prácticas de Clientes, Fidelización
// y Cuentas por Cobrar, con lo que cada uno debe. Los saldos y la antigüedad
// salen de las mismas cuentas que hace el ERP: un cobro los baja en todas partes.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { diasDesde, fechaISO, hoyISO } from '../lib/fechas.js';
import { centavos, ejemplos, pagina } from './practice.js';

const PLAZO = 30;
const RANGOS = ['current', '1-30', '31-60', '61-90', '90+'];
const rangoDe = (dias) => RANGOS[Math.max(0, Math.min(4, Math.ceil(dias / 30)))];
export const haceDias = (n) => fechaISO(new Date(Date.now() - n * 86400000));
const sumar = (filas, k) => centavos(filas.reduce((s, f) => s + Number(f[k]), 0));
const nuevoId = (filas) => Math.min(0, ...filas.map((f) => f.id)) - 1;

/** A dónde entra o de dónde sale el dinero de la práctica. */
export const cuentasDeEjemplo = (t) => ({
  banks: [{ id: -1, name: t('tour.cxc.sampleBank', 'Banco de práctica') }],
  cash: [{ id: -1, code: 'EJ-1', name: t('tour.cxc.sampleCash', 'Caja general') }],
});

export function carteraDePractica({ t, logra }) {
  const n = ejemplos(t);
  let clientes = [
    [n.tienda, 'minorista', '1234567-8', 5000, 'active'],
    [n.comedor, 'mayorista', '8765432-1', 8000, 'active'],
    [t('tour.clients.sampleHardware', 'Ferretería La Llave'), 'minorista', '2345678-9', 2500, 'blocked'],
  ].map(([name, clientType, nit, creditLimit, status], i) => ({
    id: -1 - i, name, clientType, nit, creditLimit, status, paymentTerms: PLAZO, openingBalance: 0, address: '',
    phone: `5555-010${i}`, email: `cliente${i + 1}@example.com`, notes: '', birthDate: null, createdAt: `${haceDias(300 - i * 60)}T18:00:00Z`,
  }));
  /** Ventas al crédito: [documento, cliente, hace cuántos días, total]. Vencen al mes. */
  const documentos = [['EJ-165', -2, 118, 900], ['EJ-171', -3, 115, 2300], ['EJ-187', -2, 75, 1480], ['EJ-198', -1, 45, 860], ['EJ-204', -1, 10, 1250]]
    .map(([docNumber, clientId, dias, amount], i) => ({ saleId: -1 - i, docNumber, clientId, saleDate: haceDias(dias), dueDate: haceDias(dias - PLAZO), amount }));
  const pago = (id, clientId, saleId, amount, method, reference, paymentDate) => ({
    id, clientId, saleId, amount, method, reference, paymentDate, notes: null, receiptNumber: `EJ-REC-${-id}`, receiptPrintedAt: null,
  });
  // Los más recientes primero, como los da el ERP.
  let pagos = [pago(-2, -1, -4, 360, 'efectivo', null, haceDias(12)), pago(-1, -2, -1, 900, 'transferencia', 'TRF-20931', haceDias(88))]
    .map((p) => ({ ...p, receiptPrintedAt: `${p.paymentDate}T18:00:00Z` }));

  let ultimo = null;   // el cobro que se acaba de hacer

  const cliente = (id) => clientes.find((c) => c.id === Number(id));
  const abiertos = () => documentos.map((d) => {
    const paid = sumar(pagos.filter((p) => p.saleId === d.saleId), 'amount');
    const daysOverdue = diasDesde(d.dueDate) - 1;
    return { ...d, clientName: cliente(d.clientId).name, credited: 0, paid, outstanding: centavos(d.amount - paid), daysOverdue, bucket: rangoDe(daysOverdue) };
  }).filter((d) => d.outstanding > 0);
  /** Lo que un cliente dio a cuenta o de más: no baja ningún documento, pero sí lo que debe. */
  const aFavor = (id) => centavos(sumar(pagos.filter((p) => p.clientId === id && p.saleId == null), 'amount')
    + documentos.filter((d) => d.clientId === id)
      .reduce((s, d) => s + Math.max(0, sumar(pagos.filter((p) => p.saleId === d.saleId), 'amount') - d.amount), 0));
  const saldo = (id) => centavos(sumar(abiertos().filter((d) => d.clientId === id), 'outstanding') - aFavor(id));
  const conSaldo = (c) => ({ ...c, balance: saldo(c.id) });

  const antiguedad = () => {
    const invoices = abiertos();
    const vencidos = invoices.filter((d) => d.daysOverdue > 0);
    const byClient = clientes.map((c) => {
      const suyos = invoices.filter((d) => d.clientId === c.id);
      const buckets = Object.fromEntries(RANGOS.map((b) => [b, sumar(suyos.filter((d) => d.bucket === b), 'outstanding')]).filter(([, v]) => v > 0));
      return { clientId: c.id, clientName: c.name, total: saldo(c.id), unapplied: aFavor(c.id), buckets };
    }).filter((c) => c.total !== 0 || c.unapplied > 0).sort((a, b) => b.total - a.total);
    const totalReceivable = sumar(invoices, 'outstanding');
    const unapplied = sumar(byClient, 'unapplied');
    return {
      totalReceivable, unapplied, netReceivable: centavos(totalReceivable - unapplied), overdue: sumar(vencidos, 'outstanding'),
      openCount: invoices.length, criticalCount: invoices.filter((d) => d.daysOverdue > 60).length, invoices, byClient,
      summary: RANGOS.map((bucket) => {
        const suyos = invoices.filter((d) => d.bucket === bucket);
        return { bucket, count: suyos.length, total: sumar(suyos, 'outstanding') };
      }),
    };
  };

  return {
    cliente,
    /** Da de alta un cliente. Va primero, para verlo sin buscarlo; dos toques no lo repiten. */
    agregar(datos) {
      const ya = clientes.find((c) => c.name === datos.name);
      if (ya) return conSaldo(ya);
      clientes = [{ openingBalance: 0, ...datos, id: nuevoId(clientes), birthDate: datos.birthDate || null, createdAt: new Date().toISOString() }, ...clientes];
      return conSaldo(clientes[0]);
    },
    /** Lo que estas pantallas leen y guardan por igual; `undefined` si no es una de ellas. */
    responde({ path, method, body }) {
      const [ruta, consulta] = path.split('?');
      if (method === 'GET') {
        if (ruta === '/api/clients') {
          const busca = (new URLSearchParams(consulta).get('search') ?? '').toLowerCase();
          return pagina(clientes.filter((c) => `${c.name} ${c.nit ?? ''}`.toLowerCase().includes(busca)).map(conSaldo));
        }
        if (ruta === '/api/payments') return pagina(pagos.map((p) => ({ ...p, clientName: cliente(p.clientId).name })));
        if (ruta === '/api/payments/accounts') return cuentasDeEjemplo(t);
        if (ruta === '/api/receivables/aging') return antiguedad();
        // Consultar un NIT gasta una consulta del certificador, y aquí nada se factura.
        if (ruta === '/api/fel/receptor') return { estado: 'SIN_CONSULTA' };
        return undefined;
      }
      if (method === 'POST' && ruta === '/api/payments' && cliente(body.clientId)) {
        // Dos toques seguidos no cobran dos veces.
        if (ultimo && ultimo.saleId === (body.saleId ?? null) && ultimo.clientId === body.clientId && ultimo.amount === Number(body.amount)) return ultimo;
        ultimo = pago(nuevoId(pagos), body.clientId, body.saleId ?? null, Number(body.amount), body.method, body.reference, body.paymentDate || hoyISO());
        pagos = [ultimo, ...pagos];
        logra('cobrada');
        return ultimo;
      }
      const [, id, impreso] = ruta.match(/^\/api\/(?:clients|payments)\/(-\d+)(\/printed)?$/) ?? [];
      if (method === 'PUT' && ruta.startsWith('/api/clients/') && cliente(id)) {
        clientes = clientes.map((c) => (c.id === Number(id) ? { ...c, ...body, birthDate: body.birthDate || null } : c));
        return conSaldo(cliente(id));
      }
      const recibo = impreso && pagos.find((p) => p.id === Number(id));
      if (method !== 'POST' || !recibo) return undefined;
      recibo.receiptPrintedAt ??= new Date().toISOString();
      return recibo;
    },
  };
}
