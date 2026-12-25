// Prospectos: quienes dejaron sus datos con TINO o en el formulario web.
import { api } from './client.js';

export function listLeads({ status = '', page = 0, size = 50 } = {}) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  if (status) q.set('status', status);
  return api.get(`/api/leads?${q.toString()}`);
}

/** status: nuevo, contactado, descartado o convertido (con el cliente en que se convirtió). */
export const setLeadStatus = (id, status, clientId = null) =>
  api.patch(`/api/leads/${id}/status`, { status, clientId });
