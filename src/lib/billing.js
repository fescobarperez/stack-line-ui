// Facturación unificada (ventas + FEL): formas de los datos y cálculos, sin
// React, para probarlos solos.
import { fechaISO, hoyISO } from './fechas.js';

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

/** Estado FEL de una venta: none (sin DTE), certified, annulled u other. */
export function estadoFel(fel) {
  if (!fel) return 'none';
  const s = String(fel.status || '').toLowerCase();
  if (s === 'autorizado' || s === 'certified' || s === 'certificada') return 'certified';
  if (s === 'anulado' || s === 'cancelled') return 'annulled';
  return 'other';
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
export function mapVenta(s, fel = null) {
  const nota = esNota(s.docType);
  const signo = nota ? -1 : 1;
  return {
    saleId: s.id,
    id: s.docNumber || `T-${s.id}`,
    docType: s.docType || 'FACT',
    nota,
    series: s.series || null,
    date: fechaCorta(s.saleDate),
    saleDate: s.saleDate || null,
    branch: s.branchName || '—',
    client: s.clientName || fel?.receptorName || 'Consumidor final',
    nit: fel?.receptorNit || (s.clientName ? '—' : 'CF'),
    items: (s.items || []).length,
    pay: s.credit ? 'crédito' : (s.paymentMethod || '—'),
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
  };
}

/** Une ventas y DTE por saleId; si una venta tiene varios, gana el más reciente. */
export function unirVentasYFel(sales = [], felDocs = []) {
  const porVenta = new Map();
  for (const d of felDocs) {
    if (d.saleId == null) continue;
    const prev = porVenta.get(d.saleId);
    if (!prev || (d.id ?? 0) > (prev.id ?? 0)) porVenta.set(d.saleId, d);
  }
  return sales.map((s) => mapVenta(s, porVenta.get(s.id) || null));
}

/** Filtros de la lista de ventas. */
export function filtrarVentas(rows, { search = '', estado = 'all', fel = 'all', pago = 'all', sucursal = '' } = {}) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && ![r.id, r.client, r.nit, r.fel?.uuid, r.fel?.number].some((v) => String(v || '').toLowerCase().includes(q))) return false;
    if (estado === 'vigentes' && r.cancelled) return false;
    if (estado === 'anuladas' && !r.cancelled) return false;
    if (fel === 'con' && r.felState === 'none') return false;
    if (fel === 'sin' && r.felState !== 'none') return false;
    if (pago !== 'all' && String(r.pay).toLowerCase() !== pago) return false;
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

/** El libro en CSV (separado por comas, UTF-8 con BOM para que Excel respete las tildes). */
export function libroCsv(docs) {
  const cel = (v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Sin el «|| 0» final, un -0 saldría como «-0.00».
  const num = (n) => (Number(n || 0) || 0).toFixed(2);
  const filas = [['No.', 'Fecha', 'Tipo', 'Serie', 'Número', 'UUID', 'NIT receptor', 'Receptor', 'Afecto', 'Exento', 'IVA', 'Total']];
  docs.forEach((d, i) => filas.push([
    i + 1, diaDte(d), d.dteType || 'FACT', d.series || '', d.number || '', d.uuid || '',
    d.receptorNit || 'CF', d.receptorName || '', num(d.taxableAmount), num(d.exemptAmount), num(d.tax), num(d.total),
  ]));
  const tot = (k) => num(docs.reduce((a, d) => a + Number(d[k] || 0), 0));
  filas.push(['', '', '', '', '', '', '', 'TOTALES', tot('taxableAmount'), tot('exemptAmount'), tot('tax'), tot('total')]);
  return '﻿' + filas.map((f) => f.map(cel).join(',')).join('\n');
}
