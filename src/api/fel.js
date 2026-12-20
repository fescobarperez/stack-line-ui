// Endpoints de Facturación Electrónica (FEL).
import { api } from './client.js';

export function listFelDocuments({ page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  return api.get(`/api/fel/documents?${q.toString()}`);
}
export const getFelDocument = (id) => api.get(`/api/fel/documents/${id}`);
// certify: body { saleId, dteType?, series? } → emite el DTE de una venta.
export const certifyFel = (data) => api.post('/api/fel/certify', data);

// Certificador FEL de la empresa. La contraseña nunca viene en el GET:
// `hasPassword` dice si hay una guardada; mandarla vacía la conserva.
export const getFelSettings = () => api.get('/api/company/fel-settings');
export const saveFelSettings = (data) => api.put('/api/company/fel-settings', data);
// Autentica con lo guardado. Siempre 200: { ok, message }.
export const testFelSettings = () => api.post('/api/company/fel-settings/test', {});
// Nombre fiscal de un NIT según la SAT. Siempre 200: { estado, nit, nombre, mensaje }.
// Silenciosa: se llama al salir del campo y no debe tapar la pantalla.
export const consultarReceptor = (nit, opts = {}) =>
  api.get(`/api/fel/receptor?nit=${encodeURIComponent(nit)}`, { silent: true, ...opts });
