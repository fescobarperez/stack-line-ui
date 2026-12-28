// La contabilidad de ejemplo que comparten Contabilidad, Partidas automáticas,
// Presupuestos, Mayor y Estados Financieros: un plan de cuentas chico y tres
// meses de partidas. Los saldos y los estados se calculan de esas partidas,
// con las cuentas que hace el ERP: por eso cuadran entre sí.
//
// Los id de las cuentas y los períodos van en negativo, y los de las partidas
// llevan EJ-: ninguno puede ser el de un registro de verdad.
import i18n from 'i18next';
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { nombreDeMes } from '../lib/periods.js';
import { centavos, ejemplos, ivaDe } from './practice.js';

export const CAJA = '110101';
export const BANCOS = '110102';
const CLIENTES = '110201';
export const INVENTARIO = '110301';
const PROVEEDORES = '210101';
export const POR_FACTURAR = '210102';
const IMPUESTO = '210201';
const CAPITAL = '310101';
export const VENTAS = '410101';
export const COSTO = '510101';
export const ALQUILER = '520101';
export const ENERGIA = '520102';
export const PUBLICIDAD = '520201';

/** El plan de cuentas, de lo general a lo particular: solo las de seis dígitos reciben partidas. */
export function planDeEjemplo(t) {
  const plan = [
    ['1', t('tour.books.assets', 'Activo')], ['11', t('tour.books.currentAssets', 'Activo corriente')],
    ['1101', t('tour.books.cashGroup', 'Efectivo')], [CAJA, t('tour.books.cash', 'Caja')], [BANCOS, t('tour.books.banks', 'Bancos')],
    ['1102', t('tour.books.receivablesGroup', 'Cuentas por cobrar')], [CLIENTES, t('tour.books.receivables', 'Clientes')],
    ['1103', t('tour.books.inventoryGroup', 'Inventarios')], [INVENTARIO, t('tour.books.inventory', 'Inventario de mercadería')],
    ['2', t('tour.books.liabilities', 'Pasivo')], ['21', t('tour.books.currentLiabilities', 'Pasivo corriente')],
    ['2101', t('tour.books.payablesGroup', 'Cuentas por pagar')], [PROVEEDORES, t('tour.books.payables', 'Proveedores')],
    [POR_FACTURAR, t('tour.books.unbilled', 'Mercadería recibida por facturar')],
    ['2102', t('tour.books.taxesGroup', 'Impuestos')], [IMPUESTO, t('tour.books.tax', 'IVA por pagar')],
    ['3', t('tour.books.equity', 'Capital')], ['31', t('tour.books.ownEquity', 'Capital propio')],
    ['3101', t('tour.books.capitalGroup', 'Aportes')], [CAPITAL, t('tour.books.capital', 'Capital aportado')],
    ['4', t('tour.books.revenue', 'Ingresos')], ['41', t('tour.books.operatingRevenue', 'Ingresos de operación')],
    ['4101', t('tour.books.salesGroup', 'Ventas')], [VENTAS, t('tour.books.sales', 'Venta de mercadería')],
    ['5', t('tour.books.costs', 'Costos y gastos')], ['51', t('tour.books.salesCosts', 'Costos')],
    ['5101', t('tour.books.costGroup', 'Costo de ventas')], [COSTO, t('tour.books.cost', 'Costo de la mercadería vendida')],
    ['52', t('tour.books.expenses', 'Gastos')],
    ['5201', t('tour.books.adminGroup', 'Gastos de administración')], [ALQUILER, t('tour.books.rent', 'Alquiler del local')], [ENERGIA, t('tour.books.power', 'Energía eléctrica')],
    ['5202', t('tour.books.sellingGroup', 'Gastos de venta')], [PUBLICIDAD, t('tour.books.advertising', 'Publicidad')],
    ['5203', t('tour.books.financialGroup', 'Gastos financieros')], ['520301', t('tour.books.interest', 'Intereses')],
  ];
  const nivel = (code) => (code.length <= 2 ? code.length : code.length / 2 + 1);
  const cuentas = plan.map(([code, name], i) => ({
    id: -1 - i, code, name, level: nivel(code), normalBalance: /^[15]/.test(code) ? 'debit' : 'credit', allowsEntries: code.length === 6, active: true,
  }));
  return cuentas.map((c) => {
    const padre = cuentas.filter((x) => x.level === c.level - 1).find((x) => c.code.startsWith(x.code));
    return { ...c, parentId: padre?.id ?? null, parentCode: padre?.code ?? null };
  });
}

/** El primer día del mes de hace `meses`, y el último. */
function mes(meses) {
  const hoy = new Date();
  return [new Date(hoy.getFullYear(), hoy.getMonth() - meses, 1), new Date(hoy.getFullYear(), hoy.getMonth() - meses + 1, 0)].map(fechaISO);
}

/** Tres meses, el más reciente primero: el de hoy, el que toca cerrar y el que ya se cerró. */
function periodosDeEjemplo() {
  return [0, 1, 2].map((meses) => {
    const [startDate, endDate] = mes(meses);
    return {
      id: -1 - meses, ...nombreDeMes(startDate, i18n.language), startDate, endDate, status: meses === 2 ? 'closed' : 'open', closesYear: false,
      closedAt: meses === 2 ? `${mes(1)[0]}T15:00:00Z` : null, closedBy: meses === 2 ? i18n.t('tour.books.accountant', 'Contador de ejemplo') : null,
      reopenedAt: null, reopenedBy: null, reopenReason: null,
    };
  });
}

/** Cuánto se vendió, compró, depositó, cobró y pagó cada mes, del más antiguo al de hoy. */
const MESES = [
  { hace: 2, contado: 20160, credito: 8960, compra: 15680, deposito: 18000, cobro: 0, pago: 0, luz: 830 },
  { hace: 1, contado: 22400, credito: 11200, compra: 19040, deposito: 20000, cobro: 8960, pago: 15680, luz: 865 },
  { hace: 0, contado: 14560, credito: 5600, compra: 8960, deposito: 12000, cobro: 6000, pago: 19040, luz: 790 },
];
/** Qué parte de lo vendido costó la mercadería. */
const PARTE_DEL_COSTO = 0.56;

export function libroDeEjemplo(t) {
  const n = ejemplos(t);
  const libro = { cuentas: planDeEjemplo(t), periodos: periodosDeEjemplo(), partidas: [] };

  /** Una partida: `lineas` son [código, débito, crédito, { nota, centro }]. */
  libro.asentar = ({ entryDate, entryType = 'auto', sourceType = null, reversesEntryId = null, description, reference, lineas }) => {
    const lines = lineas.map(([code, debit, credit, { nota = null, centro = null } = {}], i) => {
      const cuenta = libro.cuentas.find((c) => c.code === code);
      return { id: -1 - i, accountId: cuenta.id, accountCode: code, accountName: cuenta.name, debit: centavos(debit), credit: centavos(credit), description: nota, costCenterId: centro };
    });
    const partida = {
      id: `EJ-${libro.partidas.length + 1}`, periodId: libro.periodos.find((p) => entryDate >= p.startDate && entryDate <= p.endDate)?.id ?? null,
      entryDate, entryType, sourceType, description, reference: reference ?? null, status: 'posted', reversesEntryId, lines,
      totalDebit: centavos(lines.reduce((s, l) => s + l.debit, 0)), totalCredit: centavos(lines.reduce((s, l) => s + l.credit, 0)),
    };
    libro.partidas.unshift(partida);
    return partida;
  };

  let factura = 100;
  for (const m of MESES) {
    const [inicio] = mes(m.hace);
    // Nada con fecha de mañana: a principio de mes, lo de este mes es de hoy.
    const el = (dia) => { const f = `${inicio.slice(0, 8)}${String(dia).padStart(2, '0')}`; const hoy = hoyISO(); return f > hoy ? hoy : f; };
    const manual = (dia, description, reference, lineas) => libro.asentar({ entryDate: el(dia), entryType: 'manual', description, reference, lineas });
    const auto = (dia, sourceType, description, reference, lineas) => libro.asentar({ entryDate: el(dia), sourceType, description, reference, lineas });
    const venta = (dia, total, donde, texto) => {
      const ref = `EJ-FAC-${factura += 1}`;
      const base = centavos(total - ivaDe(total));
      const costo = centavos(base * PARTE_DEL_COSTO);
      auto(dia, 'sale_cost', t('tour.books.costEntry', 'Costo de lo vendido {{ref}}', { ref }), ref, [[COSTO, costo, 0], [INVENTARIO, 0, costo]]);
      auto(dia, 'sale', `${texto} ${ref}`, ref, [[donde, total, 0], [VENTAS, 0, base], [IMPUESTO, 0, ivaDe(total)]]);
    };

    if (m.hace === 2) {
      manual(1, t('tour.books.openingEntry', 'Saldos iniciales'), null, [[CAJA, 2000, 0], [BANCOS, 40000, 0], [INVENTARIO, 18000, 0], [CAPITAL, 0, 60000]]);
    }
    const compra = `EJ-F-${1042 - m.hace}`;
    auto(2, 'purchase_invoice', t('tour.books.purchaseEntry', 'Factura de {{name}}', { name: n.proveedor }), compra,
      [[INVENTARIO, m.compra - ivaDe(m.compra), 0], [IMPUESTO, ivaDe(m.compra), 0], [PROVEEDORES, 0, m.compra]]);
    manual(3, t('tour.books.rent', 'Alquiler del local'), null, [[ALQUILER, 3500, 0], [BANCOS, 0, 3500]]);
    if (m.cobro) auto(5, 'payment', t('tour.books.collectionEntry', 'Cobro a {{name}}', { name: n.comedor }), `EJ-REC-${10 - m.hace}`, [[BANCOS, m.cobro, 0], [CLIENTES, 0, m.cobro]]);
    if (m.pago) auto(6, 'supplier_payment', t('tour.books.paymentEntry', 'Pago a {{name}}', { name: n.proveedor }), `EJ-F-${1041 - m.hace}`, [[PROVEEDORES, m.pago, 0], [BANCOS, 0, m.pago]]);
    venta(8, m.credito, CLIENTES, t('tour.books.creditSale', 'Venta al crédito'));
    venta(12, m.contado, CAJA, t('tour.books.cashSale', 'Venta de contado'));
    manual(13, t('tour.books.depositEntry', 'Depósito de las ventas'), `EJ-DEP-${3 - m.hace}`, [[BANCOS, m.deposito, 0], [CAJA, 0, m.deposito]]);
    manual(15, t('tour.books.power', 'Energía eléctrica'), null, [[ENERGIA, m.luz, 0], [BANCOS, 0, m.luz]]);
    manual(16, t('tour.books.advertising', 'Publicidad'), null, [[PUBLICIDAD, 1200, 0], [BANCOS, 0, 1200]]);
  }
  // El ERP las da de la más reciente a la más antigua.
  libro.partidas.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  return libro;
}

/** Desde qué día y hasta cuál cuenta un período; sin él, todo. */
const tramo = ({ periodos }, periodId) => {
  const p = periodos.find((x) => x.id === Number(periodId));
  return p ? [p.startDate, p.endDate] : ['', '9999-12-31'];
};
/** Lo que se movió en una cuenta entre dos fechas, incluidas. */
function movido({ partidas }, accountId, desde, hasta) {
  const lineas = partidas.filter((e) => e.entryDate >= desde && e.entryDate <= hasta).flatMap((e) => e.lines).filter((l) => l.accountId === accountId);
  return { debe: centavos(lineas.reduce((s, l) => s + l.debit, 0)), haber: centavos(lineas.reduce((s, l) => s + l.credit, 0)) };
}
const saldo = (libro, accountId, hasta) => { const { debe, haber } = movido(libro, accountId, '', hasta); return centavos(debe - haber); };
/** El día antes de una fecha; para lo que no tiene inicio, ninguno. */
const antesDe = (iso) => { if (!iso) return ''; const [a, m, d] = iso.split('-').map(Number); return fechaISO(new Date(a, m - 1, d - 1)); };
const deDetalle = ({ cuentas }) => cuentas.filter((c) => c.allowsEntries);

/** El balance de comprobación: con qué empezó cada cuenta, qué se movió y cómo quedó. */
export function comprobacion(libro, periodId = null) {
  const [desde, hasta] = tramo(libro, periodId);
  const rows = deDetalle(libro).map((c) => {
    const abre = desde ? saldo(libro, c.id, antesDe(desde)) : 0;
    const { debe, haber } = movido(libro, c.id, desde, hasta);
    const cierra = centavos(abre + debe - haber);
    return {
      accountId: c.id, code: c.code, name: c.name, openingDebit: Math.max(abre, 0), openingCredit: Math.max(-abre, 0),
      periodDebit: debe, periodCredit: haber, closingDebit: Math.max(cierra, 0), closingCredit: Math.max(-cierra, 0),
    };
  });
  const totals = Object.fromEntries(['openingDebit', 'openingCredit', 'periodDebit', 'periodCredit', 'closingDebit', 'closingCredit']
    .map((k) => [k, centavos(rows.reduce((s, r) => s + r[k], 0))]));
  return { periodId, rows, totals, balanced: totals.closingDebit === totals.closingCredit };
}

/** Los movimientos de una cuenta, del más antiguo al más reciente, con su saldo corrido. */
export function mayor(libro, accountId, periodId = null) {
  const cuenta = libro.cuentas.find((c) => c.id === Number(accountId));
  if (!cuenta) return undefined;
  const [desde, hasta] = tramo(libro, periodId);
  const openingBalance = desde ? saldo(libro, cuenta.id, antesDe(desde)) : 0;
  let balance = openingBalance;
  const movements = [...libro.partidas].reverse().filter((e) => e.entryDate >= desde && e.entryDate <= hasta)
    .flatMap((e) => e.lines.filter((l) => l.accountId === cuenta.id).map((l) => {
      balance = centavos(balance + l.debit - l.credit);
      return { date: e.entryDate, reference: e.reference, description: e.description, debit: l.debit, credit: l.credit, balance };
    }));
  const { debe, haber } = movido(libro, cuenta.id, desde, hasta);
  return { accountId: cuenta.id, code: cuenta.code, name: cuenta.name, openingBalance, movements, totalDebit: debe, totalCredit: haber, closingBalance: balance };
}

/** Las cuentas de una clase con lo suyo, sin las que están en cero. */
const renglones = (libro, clase, monto) => deDetalle(libro).filter((c) => c.code.startsWith(clase))
  .map((c) => ({ code: c.code, name: c.name, amount: centavos(monto(c)) })).filter((r) => r.amount !== 0);
const total = (filas) => centavos(filas.reduce((s, f) => s + f.amount, 0));

/** El estado de resultados de un período. */
export function resultados(libro, periodId = null) {
  const [desde, hasta] = tramo(libro, periodId);
  const neto = (signo) => (c) => { const { debe, haber } = movido(libro, c.id, desde, hasta); return signo * (debe - haber); };
  const income = renglones(libro, '4', neto(-1));
  const expenses = renglones(libro, '5', neto(1));
  return { periodId, income, expenses, totalIncome: total(income), totalExpenses: total(expenses), netIncome: centavos(total(income) - total(expenses)) };
}

/** El balance general al último día del período. */
export function balanceGeneral(libro, periodId = null) {
  const hasta = periodId ? tramo(libro, periodId)[1] : libro.periodos[0].endDate;
  const acumulado = (signo) => (c) => signo * saldo(libro, c.id, hasta);
  const [assets, liabilities, equity] = [['1', 1], ['2', -1], ['3', -1]].map(([clase, signo]) => renglones(libro, clase, acumulado(signo)));
  // Lo ganado este año va aparte de lo que quedó de los anteriores.
  const anio = hasta.slice(0, 4);
  const ganado = (corte) => centavos(-deDetalle(libro).filter((c) => /^[45]/.test(c.code)).reduce((s, c) => s + saldo(libro, c.id, corte), 0));
  const priorYearsResult = ganado(`${Number(anio) - 1}-12-31`);
  const currentYearResult = centavos(ganado(hasta) - priorYearsResult);
  const totalEquity = centavos(total(equity) + priorYearsResult + currentYearResult);
  return {
    periodId, asOf: hasta, fiscalYear: Number(anio), assets, liabilities, equity, currentYearResult, priorYearsResult, transferredResult: 0,
    totalAssets: total(assets), totalLiabilities: total(liabilities), totalEquity, totalLiabilitiesAndEquity: centavos(total(liabilities) + totalEquity),
  };
}
