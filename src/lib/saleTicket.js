// Ticket de venta: textos y utilidades sin React (formato, nombre de archivo,
// descarga e impresión). El ticket se arma en el backend con los datos reales
// de la venta (GET /api/sales/{id}/ticket); antes la pantalla los traía
// inventados (empresa, NIT, cajero, autorización SAT).

export const Q = (n) =>
  `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Mismo criterio que SaleTicketService.nombreTipo en el backend. */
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

/** Mismo nombre que SaleTicketService.archivo en el backend. */
export function archivoTicket(ticket) {
  const base = ticket?.docNumber || `venta-${ticket?.saleId ?? ''}`;
  return `Ticket-${String(base).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
}

/** Cantidad sin ceros de relleno: 2.000 → «2». */
export const cantidad = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(3)));
};

/**
 * Las formas de pago que se detallan en el ticket (mismo criterio que
 * SaleTicketService.desglose): todas si son varias; una sola solo si lleva
 * autorización o referencia. Al crédito, ninguna.
 */
export function desglosePagos(ticket) {
  const pagos = ticket?.payments ?? [];
  if (ticket?.credit || !pagos.length) return [];
  if (pagos.length === 1 && !String(pagos[0].reference || '').trim()) return [];
  return pagos;
}

/** Hubo efectivo en la venta: contra eso van lo recibido y el cambio. */
export function huboEfectivo(ticket) {
  if (ticket?.credit) return false;
  const pagos = ticket?.payments ?? [];
  if (pagos.length) return pagos.some((p) => String(p.method).toLowerCase() === 'efectivo');
  return String(ticket?.paymentMethod || '').toLowerCase() === 'efectivo';
}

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
 * Las reglas de estilo del ticket (.ticket …) de las hojas cargadas, para la
 * ventana de impresión. Así el impreso usa el mismo diseño que la pantalla
 * sin copiar el CSS. Una hoja de otro origen (fuentes) no deja leer sus
 * reglas: se salta.
 */
export function estilosDelTicket(doc = document) {
  const reglas = [];
  for (const hoja of Array.from(doc.styleSheets || [])) {
    let lista;
    try { lista = hoja.cssRules; } catch { continue; }
    for (const r of Array.from(lista || [])) {
      if (r.selectorText && r.selectorText.includes('.ticket')) reglas.push(r.cssText);
    }
  }
  return reglas.join('\n');
}

/** Abre la ventana de impresión vacía (en el mismo clic, para que no la bloqueen). */
export function abrirVentanaTicket() {
  const w = window.open('', '_blank', 'width=420,height=720');
  if (w?.document) {
    w.document.write('<!doctype html><title>Ticket</title><p style="font-family:sans-serif;padding:16px">Cargando ticket…</p>');
  }
  return w || null;
}

/** Escribe el ticket en la ventana con los estilos de la pantalla y la manda a imprimir. */
export function escribirTicket(w, markup, titulo = 'Ticket') {
  const css = estilosDelTicket();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(titulo)}</title>
    <style>
      :root { --font-mono: "IBM Plex Mono", ui-monospace, Menlo, monospace; }
      @page { size: 80mm auto; margin: 0; }
      html, body { margin: 0; background: #fff; }
      ${css}
      /* En papel: sin sombra ni dientes de la vista en pantalla, al ancho del rollo. */
      .ticket { box-shadow: none !important; border-radius: 0 !important; width: 72mm !important; margin: 0 auto; }
      .ticket::before, .ticket::after { display: none !important; }
    </style></head><body>${markup}<script>window.onload=function(){window.focus();window.print();}<\/script></body></html>`);
  w.document.close();
}

/**
 * Abre una ventana solo con el ticket y la manda a imprimir (mismo patrón que
 * el recibo de caja: no se manda la aplicación entera a la impresora).
 * Devuelve false si el navegador bloqueó la ventana.
 */
export function imprimirTicket(markup, titulo = 'Ticket') {
  const w = window.open('', '_blank', 'width=420,height=720');
  if (!w) return false;
  escribirTicket(w, markup, titulo);
  return true;
}
