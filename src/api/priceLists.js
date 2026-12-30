// Listas de precios: «Mayorista», «Contratista», y los precios propios de cada una.
import { api } from './client.js';

export const listPriceLists = (opts) => api.get('/api/price-lists', opts);
export const createPriceList = (data) => api.post('/api/price-lists', data);
export const updatePriceList = (id, data) => api.put(`/api/price-lists/${id}`, data);
/** Con clientes no se deja borrar: se desactiva. */
export const deletePriceList = (id) => api.del(`/api/price-lists/${id}`);

/** Los productos con precio propio en la lista, por páginas. */
export function listOwnPrices(id, { q = '', page = 0, size = 20 } = {}) {
  const p = new URLSearchParams({ page: String(page), size: String(size) });
  if (q) p.set('q', q);
  return api.get(`/api/price-lists/${id}/prices?${p}`);
}
/** Lo pone o, si ya tenía uno en esa unidad, lo cambia. */
export const setOwnPrice = (id, data) => api.put(`/api/price-lists/${id}/prices`, data);
export const deleteOwnPrice = (id, priceId) => api.del(`/api/price-lists/${id}/prices/${priceId}`);
