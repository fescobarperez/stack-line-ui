// Endpoints del POS: cajas y ventas.
import { api } from './client.js';

// Cajas / turnos
export const listCashRegisters = (status) =>
  api.get(`/api/cash-registers${status ? `?status=${encodeURIComponent(status)}` : ''}`);
export const getCashRegister = (id) => api.get(`/api/cash-registers/${id}`);
export const openCashRegister = (data) => api.post('/api/cash-registers/open', data);
export const closeCashRegister = (id, data) => api.put(`/api/cash-registers/${id}/close`, data);
// Turnos abiertos de días anteriores: bloquean abrir hasta cuadrarlos.
export const listPendingRegisters = () => api.get('/api/cash-registers/pending');

// Cajas físicas (estaciones de cobro). Una sucursal tiene N; cada una la ocupa
// un cajero a la vez, y `openSessionId` dice si está tomada ahora mismo.
export const listCashPoints = (branchId) =>
  api.get(`/api/cash-points${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`);
/** Detalle de un turno: cifras derivadas y sus ultimas ventas. */
export const getCashRegisterDetail = (id) => api.get(`/api/cash-registers/${id}/detail`);
export const createCashPoint = (data) => api.post('/api/cash-points', data);
export const updateCashPoint = (id, data) => api.put(`/api/cash-points/${id}`, data);
export const deleteCashPoint = (id) => api.del(`/api/cash-points/${id}`);

// Ventas
export function listSales({ page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  return api.get(`/api/sales?${q.toString()}`);
}
export const getSale = (id) => api.get(`/api/sales/${id}`);
export const createSale = (data) => api.post('/api/sales', data);

/**
 * La factura como la dibuja el ERP → { ticket, html }: los datos con que se hizo y la página lista
 * para verla o imprimirla. `cash` es con cuánto pagó en efectivo, que no se guarda en la venta.
 */
export const getSaleDocument = (id, cash = null) =>
  api.get(`/api/sales/${id}/document${cash == null ? '' : `?cash=${cash}`}`, { silent: true });
export const getSaleTicketPdf = (id) => api.get(`/api/sales/${id}/ticket.pdf`, { blob: true });
/**
 * Anula la venta de punta a punta: DTE, partida, inventario, caja abierta y
 * promociones. El motivo es obligatorio.
 */
export const voidSale = (id, reason) => api.post(`/api/sales/${id}/void`, { reason });
/** → { ok, message }: el SMTP de la empresa puede no estar configurado. */
export const sendSaleTicket = (id, to) => api.post(`/api/sales/${id}/send-email`, { to });

/** Registra que el impreso original salió hacia el cliente. */
export const deliverSale = (id, deliveredTo) =>
  api.post(`/api/sales/${id}/deliver`, { deliveredTo: deliveredTo || null });

/** Cómo vende la caja (Configuración → Punto de venta): si fía y qué hace sin existencia. */
export const getPosOptions = () => api.get('/api/pos/options', { silent: true });
/** El límite, el saldo y el vencimiento de un cliente, y si se le puede vender al crédito en la caja. */
export const getPosCredit = (clientId) => api.get(`/api/pos/credit?clientId=${encodeURIComponent(clientId)}`, { silent: true });

// El buscador de la caja: por código de barras, SKU, nombre, marca, categoría…
// Sin `q` salen primero los más vendidos de la sucursal. Con `ids`, justo esos.
// Con `clientId`, cada uno trae en `tiers` los precios de ese cliente.
export function listPosProducts({ q = '', categoryId, branchId, clientId, ids = [], page = 0, size = 40 } = {}) {
  const p = new URLSearchParams({ page: String(page), size: String(size) });
  if (q) p.set('q', q);
  if (categoryId != null) p.set('categoryId', String(categoryId));
  if (branchId != null) p.set('branchId', String(branchId));
  if (clientId != null) p.set('clientId', String(clientId));
  ids.forEach((id) => p.append('ids', String(id)));
  return api.get(`/api/pos/products?${p.toString()}`);
}
