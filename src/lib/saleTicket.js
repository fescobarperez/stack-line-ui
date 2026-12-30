// Factura de venta: textos y utilidades sin React (formato, nombre de archivo,
// descarga e impresión). La dibuja el backend (InvoiceDocument) y llega como una
// página completa: la misma se ve, se imprime y sale en el PDF.

export const Q = (n) =>
  `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Mismo criterio que InvoiceRoll.nombreTipo en el backend. */
export function nombreTipo(docType) {
  switch (String(docType || '').toUpperCase()) {
    case 'FACT': case 'FCAM': return 'FACTURA';
    case 'NCRE': return 'NOTA DE CRÉDITO';
    case 'NDEB': return 'NOTA DE DÉBITO';
    case 'RECI': return 'RECIBO';
    case '': return 'VENTA';
    default: return String(docType).toUpperCase();
  }
}

/**
 * El número que lleva impreso: serie y número de la SAT, o el correlativo mientras no los tenga (los de
 * una certificación simulada son inventados). Mismo criterio que InvoiceText.numero en el backend.
 */
export function numeroTicket(ticket) {
  const f = ticket?.fel;
  return f?.series && f.number && f.mode !== 'simulado' ? `${f.series}-${f.number}` : ticket?.docNumber || null;
}

/** Mismo nombre que SaleTicketService.archivo en el backend. */
export function archivoTicket(ticket) {
  const base = numeroTicket(ticket) || `venta-${ticket?.saleId ?? ''}`;
  return `Ticket-${String(base).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
}

/** Cantidad sin ceros de relleno: 2.000 → «2». */
export const cantidad = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(3)));
};

export const correoValido = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

/** Baja un Blob como archivo. */
export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * La página, para verla en la aplicación: con la letra que ya cargó `index.html`. Impresa usa la
 * del sistema, para que la caja no espere a internet.
 */
export function paraPantalla(html, doc = document) {
  const letra = doc.querySelector('link[rel="stylesheet"][href*="IBM+Plex+Mono"]');
  return letra ? html.replace('</head>', () => `${letra.outerHTML}</head>`) : html;
}

/**
 * Cuánto mide una hoja en la pantalla (96 puntos por pulgada). Los papeles los define el ERP
 * (InvoiceStyle); el rollo no está: mide lo que la venta.
 */
const HOJAS = { half_letter: { ancho: 816, alto: 528 }, letter: { ancho: 816, alto: 1056 } };
export const hojaDe = (paper) => HOJAS[paper] || null;

/** La ventana de impresión: angosta para un rollo, y que quepa el ancho si es una hoja. */
const tamano = (paper) => (hojaDe(paper) ? [900, 1000] : [420, 720]);

/** Abre la ventana de impresión vacía (en el mismo clic, para que no la bloqueen). */
export function abrirVentanaTicket() {
  const w = window.open('', '_blank', 'width=420,height=720');
  if (w?.document) {
    w.document.write('<!doctype html><title>Ticket</title><p style="font-family:sans-serif;padding:16px">Cargando ticket…</p>');
  }
  return w || null;
}

/** Escribe la página en la ventana y la manda a imprimir. Con `paper` la ajusta a su tamaño. */
export function escribirTicket(w, html, paper) {
  if (hojaDe(paper)) w.resizeTo?.(...tamano(paper));
  w.document.open();
  w.document.write(html.replace('</body>', () => '<script>window.onload=function(){window.focus();window.print();}<\/script></body>'));
  w.document.close();
}

/**
 * Abre una ventana solo con la factura y la manda a imprimir (mismo patrón que
 * el recibo de caja: no se manda la aplicación entera a la impresora).
 * Devuelve false si el navegador bloqueó la ventana.
 */
export function imprimirTicket(html, paper) {
  const [ancho, alto] = tamano(paper);
  const w = window.open('', '_blank', `width=${ancho},height=${alto}`);
  if (!w) return false;
  escribirTicket(w, html);
  return true;
}
