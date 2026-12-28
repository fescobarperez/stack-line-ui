// Recorridos guiados: cuáles ya vio quien tiene la sesión abierta.
import { api } from './client.js';

/** → { enabled, seen: [{ tour, version, status }] }. `enabled`: si la empresa deja que salgan solos. */
export const getTours = () => api.get('/api/me/tours', { silent: true });

/** `status`: completed o skipped. `lastStep`: en qué paso lo omitió. */
export const saveTour = (tour, { version, status, lastStep = null }) =>
  api.put(`/api/me/tours/${encodeURIComponent(tour)}`, { version, status, lastStep }, { silent: true, fueraDePractica: true });
