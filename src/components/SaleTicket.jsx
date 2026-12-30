// Stackline — Ticket de venta (POS y Facturación)
//
// Pinta el ticket que arma el backend con los datos reales de la venta
// (GET /api/sales/{id}/ticket): empresa y NIT de la configuración, sucursal,
// cajero, cliente, líneas, totales y el DTE si se certificó. Antes el ticket
// traía todo eso escrito a mano —«Stackline · TIENDA», un NIT, un cajero y una
// autorización SAT inventados— y no se podía entregar a un cliente.
//
// SaleReceiptDialog es la vista al terminar la venta, con Imprimir, Descargar
// PDF y Enviar por correo.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import { getSaleTicket, getSaleTicketPdf, sendSaleTicket } from '../api/pos.js';
import {
  Q, abrirVentanaTicket, archivoTicket, cantidad, correoValido, desglosePagos, descargarBlob, escribirTicket, huboEfectivo,
  imprimirTicket, nombreTipo,
} from '../lib/saleTicket.js';
import { esNota, estadoFel, porCertificar } from '../lib/billing.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { fechaDia } from '../lib/periods.js';

/**
 * El papel del ticket. `extras` trae lo que no se guarda en la venta pero sí
 * va impreso: con cuánto pagó en efectivo y el cambio. Con pago dividido
 * (o una forma con autorización), cada forma va con su monto y referencia.
 */
export function SaleTicketPaper({ ticket, extras = null }) {
  const { t } = useTranslation();
  const fecha = ticket.saleDate ? new Date(ticket.saleDate) : null;
  const contacto = [ticket.companyNit && `NIT ${ticket.companyNit}`, ticket.companyPhone && `Tel ${ticket.companyPhone}`]
    .filter(Boolean).join(' · ');
  const nota = esNota(ticket.docType);
  const metodo = ticket.credit
    ? (nota ? t('saleTicket.toAccount', 'SU CUENTA') : 'CRÉDITO')
    : String(ticket.paymentMethod || '—').toUpperCase();
  const pago = nota ? t('saleTicket.refundedTo', 'Devuelto en') : t('saleTicket.payment', 'Pago');
  const desglose = desglosePagos(ticket);
  const efectivo = Boolean(extras) && huboEfectivo(ticket);
  const fel = ticket.fel;
  const enProceso = porCertificar(estadoFel(fel));
  const puntos = ticket.loyalty;
  const anulada = String(ticket.status || '').toLowerCase() === 'cancelled';
  const fiado = ticket.onCredit;
  // `discountTotal` ya trae lo canjeado: va en su propia línea.
  const descuento = Number(((Number(ticket.discountTotal) || 0) - (nota ? 0 : Number(puntos?.discount) || 0)).toFixed(2));

  return (
    <div className="ticket">
      <div className="center">
        <div className="biz-name">{ticket.companyName}</div>
        <div className="biz-info">
          {ticket.legalName && <>{ticket.legalName}<br /></>}
          {ticket.branchName && <>{ticket.branchName}<br /></>}
          {ticket.companyAddress && <>{ticket.companyAddress}<br /></>}
          {contacto}
        </div>
      </div>
      <div className="sep"></div>
      {/* Anulada se puede reimprimir (auditoría), pero que no se confunda con un comprobante vigente. */}
      {anulada && (
        <>
          <div className="center ticket-void">*** {t('saleTicket.void', 'ANULADA')} ***</div>
          {ticket.voidReason && <div className="center ticket-fel">{t('saleTicket.voidReason', 'Motivo')}: {ticket.voidReason}</div>}
          <div className="sep"></div>
        </>
      )}
      <div className="row"><span>{nombreTipo(ticket.docType)}</span><span>{ticket.docNumber}</span></div>
      {fecha && (
        <div className="row">
          <span>{t('common.date', 'Fecha')}</span>
          <span>{fecha.toLocaleDateString('es-GT')} {fecha.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      )}
      {ticket.cashier && <div className="row"><span>{t('saleTicket.cashier', 'Cajero')}</span><span>{ticket.cashier}</span></div>}
      <div className="row"><span>{t('common.client', 'Cliente')}</span><span>{ticket.clientName}</span></div>
      <div className="row"><span>NIT</span><span>{ticket.clientNit}</span></div>
      {/* Una nota tiene que decir qué factura cambia; sin eso no sirve de comprobante. */}
      {ticket.relatedDocNumber && (
        <>
          <div className="row"><span>{t('saleTicket.modifies', 'Modifica')}</span><span>{ticket.relatedDocNumber}</span></div>
          {ticket.reason && <div className="ticket-fel">{t('saleTicket.voidReason', 'Motivo')}: {ticket.reason}</div>}
        </>
      )}
      <div className="sep"></div>
      <div className="row ticket-head"><span>{t('saleTicket.description', 'DESCRIPCIÓN')}</span><span>{t('saleTicket.total', 'TOTAL')}</span></div>
      <div className="sep ticket-sep-solid"></div>
      {(ticket.lines || []).map((l, i) => (
        <div key={i} className="item-row">
          <div>{l.description}</div>
          <div>{Q(l.total)}</div>
          <div className="meta">
            {cantidad(l.quantity)} {l.unit || 'u'} x {Q(l.unitPrice)}
            {Number(l.discount) > 0
              ? ` · ${l.discountSource === 'anticipo' ? t('saleTicket.creditShort', 'anticipo') : t('saleTicket.discountShort', 'desc.')} ${Q(l.discount)}`
              : ''}
          </div>
        </div>
      ))}
      <div className="sep"></div>
      <div className="row"><span>{t('common.subtotal', 'Subtotal')}</span><span>{Q(ticket.subtotal)}</span></div>
      {descuento > 0 && (
        <div className="row"><span>{t('saleTicket.discount', 'Descuento')}</span><span>-{Q(descuento)}</span></div>
      )}
      {puntos?.redeemed > 0 && !nota && (
        <div className="row"><span>{t('saleTicket.pointsRedeemed', 'Canje de {{n}} puntos', { n: puntos.redeemed })}</span><span>-{Q(puntos.discount)}</span></div>
      )}
      <div className="row"><span>{t('saleTicket.taxable', 'Gravable')}</span><span>{Q(ticket.taxableBase)}</span></div>
      <div className="row"><span>{t('common.iva', 'IVA')} {cantidad(ticket.taxRate)}%</span><span>{Q(ticket.tax)}</span></div>
      <div className="sep"></div>
      <div className="row ticket-total"><span>{t('saleTicket.total', 'TOTAL')}</span><span>{Q(ticket.total)}</span></div>
      <div className="sep"></div>
      {desglose.length ? (
        <>
          <div className="row"><span>{pago}: {metodo}</span><span>{Q(ticket.total)}</span></div>
          {desglose.map((p, i) => (
            <div key={i} className="row ticket-pay">
              <span>{etiquetaMetodoPago(p.method, t)}{p.reference ? ` · ${t('saleTicket.ref', 'Ref.')} ${p.reference}` : ''}</span>
              <span>{Q(p.amount)}</span>
            </div>
          ))}
          {efectivo && <div className="row"><span>{t('saleTicket.cashReceived', 'Efectivo recibido')}</span><span>{Q(extras.cashGiven)}</span></div>}
        </>
      ) : (
        <div className="row">
          <span>{pago}: {metodo}</span>
          <span>{Q(efectivo ? extras.cashGiven : ticket.total)}</span>
        </div>
      )}
      {efectivo && <div className="row"><span>{t('pos.change', 'Cambio')}</span><span>{Q(extras.change)}</span></div>}
      {fiado?.dueDate && <div className="ticket-due">{t('saleTicket.creditDue', 'Al crédito, vence el {{date}}', { date: fechaDia(fiado.dueDate) })}</div>}
      {/* La firma de lo que se llevó fiado; una anulada ya no se cobra. */}
      {fiado?.signature && !anulada && (
        <div className="ticket-sign">{t('saleTicket.signature', 'Recibí conforme: {{name}}', { name: ticket.clientName })}</div>
      )}
      <div className="sep"></div>
      {puntos && !nota && (
        <>
          {puntos.earned > 0 && <div className="row"><span>{t('saleTicket.pointsEarned', 'Puntos ganados')}</span><span>{puntos.earned}</span></div>}
          <div className="row"><span>{t('saleTicket.pointsBalance', 'Puntos disponibles')}</span><span>{puntos.balance}</span></div>
          <div className="sep"></div>
        </>
      )}
      <div className="center ticket-fel">
        {fel ? (
          <>
            {fel.mode === 'pruebas' && <><b>{t('saleTicket.testDocument', 'DOCUMENTO DE PRUEBA, SIN VALIDEZ FISCAL')}</b><br /></>}
            DTE-FEL {fel.dteType || ''}
            {fel.series && <> · {t('saleTicket.series', 'Serie')} {fel.series}</>}
            {fel.number && <> · No. {fel.number}</>}
            {fel.authorization && <><br />{t('saleTicket.authorization', 'Autorización SAT')}: {fel.authorization}</>}
            {enProceso && (
              <>
                <br /><b>{t('saleTicket.felPending', 'Factura en proceso de certificación.')}</b>
                <br />{t('saleTicket.felPendingAsk', 'Pida su factura con el número {{doc}}.', { doc: ticket.docNumber })}
              </>
            )}
            {fel.resolution && <><br />Resol. SAT {fel.resolution}</>}
            {fel.phrases && <><br />{fel.phrases}</>}
            {fel.certifierName && (
              <>
                <br />{t('saleTicket.certifier', 'Certificador')}: {fel.certifierName} · NIT {fel.certifierNit}
                <br />{t('saleTicket.certifiedAt', 'Certificada')}: {new Date(fel.certifiedAt).toLocaleString('es-GT')}
              </>
            )}
          </>
        ) : t('saleTicket.noFel', 'Documento sin certificación FEL')}
      </div>
      {!nota && (
        <>
          <div className="sep"></div>
          <div className="center ticket-thanks">{t('saleTicket.thanks', '¡GRACIAS POR SU COMPRA!')}</div>
        </>
      )}
    </div>
  );
}

/** Lo que la caja espera la autorización de la SAT antes de imprimir sin ella. */
const ESPERA_FEL = { cada: 1000, veces: 9 };

/**
 * Carga el ticket de una venta. Al cambiar de venta se vacía (no se ve el de
 * la anterior mientras llega el nuevo) y una respuesta que llega tarde, de
 * una venta que ya no está a la vista, se descarta.
 *
 * Con `esperarFel`, mientras la SAT no conteste lo vuelve a pedir unos segundos:
 * `certificando` dice que todavía vale la pena esperar para imprimirlo.
 */
export function useSaleTicket(saleId, { esperarFel = false } = {}) {
  const [state, setState] = useState({ ticket: null, error: null, loading: saleId != null });
  const vigente = useRef(saleId);
  const reload = useCallback(async () => {
    vigente.current = saleId;
    if (saleId == null) { setState({ ticket: null, error: null, loading: false }); return; }
    setState({ ticket: null, error: null, loading: true });
    try {
      const ticket = await getSaleTicket(saleId);
      if (vigente.current === saleId) setState({ ticket, error: null, loading: false });
    } catch (err) {
      if (vigente.current === saleId) setState({ ticket: null, error: err.message, loading: false });
    }
  }, [saleId]);
  useEffect(() => { reload(); }, [reload]);

  const pendiente = esperarFel && estadoFel(state.ticket?.fel) === 'pending';
  const [vencida, setVencida] = useState(null);   // la venta que ya se esperó todo
  useEffect(() => {
    if (!pendiente) return undefined;
    let intentos = 0;
    const reloj = setInterval(async () => {
      intentos += 1;
      if (intentos >= ESPERA_FEL.veces) { clearInterval(reloj); setVencida(saleId); }
      const ticket = await getSaleTicket(saleId).catch(() => null);
      if (ticket && vigente.current === saleId && estadoFel(ticket.fel) !== 'pending') {
        setState({ ticket, error: null, loading: false });
      }
    }, ESPERA_FEL.cada);
    return () => clearInterval(reloj);
  }, [pendiente, saleId]);
  return { ...state, reload, certificando: pendiente && vencida !== saleId };
}

/** El papel mientras carga o si falló, con «Reintentar». */
export function TicketPlaceholder({ error, loading, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="ticket ticket-state" aria-busy={loading}>
      {error ? (
        <>
          <div>{t('saleTicket.loadError', 'No se pudo cargar el ticket.')}</div>
          <div className="meta">{error}</div>
          <Button size="sm" icon="refresh" onClick={onRetry}>{t('saleTicket.retry', 'Reintentar')}</Button>
        </>
      ) : t('saleTicket.loading', 'Cargando ticket…')}
    </div>
  );
}

/** El papel con su carga y su error. */
export function SaleTicketView({ saleId, extras = null }) {
  const { ticket, error, loading, reload } = useSaleTicket(saleId);
  if (ticket) return <SaleTicketPaper ticket={ticket} extras={extras} />;
  return <TicketPlaceholder error={error} loading={loading} onRetry={reload} />;
}

const tituloImpresion = (ticket) => `${nombreTipo(ticket.docType)} ${ticket.docNumber || ''}`.trim();

/**
 * Imprimir directo desde una lista, sin tener el ticket cargado. La ventana se
 * abre en el mismo clic y se llena cuando llega el ticket: abierta después de
 * esperar al servidor, el navegador la toma por un anuncio y la bloquea.
 */
export async function printSaleTicketById(saleId, { pushToast, t } = {}) {
  const tr = t || ((_, d) => d);
  const w = abrirVentanaTicket();
  if (!w) {
    pushToast?.(tr('saleTicket.popupBlocked', 'Permite las ventanas emergentes para imprimir el ticket.'), 'danger');
    return;
  }
  try {
    const ticket = await getSaleTicket(saleId);
    escribirTicket(w, renderToStaticMarkup(<SaleTicketPaper ticket={ticket} />), tituloImpresion(ticket));
  } catch (err) {
    w.close();
    pushToast?.(tr('saleTicket.loadError', 'No se pudo cargar el ticket.') + ' ' + err.message, 'danger');
  }
}

/**
 * Imprimir, Descargar PDF y Enviar por correo de un ticket ya cargado. Lo usan
 * la vista al terminar la venta (panel vertical, con Cerrar) y el detalle de
 * Facturación (en línea).
 */
export function SaleTicketActions({ saleId, ticket, extras = null, pushToast, onClose = null, variant = 'panel', certificando = false }) {
  const { t } = useTranslation();
  const [descargando, setDescargando] = useState(false);
  const [correo, setCorreo] = useState(null);   // null = formulario cerrado
  const [enviando, setEnviando] = useState(false);
  const listo = Boolean(ticket) && !certificando;
  // En la caja se dice qué pasó con la factura; en Facturación ya está en su propia tarjeta.
  const felState = variant === 'panel' && !certificando ? estadoFel(ticket?.fel) : 'none';

  const imprimir = () => {
    const markup = renderToStaticMarkup(<SaleTicketPaper ticket={ticket} extras={extras} />);
    if (!imprimirTicket(markup, tituloImpresion(ticket))) {
      pushToast?.(t('saleTicket.popupBlocked', 'Permite las ventanas emergentes para imprimir el ticket.'), 'danger');
    }
  };

  const descargar = async () => {
    setDescargando(true);
    try {
      descargarBlob(await getSaleTicketPdf(saleId), archivoTicket(ticket));
    } catch (err) {
      pushToast?.(t('saleTicket.pdfError', 'No se pudo descargar el PDF: ') + err.message, 'danger');
    } finally {
      setDescargando(false);
    }
  };

  const enviar = async (e) => {
    e.preventDefault();
    if (!correoValido(correo)) return;
    setEnviando(true);
    try {
      const r = await sendSaleTicket(saleId, correo.trim());
      if (r?.ok) {
        pushToast?.(t('saleTicket.sent', 'Ticket enviado a {{to}}', { to: correo.trim() }), 'success');
        setCorreo(null);
      } else {
        pushToast?.(r?.message || t('saleTicket.sendError', 'No se pudo enviar el ticket.'), 'danger');
      }
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={variant === 'panel' ? 'receipt-actions' : 'receipt-actions-inline'}
      role="group" aria-label={t('pos.receiptActions', 'Acciones del ticket')}>
      {felState === 'pending' && (
        <div className="cfg-note info receipt-fel" role="status">
          {t('saleTicket.felLate', 'La SAT no ha contestado. La venta quedó guardada y su factura se envía sola.')}
        </div>
      )}
      {felState === 'rejected' && (
        <div className="cfg-note warn receipt-fel" role="alert">
          {t('saleTicket.felRejected', 'La SAT no aceptó la factura: {{why}} La venta quedó guardada; corrígela en Facturación.', { why: ticket.fel.error || '' })}
        </div>
      )}
      <Button icon="print" variant={variant === 'panel' ? 'accent' : 'tonal'} disabled={!listo} onClick={imprimir}>
        {certificando ? t('billing.fel.certifying', 'Certificando…')
          : variant === 'panel' ? t('common.print', 'Imprimir') : t('saleTicket.reprint', 'Reimprimir')}
      </Button>
      <Button icon="download" disabled={!listo || descargando} onClick={descargar}>
        {descargando ? t('saleTicket.downloading', 'Descargando…') : t('saleTicket.downloadPdf', 'Descargar PDF')}
      </Button>
      {correo === null ? (
        <Button icon="transfer" disabled={!listo} onClick={() => setCorreo(ticket?.clientEmail || '')}>
          {t('common.sendEmail', 'Enviar por correo')}
        </Button>
      ) : (
        <form className="receipt-email" onSubmit={enviar}>
          <label className="field-label" htmlFor={`receipt-email-${saleId}`}>{t('saleTicket.emailLabel', 'Correo del cliente')}</label>
          <input id={`receipt-email-${saleId}`} className="field-input" type="email" autoFocus value={correo}
            placeholder="cliente@correo.com" onChange={(e) => setCorreo(e.target.value)} />
          <div className="receipt-email-actions">
            <Button type="button" variant="ghost" size="sm" onClick={() => setCorreo(null)} disabled={enviando}>
              {t('common.cancel', 'Cancelar')}
            </Button>
            <Button type="submit" variant="accent" size="sm" icon="check" disabled={!correoValido(correo) || enviando}>
              {enviando ? t('saleTicket.sending', 'Enviando…') : t('saleTicket.send', 'Enviar')}
            </Button>
          </div>
        </form>
      )}
      {onClose && <Button icon="x" variant="ghost" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>}
    </div>
  );
}

/**
 * La vista al terminar la venta: el ticket y sus acciones en un panel sólido
 * (sobre el velo difuminado los botones sueltos se perdían).
 */
export default function SaleReceiptDialog({ saleId, extras = null, pushToast, onClose }) {
  const { ticket, error, loading, reload, certificando } = useSaleTicket(saleId, { esperarFel: true });
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="receipt-modal" onClick={(e) => e.stopPropagation()}>
        {ticket
          ? <SaleTicketPaper ticket={ticket} extras={extras} />
          : <TicketPlaceholder error={error} loading={loading} onRetry={reload} />}
        <SaleTicketActions saleId={saleId} ticket={ticket} extras={extras} pushToast={pushToast} onClose={onClose} certificando={certificando} />
      </div>
    </div>
  );
}
