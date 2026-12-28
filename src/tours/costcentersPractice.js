// Centros de costo se practica con los de una empresa de ejemplo. Los id van en
// negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { ejemplos } from './practice.js';

export function practicaCostcenters({ session, t, logra }) {
  const n = ejemplos(t);
  let centros = [
    ['EJ-CEN', n.sucursal, 'Sucursales', 'profit', 12000, true, 9640],
    ['EJ-NOR', n.sucursal2, 'Sucursales', 'profit', 9000, true, 9315],
    ['EJ-ADM', t('tour.costcenters.sampleOffice', 'Oficina'), 'Administración', 'cost', 8500, true, 5120],
    ['EJ-BOD', t('tour.costcenters.sampleOld', 'Bodega anterior'), 'Operación', 'cost', 3000, false, 0],
  ].map(([code, name, costGroup, centerType, budget, active, monthSpent], i) => ({ id: -1 - i, code, name, costGroup, centerType, responsibleUserId: null, responsibleName: null, budget, active, monthSpent }));

  const personas = [{ id: -1, name: session.user.name, roleName: session.user.role || 'Usuario', status: 'active' }];
  const responsable = (body) => ({ responsibleName: personas.find((p) => p.id === body.responsibleUserId)?.name ?? null });

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (ruta === '/api/users' && method === 'GET') return personas;
    if (ruta === '/api/cost-centers') {
      if (method === 'GET') return centros;
      if (method !== 'POST') return undefined;
      const ya = centros.find((c) => c.code === body.code);
      // El mismo otra vez es un segundo toque; otro nombre con ese código, no.
      if (ya && ya.name !== body.name) throw new ApiError(409, t('tour.costcenters.codeTaken', 'Ya hay un centro con el código {{code}}.', { code: body.code }));
      if (!ya) centros = [...centros, { ...body, ...responsable(body), id: -1 - centros.length, monthSpent: 0 }];
      logra('centroCreado');
      return ya ?? centros.at(-1);
    }
    const [, id] = ruta.match(/^\/api\/cost-centers\/(-\d+)$/) ?? [];
    const centro = id && centros.find((c) => c.id === Number(id));
    if (!centro || method !== 'PUT') return undefined;
    centros = centros.map((c) => (c === centro ? { ...c, ...body, ...responsable(body) } : c));
    return centros.find((c) => c.id === centro.id);
  };
}
