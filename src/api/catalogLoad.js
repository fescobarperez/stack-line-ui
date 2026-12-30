// Carga del catálogo desde un archivo (Inventario → Cargar catálogo).
import { api } from './client.js';

// Miles de filas: revisarlas o guardar un bloque puede pasar de los 30 segundos normales con mala conexión.
const CON_CALMA = { timeoutMs: 180000 };

export const listCatalogLoads = () => api.get('/api/product-loads', { silent: true });
/** `kind`: create, update, same, error o note (las que traen aviso). */
export const catalogLoadRows = (id, { kind = '', page = 0, size = 25 } = {}) =>
  api.get(`/api/product-loads/${id}/rows?${new URLSearchParams({ kind, page: String(page), size: String(size) })}`, { silent: true, ...CON_CALMA });
/** Revisa el archivo; no guarda ningún producto. */
export const reviewCatalogLoad = (data) => api.post('/api/product-loads', data, { silent: true, ...CON_CALMA });
/** Guarda el siguiente bloque. Se llama hasta que `status` sea done. */
export const saveCatalogLoad = (id) => api.post(`/api/product-loads/${id}/save`, {}, { silent: true, ...CON_CALMA });
export const discardCatalogLoad = (id) => api.del(`/api/product-loads/${id}`, { silent: true });
