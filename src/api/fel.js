// Endpoints de Facturación Electrónica (FEL).
import { api } from './client.js';

export function listFelDocuments({ page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  return api.get(`/api/fel/documents?${q.toString()}`);
}
export const getFelDocument = (id) => api.get(`/api/fel/documents/${id}`);
// certify: body { saleId, dteType?, series? } → emite el DTE de una venta.
export const certifyFel = (data) => api.post('/api/fel/certify', data);
// Reenvía uno pendiente o rechazado; con { receptorNit, receptorName }, corregido.
// Responde el DTE tal como quedó: puede volver rechazado o seguir pendiente.
export const retryFel = (id, data = {}) => api.post(`/api/fel/documents/${id}/retry`, data);
export const getFelPdf = (id) => api.get(`/api/fel/documents/${id}/pdf`, { blob: true });
export const getFelXml = (id) => api.get(`/api/fel/documents/${id}/xml`, { blob: true });
// El documento con que se anuló: es otro, también firmado. Solo si el DTE trae `annulmentXml`.
export const getFelAnnulmentXml = (id) => api.get(`/api/fel/documents/${id}/annulment-xml`, { blob: true });

// Certificador FEL que la consola de Stackline le asignó a la empresa:
// { provider, providerName, environment, mode, issuerNit, issuerName, establishment, phrases }.
// `mode` dice cómo salen las facturas: simulado, pruebas o produccion.
export const getFelSettings = () => api.get('/api/company/fel-settings');
// Nombre fiscal de un NIT según la SAT. Siempre 200: { estado, nit, nombre, mensaje }.
// Silenciosa: se llama al salir del campo y no debe tapar la pantalla.
export const consultarReceptor = (nit, opts = {}) =>
  api.get(`/api/fel/receptor?nit=${encodeURIComponent(nit)}`, { silent: true, ...opts });
