// Endpoints del Bloque 5 (resto de Wave 2): CxP, devoluciones, cotizaciones,
// toma física, UOM, variantes, centros de costo, auditoría y configuración.
import { api } from './client.js';
import i18n from 'i18next';

function paged({ page = 0, size = 50 } = {}) {
  return new URLSearchParams({ page: String(page), size: String(size) }).toString();
}

// ── CxP: facturas de proveedor y pagos ────────────────────────────────
export const listPurchaseInvoices = (opts) => api.get(`/api/purchase-invoices?${paged(opts)}`);
export const createPurchaseInvoice = (data) => api.post('/api/purchase-invoices', data);
/** Órdenes por facturar, cuentas de gasto y tasa de IVA para capturar una factura. */
export const getSupplierInvoiceForm = () => api.get('/api/purchase-invoices/form');
export const listSupplierPayments = (opts) => api.get(`/api/supplier-payments?${paged(opts)}`);
export const createSupplierPayment = (data) => api.post('/api/supplier-payments', data);
/** De qué cuentas puede salir un pago → { banks, cash }. */
export const listSupplierPaymentAccounts = () => api.get('/api/supplier-payments/accounts');

// ── Devoluciones: notas de crédito ────────────────────────────────────
export const listCreditNotes = (opts) => api.get(`/api/credit-notes?${paged(opts)}`);
export const getCreditNote = (id) => api.get(`/api/credit-notes/${id}`);
// Una nota sale siempre de una venta: se busca, se ve qué queda por devolver y se emite.
export const searchReturnableSales = (q = '') => api.get(`/api/credit-notes/sales${q ? `?q=${encodeURIComponent(q)}` : ''}`);
export const getReturnableSale = (saleId) => api.get(`/api/credit-notes/sales/${saleId}`);
export const createCreditNote = (data) => api.post('/api/credit-notes', data);
export const retryCreditNoteFel = (id, data) => api.put(`/api/credit-notes/${id}/fel`, data || {});

// ── Cotizaciones (a cliente) y RFQ (a proveedor) vía partyType ────────
export const listQuotes = ({ partyType, ...opts } = {}) =>
  api.get(`/api/quotes?${paged(opts)}${partyType ? `&partyType=${partyType}` : ''}`);
export const getQuote = (id) => api.get(`/api/quotes/${id}`);
export const createQuote = (data) => api.post('/api/quotes', data);
export const updateQuote = (id, data) => api.put(`/api/quotes/${id}`, data);
export const updateQuoteStatus = (id, data) => api.put(`/api/quotes/${id}/status`, data);
// Ciclo del asistente: abrir el detalle de un prospecto lo toma (pasa a
// borrador a nombre del vendedor) y el cliente ya no puede reabrirlo.
export const takeQuote = (id) => api.post(`/api/quotes/${id}/take`, {});
// Solicitudes de cambio del cliente y el «Aplicar» del vendedor.
export const listQuoteChangeRequests = (id) => api.get(`/api/quotes/${id}/change-requests`);
export const applyQuoteChangeRequests = (id, data) => api.post(`/api/quotes/${id}/change-requests/apply`, data);
// Motivos de rechazo/ajuste: los de la empresa o los de por defecto.
export const listChangeRequestReasons = (id) => api.get(`/api/quotes/${id}/change-requests/reasons`);

// Gastos/cargos de la cotización (fixed/percent). Cada llamada devuelve el
// resumen recalculado { materialsCost, fixedTotal, subtotalCost, percentTotal, total, charges[] }.
export const getQuoteCharges = (id) => api.get(`/api/quotes/${id}/charges`);
/** Conceptos de gasto de la cotización (tabla charge_categories). */
export const listChargeCategories = () => api.get('/api/quotes/charge-categories');
export const createChargeCategory = (data) => api.post('/api/quotes/charge-categories', data);
export const updateChargeCategory = (id, data) => api.put(`/api/quotes/charge-categories/${id}`, data);
export const deleteChargeCategory = (id) => api.del(`/api/quotes/charge-categories/${id}`);
/** Ajuste de cierre sobre la base antes de IVA. Negativo = descuento. */
export const setQuoteAdjustment = (id, amount) => api.put(`/api/quotes/${id}/adjustment`, { amount });
/** Gasto operativo: modo de captura y monto cuando es cifra única. */
export const setQuoteOperatingMode = (id, mode) => api.put(`/api/quotes/${id}/operating-mode`, { mode });
export const setQuoteOperatingPct = (id, pct) => api.put(`/api/quotes/${id}/operating-pct`, { pct });
export const setQuoteOperatingAmount = (id, amount, description) =>
  api.put(`/api/quotes/${id}/operating-expense`, { amount, description: description || null });
export const addQuoteCharge = (id, data) => api.post(`/api/quotes/${id}/charges`, data);
export const deleteQuoteCharge = (id, chargeId) => api.del(`/api/quotes/${id}/charges/${chargeId}`);

// Plan de pagos y cobros de la cotización. quoteTotal es el total operativo
// con IVA (subtotal + cargos manuales + impuesto); devuelve { quoteTotal, planTotal, remaining, balanced, collected, pending, terms[], payments[] }.
export const getQuotePlan = (id) => api.get(`/api/quotes/${id}/plan`);
export const addQuotePaymentTerm = (id, data) => api.post(`/api/quotes/${id}/plan/terms`, data);
/** Reparte el total en N cuotas y reemplaza el plan. Falla si ya hay cobros. */
export const generateQuotePlan = (id, data) => api.post(`/api/quotes/${id}/plan/generate`, data);
export const deleteQuotePaymentTerm = (id, termId) => api.del(`/api/quotes/${id}/plan/terms/${termId}`);

// ── Toma física ───────────────────────────────────────────────────────
export const listStockCounts = (opts) => api.get(`/api/stock-counts?${paged(opts)}`);
export const getStockCount = (id) => api.get(`/api/stock-counts/${id}`);
export const createStockCount = (data) => api.post('/api/stock-counts', data);
export const saveStockCountCounts = (id, data) => api.put(`/api/stock-counts/${id}/counts`, data);
export const closeStockCount = (id) => api.post(`/api/stock-counts/${id}/close`);

// ── Unidades de medida ────────────────────────────────────────────────
export const listUnits = () => api.get('/api/uom/units');
export const createUnit = (data) => api.post('/api/uom/units', data);
export const updateUnit = (id, data) => api.put(`/api/uom/units/${id}`, data);
export const deleteUnit = (id) => api.del(`/api/uom/units/${id}`);
/** En qué se compra un producto: { purchaseUnit, purchaseFactor }; sin unidad, como se guarda. */
export const updatePurchaseUnit = (productId, data) => api.put(`/api/uom/products/${productId}`, data);
export const listUomConversions = () => api.get('/api/uom/conversions');
export const createUomConversion = (data) => api.post('/api/uom/conversions', data);

// ── Variantes de producto ─────────────────────────────────────────────
export const listVariants = (productId) =>
  api.get(`/api/product-variants${productId ? `?productId=${productId}` : ''}`);
export const createVariant = (data) => api.post('/api/product-variants', data);
export const updateVariant = (id, data) => api.put(`/api/product-variants/${id}`, data);
export const deleteVariant = (id) => api.del(`/api/product-variants/${id}`);

// ── Centros de costo ──────────────────────────────────────────────────
export const listCostCenters = () => api.get('/api/cost-centers');
export const createCostCenter = (data) => api.post('/api/cost-centers', data);
export const updateCostCenter = (id, data) => api.put(`/api/cost-centers/${id}`, data);
export const deleteCostCenter = (id) => api.del(`/api/cost-centers/${id}`);

// ── Auditoría ─────────────────────────────────────────────────────────
export function listAuditLog({ module, page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  if (module) q.set('module', module);
  return api.get(`/api/audit-log?${q.toString()}`);
}
export const createAuditLog = (data) => api.post('/api/audit-log', data);

// ── Configuración (clave-valor por empresa) ───────────────────────────
export const listSettings = (opts) => api.get('/api/settings', opts);
export const getSetting = (key) => api.get(`/api/settings/${encodeURIComponent(key)}`);
export const putSetting = (key, data) => api.put(`/api/settings/${encodeURIComponent(key)}`, data);

/**
 * Servidor de correo saliente. Va aparte de /api/settings porque la
 * contraseña no puede viajar en el GET que devuelve todos los ajustes.
 * La respuesta trae `hasPassword`, nunca la credencial.
 */
export const getMailSettings = () => api.get('/api/company/mail-settings');
export const saveMailSettings = (data) => api.put('/api/company/mail-settings', data);
/** Autentica contra el SMTP guardado sin mandar ningún mensaje. */
export const testMailSettings = () => api.post('/api/company/mail-settings/test', {});
/** Reenvía la cotización al cliente. Devuelve { ok, message }. */
export const resendQuoteEmail = (id) => api.post(`/api/quotes/${id}/send-email`, {});
// ── Condiciones comerciales (Configuración → Empresa → Cotizaciones) ──
export const listQuoteConditions = () => api.get('/api/quote-conditions');
export const createQuoteCondition = (data) => api.post('/api/quote-conditions', data);
export const updateQuoteCondition = (id, data) => api.put(`/api/quote-conditions/${id}`, data);
export const deleteQuoteCondition = (id) => api.del(`/api/quote-conditions/${id}`);
// Las que define el asesor en una cotización: [{ conditionId, title, value, defaultValue }].
export const getQuoteConditionValues = (quoteId) => api.get(`/api/quotes/${quoteId}/conditions`);
export const saveQuoteConditionValues = (quoteId, values) => api.put(`/api/quotes/${quoteId}/conditions`, { values });

/** El PDF de la cotización (generado en el backend) como Blob. */
export const getQuotePdf = (id) => api.get(`/api/quotes/${id}/pdf`, { blob: true });
// Diseño que el cliente aprobó con el asistente (ficha + render). 404 si no tiene.
export const getQuoteDesign = (id) => api.get(`/api/quotes/${id}/design`, { silent: true });
export const getQuoteDesignImage = (id) => api.get(`/api/quotes/${id}/design/image`, { blob: true, silent: true });
/** Reenvía por WhatsApp la cotización enviada (solo las que nacieron por WhatsApp). */
export const resendQuoteWhatsapp = (id) => api.post(`/api/quotes/${id}/send-whatsapp`, {});
export const deleteSetting = (key) => api.del(`/api/settings/${encodeURIComponent(key)}`);

// ── Subida de logo a S3 (URL prefirmada) ──────────────────────────────
// 1) pide al backend una URL prefirmada; 2) hace PUT del archivo directo a S3;
// 3) devuelve la URL pública final para guardar en company.logo_url.
export async function uploadCompanyLogo(file) {
  const presign = await api.post('/api/uploads/logo-url', {
    fileName: file.name,
    contentType: file.type,
  });
  const putRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': presign.contentType },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(i18n.t('api.laSubidaAS3FalloHttp', 'La subida a S3 falló (HTTP {{status}})', { status: putRes.status }));
  }
  return presign.publicUrl;
}
