// La factura de una venta de práctica. La de verdad la dibuja el ERP (InvoiceRoll)
// con la venta guardada, y esta no se guarda: se arma aquí con el mismo aspecto y
// solo con lo que una práctica puede traer. Va en español, como toda factura.
import { fechaDia } from '../lib/periods.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { Q, cantidad, nombreTipo } from '../lib/saleTicket.js';

const ESTILO = `
  @page { size: 80mm auto; margin: 0; }
  html, body { margin: 0; background: #fff; }
  body { padding: 16px 14px; color: #111; font: 11px/1.43 "IBM Plex Mono", "JetBrains Mono", ui-monospace, Menlo, monospace; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 0; vertical-align: top; }
  td + td { padding-left: 8px; text-align: right; }
  .c { text-align: center; }
  .sep { border-top: 1px dashed #999; margin: 8px 0; }
  .raya { border-top: 1px solid #999; }
  .negocio { font-weight: bold; font-size: 14px; letter-spacing: 0.06em; }
  .anulada { font-weight: bold; font-size: 13px; letter-spacing: 0.1em; color: #b3261e; }
  .b td, .vence { font-weight: bold; }
  .det td, .pago td { font-size: 9.5px; color: #555; }
  .det td { padding-top: 2px; }
  .det + tr td { padding-top: 4px; }
  .total td { font-weight: bold; font-size: 13px; }
  .firma { border-top: 1px solid #111; margin: 48px 8px 8px; padding-top: 4px; font-size: 10px; text-align: center; }
  .fel { font-size: 9px; line-height: 1.5; }
  @media print { body { width: 72mm; margin: 0 auto; padding: 16px 0; line-height: normal; } }`;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fila = (izq, der, clase = '') => `<tr class="${clase}"><td>${esc(izq)}</td><td>${esc(der)}</td></tr>`;
const SEP = '<div class="sep"></div>';
const FECHA = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/** Las formas de pago que se detallan: varias, o una sola con su referencia. */
const desglose = ({ credit, payments: pagos = [] }) => (credit || (pagos.length === 1 && !pagos[0].reference) ? [] : pagos);

function pago(v, recibido) {
  const formas = desglose(v);
  const enEfectivo = v.payments?.length ? v.payments.filter((p) => p.method === 'efectivo').reduce((s, p) => s + p.amount, 0) : v.total;
  const medio = v.credit ? 'CRÉDITO' : formas.length > 1 ? 'MIXTO' : String(v.paymentMethod || '—').toUpperCase();
  return [
    fila(`Pago: ${medio}`, Q(recibido != null && !formas.length ? recibido : v.total)),
    ...formas.map((p) => fila(`${etiquetaMetodoPago(p.method)}${p.reference ? ` · Ref. ${p.reference}` : ''}`, Q(p.amount), 'pago')),
    recibido != null && formas.length ? fila('Efectivo recibido', Q(recibido)) : '',
    recibido != null ? fila('Cambio', Q(recibido - enEfectivo)) : '',
  ].join('');
}

function html(v, recibido) {
  const anulada = v.status === 'cancelled';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(`${nombreTipo(v.docType)} ${v.docNumber}`)}</title><style>${ESTILO}</style></head><body>
    <div class="c"><div class="negocio">${esc(v.companyName)}</div>${v.branchName ? `<div>${esc(v.branchName)}</div>` : ''}</div>${SEP}
    ${anulada ? `<div class="c anulada">*** ANULADA ***</div><div class="c fel">Motivo: ${esc(v.voidReason)}</div>${SEP}` : ''}
    <table>${[
      fila(nombreTipo(v.docType), v.docNumber),
      fila('Fecha', new Date(v.saleDate).toLocaleString('es-GT', FECHA).replace(',', '')),
      fila('Cajero', v.cashier), fila('Cliente', v.clientName), fila('NIT', v.clientNit),
    ].join('')}</table>${SEP}
    <table>${fila('DESCRIPCIÓN', 'TOTAL', 'b')}</table><div class="sep raya"></div>
    <table>${v.lines.map((l) => `${fila(l.description, Q(l.total))}
      <tr class="det"><td colspan="2">${esc(`${cantidad(l.quantity)} ${l.unit || 'u'} x ${Q(l.unitPrice)}${l.discount > 0 ? ` · desc. ${Q(l.discount)}` : ''}`)}</td></tr>`).join('')}</table>${SEP}
    <table>${fila('Subtotal', Q(v.subtotal))}${v.discountTotal > 0 ? fila('Descuento', `-${Q(v.discountTotal)}`) : ''}
      ${fila('Gravable', Q(v.taxableBase))}${fila(`IVA ${v.taxRate}%`, Q(v.tax))}</table>${SEP}
    <table>${fila('TOTAL', Q(v.total), 'total')}</table>${SEP}
    <table>${pago(v, recibido)}</table>
    ${v.onCredit?.dueDate ? `<div class="vence">Al crédito, vence el ${fechaDia(v.onCredit.dueDate)}</div>` : ''}
    ${v.onCredit?.signature && !anulada ? `<div class="firma">Recibí conforme: ${esc(v.clientName)}</div>` : ''}${SEP}
    <div class="c fel">Documento sin certificación FEL</div>${SEP}<div class="c fel">¡GRACIAS POR SU COMPRA!</div></body></html>`;
}

/** Lo que contesta el ERP en /api/sales/{id}/document; en `path` viene con cuánto pagó en efectivo. */
export function documentoDePractica(ticket, path) {
  const recibido = new URLSearchParams(path.split('?')[1]).get('cash');
  return { ticket, html: html(ticket, recibido == null ? null : Number(recibido)) };
}
