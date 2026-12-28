// Usuarios y roles se practica con los de una empresa de ejemplo: ni una
// persona de verdad ni su acceso se tocan. Los id van en negativo.
import { ApiError } from '../api/client.js';
import { PRESETS, aplicarPreset, matrixToPerms } from '../lib/permissions.js';
import { ejemplos, hace } from './practice.js';

const permisosDe = (preset) => matrixToPerms(aplicarPreset(PRESETS.find((p) => p.id === preset)));

export function practicaUsers({ session, t, logra }) {
  const n = ejemplos(t);
  const sucursales = [n.sucursal, n.sucursal2].map((name, i) => ({ id: -1 - i, name, status: 'active' }));
  const roles = [
    [t('tour.users.sampleAdminRole', 'Administrador'), t('tour.users.sampleAdminDesc', 'Todo el sistema'), ['*']],
    [t('tour.users.sampleRole', 'Cajero'), t('tour.users.sampleRoleDesc', 'Vende, cobra y cierra su caja'), permisosDe('cajero')],
    [t('tour.users.sampleBooksRole', 'Contador'), t('tour.users.sampleBooksDesc', 'Libros, bancos y reportes'), permisosDe('contador')],
  ].map(([name, description, permissions], i) => ({ id: -1 - i, name, description, permissions }));
  const niveles = [{ id: -1, name: t('tour.users.sampleLevel', 'Supervisor') }];

  const conNombres = (u) => ({
    ...u,
    roleName: roles.find((r) => r.id === u.roleId)?.name ?? null,
    branchName: sucursales.find((b) => b.id === u.branchId)?.name ?? null,
  });
  let usuarios = [
    { name: session.user.name, email: 'ej-admin@ejemplo.com', roleId: -1, branchId: -1, online: true, lastSeenAt: hace(0) },
    { name: t('tour.users.sampleCashier', 'Caja de la mañana'), email: 'ej-caja@ejemplo.com', roleId: -2, branchId: -1, managerId: -1, online: true, lastSeenAt: hace(4) },
    { name: t('tour.users.sampleBooks', 'Oficina contable'), email: 'ej-conta@ejemplo.com', roleId: -3, branchId: -2, managerId: -1, lastSeenAt: hace(1500) },
  ].map((u, i) => conNombres({ status: 'active', branchIds: [], ...u, id: -1 - i }));

  const LISTAS = {
    '/api/users': () => usuarios, '/api/roles': () => roles, '/api/branches': () => sucursales, '/api/authorization-config/levels': () => niveles,
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return LISTAS[ruta]?.();
    // La contraseña no se guarda ni siquiera aquí.
    const { password: _, ...datos } = body ?? {};
    if (ruta === '/api/users' && method === 'POST') {
      const ya = usuarios.find((u) => u.email === datos.email);
      // El mismo otra vez es un segundo toque; otra persona con ese correo, no.
      if (ya && ya.name !== datos.name) throw new ApiError(409, t('tour.users.emailTaken', 'Ya hay un usuario con ese correo.'));
      if (!ya) usuarios = [...usuarios, conNombres({ ...datos, id: -1 - usuarios.length })];
      logra('usuarioCreado');
      return ya ?? usuarios.at(-1);
    }
    const [, id] = ruta.match(/^\/api\/users\/(-\d+)$/) ?? [];
    const uno = id && usuarios.find((u) => u.id === Number(id));
    if (!uno || method !== 'PUT') return undefined;
    usuarios = usuarios.map((u) => (u === uno ? conNombres({ ...u, ...datos }) : u));
    return usuarios.find((u) => u.id === uno.id);
  };
}
