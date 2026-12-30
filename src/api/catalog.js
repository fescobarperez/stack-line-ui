// Endpoints del módulo Catálogo (products + categories).
import { api } from './client.js';


// Relación producto ⇄ proveedor (muchos a muchos, tabla product_suppliers).
export const addProductSupplier = (productId, data) =>
  api.post(`/api/products/${productId}/suppliers`, data);
export const updateProductSupplier = (productId, supplierId, data) =>
  api.put(`/api/products/${productId}/suppliers/${supplierId}`, data);
export const removeProductSupplier = (productId, supplierId) =>
  api.del(`/api/products/${productId}/suppliers/${supplierId}`);
// El otro extremo de la relación: qué productos vende un proveedor.
export const listProductsBySupplier = (supplierId) =>
  api.get(`/api/products/by-supplier/${supplierId}`);
// Comparación de precios: por producto y ranking global de proveedores.
export const getSupplierComparison = (productId) =>
  api.get(`/api/products/${productId}/supplier-comparison`);
export const getSupplierCatalogSources = (productId) =>
  api.get(`/api/products/${productId}/supplier-sources`);
// Con productId el ranking se limita a los proveedores de ese producto.
export const getSupplierRanking = (productId, limit = 5) =>
  api.get(`/api/products/supplier-ranking?limit=${limit}`
    + (productId != null ? `&productId=${productId}` : ''));
// Categorías
export const listCategories = () => api.get('/api/categories');
export const createCategory = (data) => api.post('/api/categories', data);
export const updateCategory = (id, data) => api.put(`/api/categories/${id}`, data);
export const copyCategory = (id) => api.post(`/api/categories/${id}/copy`, {});
export const deleteCategory = (id) => api.del(`/api/categories/${id}`);

// Productos (paginado: el backend devuelve { content, totalSize, ... })
// `itemType`: 'sellable' | 'raw_material' | 'service'. Sin él devuelve todo.
// El POS pide solo 'sellable': la materia prima se consume y no se vende.
// `review`: 'pending' trae solo los que propuso el asistente y esperan revisión
// (sin él, el catálogo normal: esos no aparecen ni en el POS ni en búsquedas).
// `stock`: 'ok' | 'low' (bajo su mínimo) | 'out'. `sort`: 'price' o 'price,desc';
// por qué se puede ordenar lo dice ProductController en el ERP.
export function listProducts({ search = '', itemType = '', review = '', categoryId = null, stock = '', sort = '', page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  Object.entries({ search, itemType, review, categoryId, stock, sort }).forEach(([k, v]) => { if (v) q.set(k, String(v)); });
  return api.get(`/api/products?${q.toString()}`);
}
/** Cuántos son y cuánto valen: { products, stock, valueCost, valueAvg, valueSale, withAvgCost, otherPurchaseUnit }. */
export function productSummary({ search = '', itemType = '', categoryId = null, stock = '' } = {}) {
  const q = new URLSearchParams();
  Object.entries({ search, itemType, categoryId, stock }).forEach(([k, v]) => { if (v) q.set(k, String(v)); });
  const qs = q.toString();
  return api.get(`/api/products/summary${qs ? `?${qs}` : ''}`);
}
export const productReviewCount = () => api.get('/api/products/review-count');
// data: { action: 'approve', price, categoryId, sku } | { action: 'discard' }
export const reviewProduct = (id, data) => api.post(`/api/products/${id}/review`, data);
export const getProduct = (id) => api.get(`/api/products/${id}`);
export const createProduct = (data) => api.post('/api/products', data);
export const updateProduct = (id, data) => api.put(`/api/products/${id}`, data);
export const moveProduct = (id, categoryId) => api.put(`/api/products/${id}/category`, { categoryId });
export const deleteProduct = (id) => api.del(`/api/products/${id}`);

// Foto del producto (una por producto). data: { imageBase64, imageMime, thumbBase64, thumbMime }
// ya reducida en el navegador (lib/productImage.js). Devuelve { productId, imageVersion }.
export const uploadProductImage = (id, data) => api.put(`/api/products/${id}/image`, data);
export const deleteProductImage = (id) => api.del(`/api/products/${id}/image`);
// size: 'thumb' (240 px, listados y POS) | 'full'. v = imageVersion: con ella el
// navegador la cachea sin volver a pedirla hasta que cambie la foto.
export const getProductImage = (id, { size = 'thumb', v } = {}) =>
  api.get(`/api/products/${id}/image?size=${size}${v != null ? `&v=${v}` : ''}`, { blob: true, silent: true });
