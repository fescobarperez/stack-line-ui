// Exportar a PDF: el ERP maqueta las tablas que la pantalla ya tiene armadas.
import { api } from './client.js';

/** El PDF (Blob) de un pedido armado con `pedidoPdf` de lib/exportar.js. */
export const crearPdf = (pedido) => api.post('/api/exports/pdf', pedido, { blob: true, timeoutMs: 60000 });
