// Facturación unificada (ventas + FEL): formas de los datos y cálculos, sin
// React, para probarlos solos.
import { estadoDe } from './estados.js';
import { fechaISO, hoyISO } from './fechas.js';
import { normalizaMetodoPago } from './pagos.js';

const pad = (n) => String(n).padStart(2, '0');

export const fechaCorta = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * El día (YYYY-MM-DD) en que se emitió un DTE, en hora local. El backend manda
 * el instante en UTC: cortar el texto pasaba al día siguiente —y el último día
 * del mes, al libro del mes siguiente— lo facturado después de las 18:00.
 */
export const diaDte = (d) => {
  const iso = d?.issuedAt || d?.certifiedAt;
  return iso ? fechaISO(iso) : '';
};

/** Cuántos DTE se certificaron hoy (día local). */
export const certificadosEl = (felDocs = [], dia = hoyISO()) =>
  felDocs.filter((d) => d.certifiedAt && fechaISO(d.certifiedAt) === dia).length;

const ESTADO_FEL = {
  autorizado: 'certified', certified: 'certified', certificada: 'certified',
  anulado: 'annulled', cancelled: 'annulled',
  pendiente: 'pending', rechazado: 'rejected', descartado: 'discarded',
};

/**
 * Estado FEL de una venta: none (sin DTE), certified, annulled, pending (la SAT
 * aún no contesta), rejected (hay que corregirla), discarded (la venta se anuló
 * antes de certificarla) u other.
 */
export function estadoFel(fel) {
  if (!fel) return 'none';
  return ESTADO_FEL[String(fel.status || '').toLowerCase()] || 'other';
}

/** Tiene factura, pero la SAT todavía no la ha autorizado. */
export const porCertificar = (felState) => felState === 'pending' || felState === 'rejected';

/**
 * Qué decir después de enviar un DTE. Enviarlo no es certificarlo: el ERP
 * responde cómo quedó, y puede volver rechazado o seguir sin respuesta.
 */
export function avisoFel(dte, t) {
  const estado = dte?.status ? estadoFel(dte) : 'certified';   // un ERP anterior certificaba siempre
  if (estado === 'rejected') {
    return { listo: false, tono: 'danger', texto: `${t('billing.fel.rejectedTitle', 'La SAT no la aceptó:')} ${dte.lastError || ''}`.trim() };
  }
  if (estado === 'pending') {
    return { listo: true, tono: '', texto: t('billing.fel.stillPending', 'La SAT todavía no contesta. Se seguirá enviando sola.') };
  }
  return { listo: true, tono: 'success', texto: t('billing.fel.certifiedDone', 'DTE certificado') };
}

/**
 * El FEL de un ticket del Dashboard, en la forma que pinta <FelFlag>. El ERP
 * manda el estado de su último DTE, o «none» si no tiene; un ERP anterior no
 * manda nada, y entonces es null: no se sabe.
 */
export function felDeTicket(felStatus) {
  if (!felStatus) return null;
  const fel = felStatus === 'none' ? null : { status: felStatus };
  return { fel, felState: estadoFel(fel) };
}

/** Una venta anulada: 'cancelled' (nuevo) o 'refunded' (datos viejos). */
export const esAnulada = (status) => ['cancelled', 'refunded'].includes(String(status || '').toLowerCase());

/** Los documentos que restan de lo vendido: nota de crédito y de abono. */
export const esNota = (docType) => ['NCRE', 'NABN'].includes(String(docType || '').toUpperCase());

/**
 * Venta del backend + su DTE (si lo tiene) → fila de la vista. Una nota de
 * crédito va con sus montos en negativo, para que toda suma la reste. Un DTE que no
 * existe no se inventa: sin documento, el flag dice «Sin FEL».
 */
export function mapVenta(s, fel = null, modo = null) {
  const nota = esNota(s.docType);
  const signo = nota ? -1 : 1;
  return {
    saleId: s.id,
    // El de su factura electrónica, que es con el que el cliente la pide.
    id: s.fiscalNumber || s.docNumber || `T-${s.id}`,
    // El correlativo del ERP: con él la nombran la caja, las partidas y el inventario.
    interno: s.fiscalNumber ? s.docNumber : null,
    docType: s.docType || 'FACT',
    nota,
    series: s.series || null,
    date: fechaCorta(s.saleDate),
    saleDate: s.saleDate || null,
    branch: s.branchName || '—',
    client: s.clientName || fel?.receptorName || 'Consumidor final',
    nit: fel?.receptorNit || (s.clientName ? '—' : 'CF'),
    items: (s.items || []).length,
    pay: normalizaMetodoPago(s.credit ? 'credito' : s.paymentMethod),
    total: signo * Number(s.total || 0),
    tax: signo * Number(s.tax || 0),
    status: s.status || 'paid',
    cancelled: esAnulada(s.status),
    credit: Boolean(s.credit),
    deliveredAt: s.deliveredAt || null,
    deliveredTo: s.deliveredTo || null,
    voidedAt: s.voidedAt || null,
    voidReason: s.voidReason || null,
    fel,
    felState: estadoFel(fel),
    // Se certificó antes de activar la certificación: la SAT no la conoce.
    simulada: Boolean(modo) && modo !== 'simulado' && fel?.mode === 'simulado',
  };
}

/**
 * Une ventas y DTE por saleId; si una venta tiene varios, gana el más reciente.
 * `modo`: cómo certifica hoy la empresa, para distinguir lo que fue simulado.
 */
export function unirVentasYFel(sales = [], felDocs = [], modo = null) {
  const porVenta = new Map();
  for (const d of felDocs) {
    if (d.saleId == null) continue;
    const prev = porVenta.get(d.saleId);
    if (!prev || (d.id ?? 0) > (prev.id ?? 0)) porVenta.set(d.saleId, d);
  }
  return sales.map((s) => mapVenta(s, porVenta.get(s.id) || null, modo));
}

/** Filtros de la lista de ventas. */
export function filtrarVentas(rows, { search = '', estado = 'all', fel = 'all', pago = 'all', sucursal = '' } = {}) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && ![r.id, r.interno, r.client, r.nit, r.fel?.uuid, r.fel?.number].some((v) => String(v || '').toLowerCase().includes(q))) return false;
    if (estado === 'vigentes' && r.cancelled) return false;
    if (estado === 'anuladas' && !r.cancelled) return false;
    if (fel === 'con' && (['none', 'discarded'].includes(r.felState) || porCertificar(r.felState))) return false;
    if (fel === 'sin' && r.felState !== 'none') return false;
    if (fel === 'por' && !porCertificar(r.felState)) return false;
    if (pago !== 'all' && r.pay !== pago) return false;
    if (sucursal && r.branch !== sucursal) return false;
    return true;
  });
}

/**
 * Indicadores de la vista: solo lo vigente suma, y las notas de crédito
 * restan sin contar como venta.
 */
export function indicadores(rows) {
  const vigentes = rows.filter((r) => !r.cancelled);
  const notas = vigentes.filter((r) => r.nota).length;
  const anuladas = rows.filter((r) => r.cancelled);
  return {
    facturado: vigentes.reduce((a, r) => a + r.total, 0),
    iva: vigentes.reduce((a, r) => a + r.tax, 0),
    vigentes: vigentes.length - notas,
    notas,
    documentos: vigentes.length,
    total: rows.length,
    conFel: vigentes.filter((r) => r.felState === 'certified').length,
    sinFel: vigentes.filter((r) => r.felState === 'none').length,
    porCertificar: vigentes.filter((r) => porCertificar(r.felState)).length,
    rechazadas: vigentes.filter((r) => r.felState === 'rejected').length,
    anuladas: anuladas.length,
    montoAnulado: anuladas.reduce((a, r) => a + Math.abs(r.total), 0),
  };
}

/**
 * Libro de ventas: DTE autorizados de un mes «YYYY-MM». Las notas de crédito
 * van en el mes en que se emiten y restan, igual que en Reportes y en la
 * partida: sin ellas el IVA débito del libro no cuadra con el del Mayor.
 */
export function libroDeVentas(felDocs = [], mes = null) {
  return felDocs
    .filter((d) => estadoFel(d) === 'certified')
    .filter((d) => !mes || diaDte(d).slice(0, 7) === mes)
    .sort((a, b) => String(a.issuedAt || '').localeCompare(String(b.issuedAt || '')))
    .map((d) => (esNota(d.dteType) ? {
      ...d,
      taxableAmount: -Number(d.taxableAmount || 0),
      exemptAmount: -Number(d.exemptAmount || 0),
      tax: -Number(d.tax || 0),
      total: -Number(d.total || 0),
    } : d));
}

/** Meses con DTE, el más reciente primero. */
export const mesesConDte = (felDocs = []) =>
  [...new Set(felDocs.map((d) => diaDte(d).slice(0, 7)).filter(Boolean))].sort().reverse();

/** El estado FEL de una venta en texto, como lo dice su flag (FelFlag.jsx). */
export function textoFel(row, t) {
  if (row.simulada && ['certified', 'annulled'].includes(row.felState)) return t('shell.felSimulated', 'FEL simulado');
  if (row.felState === 'certified') return 'FEL';
  if (row.felState === 'annulled') return t('billing.fel.annulled', 'FEL anulado');
  if (row.felState === 'pending') return t('billing.fel.pending', 'FEL en proceso');
  if (row.felState === 'rejected') return t('billing.fel.rejected', 'FEL rechazada');
  if (row.felState === 'discarded') return t('billing.fel.discarded', 'No se emitió');
  if (row.felState === 'other') return estadoDe('dte', row.fel?.status, t).label;
  return t('billing.fel.none', 'Sin FEL');
}

/** El libro como tabla para exportar (ver lib/exportar.js). */
export function bloqueLibro(docs, t) {
  // Sin el «|| 0» final, un -0 saldría como «-0.00».
  const num = (v) => Number(v || 0) || 0;
  const total = (k) => num(docs.reduce((a, d) => a + num(d[k]), 0));
  return {
    titulo: t('billing.tabs.book', 'Libro de ventas'), moneda: [8, 9, 10, 11], sinSimbolo: true,
    cabeceras: ['No.', t('common.date', 'Fecha'), t('common.type', 'Tipo'), t('billing.book.series', 'Serie'), t('billing.book.number', 'Número'), 'UUID',
      t('billing.book.nit', 'NIT receptor'), t('billing.receptor', 'Receptor'), t('billing.book.taxable', 'Afecto'), t('billing.book.exempt', 'Exento'),
      t('common.iva', 'IVA'), t('common.total', 'Total')],
    filas: docs.map((d, i) => [i + 1, diaDte(d), d.dteType || 'FACT', d.series || '', d.number || '', d.uuid || '',
      d.receptorNit || 'CF', d.receptorName || '', num(d.taxableAmount), num(d.exemptAmount), num(d.tax), num(d.total)]),
    totales: ['', '', '', '', '', '', '', t('ledger.totals', 'TOTALES'), total('taxableAmount'), total('exemptAmount'), total('tax'), total('total')],
  };
}
