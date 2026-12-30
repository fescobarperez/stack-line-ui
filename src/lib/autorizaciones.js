// Stackline — Lectura de una solicitud de autorización
//
// Una solicitud tiene dos partes que en pantalla se muestran distinto:
//
//   · lo general: quién la pidió, cuándo, dónde y qué nivel exige. Es igual
//     para todas y sale de los campos de la solicitud;
//   · el cuerpo: lo que se va a registrar o modificar. Cambia con el tipo y
//     viene en `payload`, que el motor guarda como texto JSON sin interpretarlo.
//
// Aquí se traduce el cuerpo de cada tipo a una sola forma (título, campos y
// líneas). Un tipo nuevo que no esté en CUERPOS se ve igual, con los datos
// sueltos de su payload.

const NUMERO = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

export const dinero = (n, moneda) =>
  `${!moneda || moneda === 'GTQ' ? 'Q' : moneda} ${Number(n).toLocaleString('es-GT', NUMERO)}`;

export const porcentaje = (n) => `${Number(n).toLocaleString('es-GT', { maximumFractionDigits: 1 })} %`;

export const fechaHora = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-GT')} ${d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })}`;
};

function leerPayload(solicitud) {
  try {
    const p = typeof solicitud?.payload === 'string' ? JSON.parse(solicitud.payload) : solicitud?.payload;
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch {
    return {}; // Ilegible: la solicitud se sigue viendo, solo que sin detalle.
  }
}

const filas = (v) => (Array.isArray(v) ? v : []).filter((f) => f?.label && f.value != null);
/** Quita los campos sin valor: lo que el módulo no mandó no se muestra vacío. */
const campos = (pares) => pares.filter(([, v]) => v != null && v !== '').map(([label, value]) => ({ label, value }));
const monto = (v, moneda) => (v == null || Number.isNaN(Number(v)) ? null : dinero(v, moneda));

const CUERPOS = {
  // Lo que mostraba la tarjeta de TINO, ya con nombres y montos escritos.
  tino_operation: (p, r) => ({
    titulo: p.titulo || null,
    // El monto ya va destacado, y es el que evaluó el ERP: del detalle solo se
    // repite si no coincide, que es justo lo que quien autoriza tiene que ver.
    campos: filas(p.detalle).filter((f) => r.amount == null || f.value !== dinero(r.amount, r.currency)),
    conversacion: p.conversacion ?? null,
  }),

  pos_discount: (p, r, t) => ({
    montoLabel: t('authz.discount', 'Descuento'),
    campos: campos([
      [t('common.client', 'Cliente'), p.cliente],
      [t('authz.subtotal', 'Subtotal de la venta'), monto(p.subtotal, r.currency)],
      [t('authz.items', 'Productos distintos'), Array.isArray(p.lineas) ? null : p.items],
    ]),
    lineas: (Array.isArray(p.lineas) ? p.lineas : []).map((l) => ({
      nombre: l.producto, cantidad: l.cantidad, importe: monto(l.cantidad * l.precio, r.currency),
    })),
  }),

  credit_limit: (p, r, t) => ({
    montoLabel: t('authz.creditSale', 'Venta al crédito'),
    campos: campos([
      [t('common.client', 'Cliente'), p.cliente],
      [t('authz.concept', 'Concepto'), p.concepto],
      [t('authz.creditLimit', 'Límite de crédito'), monto(p.limite, r.currency)],
      [t('authz.creditBalance', 'Ya debe'), monto(p.saldo, r.currency)],
    ]),
  }),

  pos_no_stock: (p, r, t) => ({
    montoLabel: t('authz.noStock', 'Valor de lo que no hay'),
    campos: campos([
      [t('common.client', 'Cliente'), p.cliente],
      ...(Array.isArray(p.faltan) ? p.faltan : []).map((f) => [
        f.producto, t('authz.noStockLine', 'Hay {{hay}} y se piden {{pedido}}', { hay: f.hay, pedido: f.pedido }),
      ]),
    ]),
  }),

  project_overrun: (p, r, t) => ({
    montoLabel: t('authz.charge', 'Cargo al proyecto'),
    campos: campos([
      [t('authz.project', 'Proyecto'), [p.code, p.name].filter(Boolean).join(' · ')],
      [t('authz.concept', 'Concepto'), p.concepto],
      [t('authz.contracted', 'Contratado'), monto(p.contracted, r.currency)],
      [t('authz.executed', 'Ejecutado antes de este cargo'), monto(p.executed, r.currency)],
    ]),
  }),

  project_overbill: (p, r, t) => ({
    montoLabel: t('authz.invoice', 'Factura por emitir'),
    campos: campos([
      [t('authz.project', 'Proyecto'), [p.code, p.name].filter(Boolean).join(' · ')],
      [t('authz.concept', 'Concepto'), p.concepto],
      [t('authz.contracted', 'Contratado'), monto(p.contracted, r.currency)],
      [t('authz.invoiced', 'Facturado antes de esta'), monto(p.invoiced, r.currency)],
    ]),
  }),
};

/** «projectId» → «Project id»: para los tipos que esta pantalla no conoce. */
const legible = (clave) => {
  const s = clave.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const generico = (p) => ({
  campos: Object.entries(p)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && v !== '')
    .map(([k, v]) => ({ label: legible(k), value: String(v) })),
});

/**
 * El cuerpo de la solicitud: lo que se registra o modifica si se aprueba.
 * @returns {{ titulo: string, montoLabel: string, monto: string|null, campos: {label,value}[],
 *   lineas: {nombre,cantidad,importe?}[], conversacion: any, deTino: boolean }}
 */
export function cuerpoDeSolicitud(r, t) {
  const p = leerPayload(r);
  const c = (CUERPOS[r?.type] || generico)(p, r, t);
  return {
    montoLabel: t('authz.amount', 'Monto'),
    monto: r?.amount == null ? null : dinero(r.amount, r.currency),
    lineas: [],
    conversacion: null,
    ...c,
    titulo: c.titulo || r?.typeName || '—',
    deTino: r?.type === 'tino_operation',
  };
}

/** Lo que se compara en la bandeja: el monto o, si no lo hay, el porcentaje. */
export function valorDeSolicitud(r) {
  if (r.amount != null) return dinero(r.amount, r.currency);
  return r.percent != null ? porcentaje(r.percent) : '—';
}

/** Por qué no pudo hacerse sin preguntar: qué umbral pasó. */
export function porQueRequiere(r, t) {
  if (r.percent == null) return null;
  // El ERP guarda el porcentaje con 999.999 como máximo: de ahí en adelante no
  // se sabe cuánto es, solo que es más.
  const pct = Number(r.percent) >= 999.999 ? t('authz.moreThan', 'más de {{p}}', { p: '999 %' }) : porcentaje(r.percent);
  switch (r.type) {
    case 'tino_operation': return t('authz.whyTino', 'Usaría {{pct}} del tope de TINO', { pct });
    case 'pos_discount': return t('authz.whyDiscount', 'Descuento de {{pct}} sobre la venta', { pct });
    case 'pos_no_stock': return t('authz.whyNoStock', 'No hay existencia para {{pct}} de esos productos', { pct });
    case 'credit_limit': return t('authz.whyCredit', 'Usaría {{pct}} de su límite de crédito', { pct });
    case 'project_overbill': return t('authz.whyOverbill', 'Llevaría lo facturado a {{pct}} de lo contratado', { pct });
    case 'project_overrun': return t('authz.whyProject', 'Llevaría el proyecto a {{pct}} de lo contratado', { pct });
    default: return pct;
  }
}

/**
 * En qué se gastó una aprobada, que vale para una sola operación. null si no
 * aplica: las de TINO las cierra él mismo al registrar.
 */
export function usoDe(r, t) {
  if (r?.status !== 'approved' || r.type === 'tino_operation') return null;
  return r.usedAt ? `${r.usedFor} · ${fechaHora(r.usedAt)}` : t('authz.unused', 'Todavía no se ha usado');
}

/** Quién decidió, cuándo y con qué motivo. null si sigue pendiente. */
export function decisionDe(r) {
  const paso = r?.steps?.at(-1);
  if (!paso || r.status === 'pending') return null;
  return {
    aprobada: paso.decision === 'approved',
    quien: paso.approverName || null,
    cuando: r.resolvedAt || paso.createdAt,
    motivo: paso.comment?.trim() || null,
    enSitio: r.resolutionMode === 'pin',
  };
}
