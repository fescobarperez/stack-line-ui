// Endpoints de inventario: existencias, kardex y ajustes.
import { api } from './client.js';
import { rangoDelMes } from '../lib/fechas.js';

export function listStock({ branchId, productId } = {}) {
  const q = new URLSearchParams();
  if (branchId) q.set('branchId', String(branchId));
  if (productId) q.set('productId', String(productId));
  const qs = q.toString();
  return api.get(`/api/stock${qs ? `?${qs}` : ''}`);
}

export function listMovements({ productId, from, to, page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  if (productId) q.set('productId', String(productId));
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  return api.get(`/api/stock/movements?${q.toString()}`);
}

/**
 * Kárdex para la pantalla: los últimos movimientos o, con `mes` (YYYY-MM),
 * todos los de ese mes. El ERP entrega como mucho 100 por página.
 */
export async function listKardex({ mes } = {}) {
  if (!mes) return listMovements();
  const filas = [];
  for (let page = 0; page < 50; page += 1) {
    const r = await listMovements({ ...rangoDelMes(mes), page, size: 100 });
    const nuevas = r?.content ?? [];
    filas.push(...nuevas);
    if (nuevas.length < 100) break;
  }
  return filas;
}

export const createAdjustment = (data) => api.post('/api/stock/adjustments', data);

// ── Lotes y vencimientos ─────────────────────────────────────────────
// Saldos por lote con existencia. Filtros opcionales: branchId, productId,
// days (vencen en esos días o menos, incluye vencidos), expired, q.
export function listLots({ branchId, productId, days, expired, q } = {}) {
  const p = new URLSearchParams();
  if (branchId) p.set('branchId', String(branchId));
  if (productId) p.set('productId', String(productId));
  if (days != null) p.set('days', String(days));
  if (expired) p.set('expired', 'true');
  if (q) p.set('q', q);
  const qs = p.toString();
  return api.get(`/api/stock/lots${qs ? `?${qs}` : ''}`);
}

/** La traza de un lote: cada entrada y salida. */
export const lotMovements = (lotId) => api.get(`/api/stock/lots/${lotId}/movements`);

/** Baja de un lote en una sucursal; sin cantidad, todo lo que hay. */
export const writeOffLot = (lotId, data) => api.post(`/api/stock/lots/${lotId}/write-off`, data);

/** activo · cuarentena · retirado. */
export const setLotStatus = (lotId, status, note) => api.put(`/api/stock/lots/${lotId}/status`, { status, note });

// ── Ubicaciones, reabastecer, mínimos y alertas ──────────────────────
/** Consultorios u otros puntos con existencias propias (sin ubicación = la bodega de la sucursal). */
export const listLocations = () => api.get('/api/stock/locations');
export const createLocation = (data) => api.post('/api/stock/locations', data);
export const updateLocation = (id, data) => api.put(`/api/stock/locations/${id}`, data);

/** De la bodega a un consultorio (o entre ubicaciones de la misma sucursal). */
export const relocateStock = (data) => api.post('/api/stock/relocations', data);

/** Mínimo y punto de reorden del producto por sucursal y ubicación. */
export const listLevels = (productId) => api.get(`/api/stock/levels?productId=${productId}`);
export const saveLevels = (productId, levels) => api.put(`/api/stock/levels?productId=${productId}`, { levels });

/** El centro de alertas: { summary, actionable, items }. */
export const getStockAlerts = () => api.get('/api/stock/alerts');

// «Enviarme una prueba» del resumen de alertas por WhatsApp (fase 4b): al usuario de la sesión.
export const testInventoryWhatsapp = () => api.post('/api/stock/alerts/whatsapp-test', {});
