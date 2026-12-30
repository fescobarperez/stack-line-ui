// Stackline — Factura de una venta (POS y Facturación)
//
// La dibuja el backend con los datos reales de la venta y llega como una página
// completa (GET /api/sales/{id}/document). Aquí solo se muestra y se manda a
// imprimir: es la misma del PDF y del correo, con el diseño que toque.
//
// SaleReceiptDialog es la vista al terminar la venta, con Imprimir, Descargar
// PDF y Enviar por correo.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import { getSaleDocument, getSaleTicketPdf, sendSaleTicket } from '../api/pos.js';
import {
  abrirVentanaTicket, archivoTicket, correoValido, descargarBlob, escribirTicket, hojaDe, imprimirTicket, paraPantalla,
} from '../lib/saleTicket.js';
import { estadoFel } from '../lib/billing.js';

/**
 * El papel. Va en un marco porque es una página aparte, con sus propios estilos
 * y sin permiso de ejecutar nada; el marco mide lo que ella ocupe. Una hoja
 * (`paper` carta o media carta) se ve entera, a la escala que quepa.
 */
export function SaleTicketPaper({ html, paper }) {
  const hoja = hojaDe(paper);
  return hoja ? <Hoja html={html} {...hoja} /> : <Rollo html={html} />;
}

function Hoja({ html, ancho, alto }) {
  const { t } = useTranslation();
  const caja = useRef(null);
  const marco = useRef(null);
  const [cabe, setCabe] = useState(ancho);
  const [mide, setMide] = useState(alto);
  useLayoutEffect(() => {
    const medir = () => setCabe(caja.current?.clientWidth || ancho);
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ojo = new ResizeObserver(medir);
    ojo.observe(caja.current);
    return () => ojo.disconnect();
  }, [ancho]);
  const ajustar = () => {
    const pagina = marco.current?.contentDocument?.documentElement;
    // Una venta corta no encoge la hoja: se ve el papel completo.
    if (pagina) setMide(Math.max(Math.ceil(pagina.getBoundingClientRect().height), alto));
  };
  const escala = Math.min(1, cabe / ancho);
  // Las medidas van como atributos: global.css le pone tope al ancho escrito en
  // `style` en pantallas chicas, y la factura saldría cortada.
  return (
    <div ref={caja} className="ticket-sheet">
      <div className="ticket-sheet-paper" style={{ width: ancho * escala, height: mide * escala }}>
        <iframe ref={marco} title={t('saleTicket.document', 'Factura')} srcDoc={paraPantalla(html)} sandbox="allow-same-origin"
          onLoad={ajustar} width={ancho} height={mide} style={{ transform: `scale(${escala})` }} />
      </div>
    </div>
  );
}

function Rollo({ html }) {
  const { t } = useTranslation();
  const marco = useRef(null);
  const ajustar = () => {
    const pagina = marco.current?.contentDocument?.documentElement;
    if (pagina) marco.current.style.height = `${Math.ceil(pagina.getBoundingClientRect().height)}px`;
  };
  return (
    <div className="ticket ticket-doc">
      <iframe ref={marco} title={t('saleTicket.document', 'Factura')} srcDoc={paraPantalla(html)}
        sandbox="allow-same-origin" onLoad={ajustar} />
    </div>
  );
}

/** Lo que la caja espera la autorización de la SAT antes de imprimir sin ella. */
const ESPERA_FEL = { cada: 1000, veces: 9 };
const SIN_FACTURA = { ticket: null, html: null, paper: null, error: null, loading: false };

/**
 * Carga la factura de una venta: `ticket` son sus datos, `html` el dibujo y `paper` su papel. Al cambiar de venta se vacía (no se ve el de
 * la anterior mientras llega el nuevo) y una respuesta que llega tarde, de
 * una venta que ya no está a la vista, se descarta.
 *
 * Con `esperarFel`, mientras la SAT no conteste lo vuelve a pedir unos segundos:
 * `certificando` dice que todavía vale la pena esperar para imprimirlo.
 */
export function useSaleTicket(saleId, { esperarFel = false, cash = null } = {}) {
  const [state, setState] = useState({ ...SIN_FACTURA, loading: saleId != null });
  const vigente = useRef(saleId);
  const reload = useCallback(async () => {
    vigente.current = saleId;
    if (saleId == null) { setState(SIN_FACTURA); return; }
    setState({ ...SIN_FACTURA, loading: true });
    try {
      const doc = await getSaleDocument(saleId, cash);
      if (vigente.current === saleId) setState({ ...SIN_FACTURA, ...doc });
    } catch (err) {
      if (vigente.current === saleId) setState({ ...SIN_FACTURA, error: err.message });
    }
  }, [saleId, cash]);
  useEffect(() => { reload(); }, [reload]);

  const pendiente = esperarFel && estadoFel(state.ticket?.fel) === 'pending';
  const [vencida, setVencida] = useState(null);   // la venta que ya se esperó todo
  useEffect(() => {
    if (!pendiente) return undefined;
    let intentos = 0;
    const reloj = setInterval(async () => {
      intentos += 1;
      if (intentos >= ESPERA_FEL.veces) { clearInterval(reloj); setVencida(saleId); }
      const doc = await getSaleDocument(saleId, cash).catch(() => null);
      if (doc && vigente.current === saleId && estadoFel(doc.ticket.fel) !== 'pending') setState({ ...SIN_FACTURA, ...doc });
    }, ESPERA_FEL.cada);
    return () => clearInterval(reloj);
  }, [pendiente, saleId, cash]);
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
    const { html, paper } = await getSaleDocument(saleId);
    escribirTicket(w, html, paper);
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
export function SaleTicketActions({ saleId, ticket, html, paper = null, pushToast, onClose = null, variant = 'panel', certificando = false }) {
  const { t } = useTranslation();
  const [descargando, setDescargando] = useState(false);
  const [correo, setCorreo] = useState(null);   // null = formulario cerrado
  const [enviando, setEnviando] = useState(false);
  const listo = Boolean(ticket) && !certificando;
  // En la caja se dice qué pasó con la factura; en Facturación ya está en su propia tarjeta.
  const felState = variant === 'panel' && !certificando ? estadoFel(ticket?.fel) : 'none';

  const imprimir = () => {
    if (!imprimirTicket(html, paper)) {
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
 * (sobre el velo difuminado los botones sueltos se perdían). `cash` es con
 * cuánto pagó en efectivo: no se guarda en la venta, pero sí va impreso.
 */
export default function SaleReceiptDialog({ saleId, cash = null, pushToast, onClose }) {
  const { ticket, html, paper, error, loading, reload, certificando } = useSaleTicket(saleId, { esperarFel: true, cash });
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`receipt-modal${hojaDe(paper) ? ' is-sheet' : ''}`} onClick={(e) => e.stopPropagation()}>
        {ticket
          ? <SaleTicketPaper html={html} paper={paper} />
          : <TicketPlaceholder error={error} loading={loading} onRetry={reload} />}
        <SaleTicketActions saleId={saleId} ticket={ticket} html={html} paper={paper} pushToast={pushToast} onClose={onClose} certificando={certificando} />
      </div>
    </div>
  );
}
