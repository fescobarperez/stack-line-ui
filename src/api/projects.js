// Proyectos: seguimiento de rentabilidad por trabajo.
import { api } from './client.js';

export const listProjects = () => api.get('/api/projects');
export const getProject = (id) => api.get(`/api/projects/${id}`);
export const createProject = (data) => api.post('/api/projects', data);
/**
 * Duplica el proyecto con su plan de materiales y sus cotizaciones.
 * Solo se captura nombre y cliente; lo demás se hereda del original.
 */
export const duplicateProject = (id, data) => api.post(`/api/projects/${id}/duplicate`, data);

/** De qué cuentas de banco y de caja puede salir un gasto. */
export const listExpenseAccounts = () => api.get('/api/projects/expense-accounts');
export const addProjectCost = (id, data) => api.post(`/api/projects/${id}/costs`, data);
export const deleteProjectCost = (id, costId) => api.del(`/api/projects/${id}/costs/${costId}`);
/** Le asigna un centro de costo, o se lo quita con null; vale de aquí en adelante. */
export const setProjectCostCenter = (id, costCenterId) => api.put(`/api/projects/${id}/cost-center`, { costCenterId });

/** `note` justifica cerrar con costo sin facturar; en los demás casos sobra. */
export const setProjectStatus = (id, status, note) =>
  api.put(`/api/projects/${id}/status/${status}`
    + (note ? `?note=${encodeURIComponent(note)}` : ''));

/** Consume materia prima de bodega y la carga al proyecto al costo promedio. */
export const consumeMaterial = (id, data) => api.post(`/api/projects/${id}/consume`, data);

/** Devuelve a bodega el material de un gasto que el proyecto no usó, todo o una parte. */
export const returnMaterial = (id, costId, quantity) => api.post(`/api/projects/${id}/costs/${costId}/return`, { quantity });
