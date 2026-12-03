// Insumos usados en la cita (fase 2a de insumos clínicos). La lista vive en la
// cita: el médico (o quien tenga permiso) la llena y la cierra; la recepción
// la ve para cobrar. Cerrar con renglones descuenta la existencia; cerrar sin
// insumos solo deja constancia. Se factura solo con la lista cerrada.
import { hasPerm } from './patients.js';

export const SUPPLY_STATUS = {
  pendiente:   { label: 'Pendiente',   badge: 'warning', icon: 'clock' },
  registrados: { label: 'Registrados', badge: 'success', icon: 'check' },
  sin_insumos: { label: 'Sin insumos', badge: 'neutral', icon: 'check' },
};

/** La sección se ve con la cita atendida (o por atender) o cuando ya tiene algo. */
export const ATTENDED = ['en_sala', 'en_atencion', 'completada'];

export function showSupplies(appointment) {
  if (!appointment) return false;
  if (appointment.status === 'cancelada' || appointment.status === 'no_asistio') return false;
  return ATTENDED.includes(appointment.status)
    || (appointment.suppliesStatus != null && appointment.suppliesStatus !== 'pendiente');
}

/** Ver: quien registra insumos o quien cobra. Crear: registrar y cerrar. Editar: reabrir. */
export function supplyPerms(perms = []) {
  return {
    ver: hasPerm(perms, 'salud_supplies', 'ver') || hasPerm(perms, 'salud_billing', 'ver'),
    crear: hasPerm(perms, 'salud_supplies', 'crear'),
    editar: hasPerm(perms, 'salud_supplies', 'editar'),
  };
}

const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

/** «Bodega Central · Consultorio 2» o «Bodega Central · Bodega». */
export function supplyPlace(item, t = (k, d) => d) {
  if (!item) return '';
  const lugar = item.locationName || t('supplies.warehouse', 'Bodega');
  return item.branchName ? `${item.branchName} · ${lugar}` : lugar;
}

/** Con la lista abierta: lo disponible ahí no alcanza para lo registrado. */
export function isShort(item) {
  return item?.available != null && Number(item.available) < Number(item.quantity);
}

/** «Lote A12 · 3» por lote, ya cerrada la lista; el lote elegido o «automático» mientras está abierta. */
export function lotSummary(item, t = (k, d) => d) {
  if (item?.used?.length) {
    return item.used.map((u) => (u.code ? `${t('lots.lot', 'Lote')} ${u.code} · ${num(u.quantity)}` : num(u.quantity))).join(' / ');
  }
  if (!item?.usesLots) return '';
  return item.lotCode ? `${t('lots.lot', 'Lote')} ${item.lotCode}` : t('supplies.autoLot', 'Lote automático: el que vence primero');
}

/** Cuántos renglones no alcanzan: cerrar fallaría. */
export function shortages(view) {
  return (view?.items ?? []).filter(isShort).length;
}

// ── Kit por tipo de cita (fase 2d) ───────────────────────────────────
// Un atajo para llenar la lista: lo que suele usarse en un tipo de cita. Al
// aplicarlo se agrega lo que falta y se ajusta como cualquier renglón.

export const MAX_KIT = 40;

const cantidad = (v) => {
  const x = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(x) ? x : NaN;
};

/** El kit del servidor como filas editables. */
export function kitRows(items = []) {
  return items.map((k) => ({
    productId: k.productId, name: k.productName, sku: k.sku, unit: k.unit,
    quantity: String(Number(k.quantity)), usable: k.usable !== false,
  }));
}

/** Agrega un insumo al kit; si ya está, no lo repite. */
export function addKitRow(rows = [], product, quantity = '1') {
  if (!product || rows.length >= MAX_KIT || rows.some((r) => String(r.productId) === String(product.id))) return rows;
  return [...rows, { productId: product.id, name: product.name, sku: product.sku, unit: product.unit, quantity: String(quantity), usable: true }];
}

/** Lo que se guarda: producto y cantidad. */
export function kitPayload(rows = []) {
  return rows.map((r) => ({ productId: Number(r.productId), quantity: cantidad(r.quantity) }));
}

/** Los insumos del kit con una cantidad que no sirve. */
export function kitErrors(rows = []) {
  return rows.filter((r) => !(cantidad(r.quantity) > 0) || cantidad(r.quantity) > 99999).map((r) => r.productId);
}
