// Con qué diseño salen las facturas nuevas de cada área de la empresa.
// El catálogo y qué diseños tiene habilitados se manejan en la consola de Stackline.
import { api } from './client.js';

/** → { areas: [{ area, designId, footer }], designs: [{ id, name, paper, standard, logo }] } */
export const getInvoiceDesigns = () => api.get('/api/company/invoice-designs');
export const saveInvoiceDesigns = (areas) => api.put('/api/company/invoice-designs', { areas });

/** Una venta inventada con los datos de la empresa → { html, paper, logo }. No guarda nada. */
export function previewInvoiceDesign({ designId, footer }) {
  const q = new URLSearchParams();
  if (designId != null) q.set('designId', String(designId));
  if (footer) q.set('footer', footer);
  return api.get(`/api/company/invoice-designs/preview?${q}`);
}
