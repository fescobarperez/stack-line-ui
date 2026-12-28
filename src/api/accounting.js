// Endpoints de contabilidad: plan de cuentas, períodos y pólizas.
import { api } from './client.js';

// Plan de cuentas
export const listAccounts = () => api.get('/api/accounts');
export const createAccount = (data) => api.post('/api/accounts', data);
export const updateAccount = (id, data) => api.put(`/api/accounts/${id}`, data);
export const deleteAccount = (id) => api.del(`/api/accounts/${id}`);
// Dónde se usa: { canDelete, canSuspend, items: [{ kind, count, names, blocking }] }
export const getAccountUsage = (id) => api.get(`/api/accounts/${id}/usage`);
export const suspendAccount = (id) => api.put(`/api/accounts/${id}/suspend`);
export const enableAccount = (id) => api.put(`/api/accounts/${id}/enable`);

// Períodos contables
export const listPeriods = () => api.get('/api/accounting-periods');
export const createPeriod = (data) => api.post('/api/accounting-periods', data);
// Lo que falta y lo que pasaría al cerrar: { checks, blocked, needsConfirmation, result, yearClose }
export const getPeriodClosing = (id) => api.get(`/api/accounting-periods/${id}/closing`);
export const closePeriod = (id, acceptWarnings = false) =>
  api.put(`/api/accounting-periods/${id}/close`, { acceptWarnings });
export const reopenPeriod = (id, reason) => api.put(`/api/accounting-periods/${id}/reopen`, { reason });
// La cuenta de capital que recibe el resultado al cerrar el año.
export const setResultAccount = (accountId) => api.put('/api/accounting-periods/result-account', { accountId });

// Pólizas
export function listJournalEntries({ page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  return api.get(`/api/journal-entries?${q.toString()}`);
}
export const getJournalEntry = (id) => api.get(`/api/journal-entries/${id}`);
export const createJournalEntry = (data) => api.post('/api/journal-entries', data);
// Solo las hechas a mano: registra la contraria con fecha de hoy y deja anulada la original.
export const reverseJournalEntry = (id, reason) => api.post(`/api/journal-entries/${id}/reverse`, { reason });

// Reportes derivados (balance de comprobación + estados financieros)
const withPeriod = (base, periodId) => (periodId ? `${base}?periodId=${periodId}` : base);
export const getTrialBalance = (periodId) => api.get(withPeriod('/api/accounting/trial-balance', periodId));
export const getBalanceSheet = (periodId) => api.get(withPeriod('/api/accounting/balance-sheet', periodId));
export const getIncomeStatement = (periodId) => api.get(withPeriod('/api/accounting/income-statement', periodId));

// Mayor general: balance de comprobación (con apertura) y mayor por cuenta
export const getLedgerTrialBalance = (periodId) => api.get(withPeriod('/api/accounting/ledger/trial-balance', periodId));
export const getAccountLedger = (accountId, periodId) => api.get(withPeriod(`/api/accounting/ledger/account/${accountId}`, periodId));

// Cuadre de inventario: el del libro contra el de la bodega, y la partida que los
// iguala. Silenciosa: se vuelve a pedir al elegir la contrapartida.
export const getInventoryCheck = (counterpartId = null) =>
  api.get(`/api/accounting/inventory-check${counterpartId ? `?counterpartId=${counterpartId}` : ''}`, { silent: true });
export const postInventoryCheck = (data) => api.post('/api/accounting/inventory-check', data);

// Partidas automáticas (Contabilidad → Partidas automáticas): casos de uso del
// sistema, plantillas de partida y qué plantilla se ejecuta en cada caso.
export const listPostingUseCases = () => api.get('/api/accounting/use-cases');
export const listJournalTemplates = () => api.get('/api/accounting/journal-templates');
export const createJournalTemplate = (data) => api.post('/api/accounting/journal-templates', data);
export const updateJournalTemplate = (id, data) => api.put(`/api/accounting/journal-templates/${id}`, data);
export const deleteJournalTemplate = (id) => api.del(`/api/accounting/journal-templates/${id}`);
// Silenciosa: el editor la llama mientras se escribe y no debe tapar la pantalla.
export const previewJournalTemplate = (template, amounts = null) =>
  api.post('/api/accounting/journal-templates/preview', { template, amounts }, { silent: true });
export const listPostingRules = () => api.get('/api/accounting/posting-rules');
export const putPostingRule = (useCase, data) =>
  api.put(`/api/accounting/posting-rules/${encodeURIComponent(useCase)}`, data);
