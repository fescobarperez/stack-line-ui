import i18n from 'i18next';

// Usuarios: lo que trae el ERP convertido a lo que usa la pantalla, y lo que
// se manda al cambiar solo el estado. Sin React, para probarlo solo.
//
// El ERP aplica todos los campos que recibe: jefe directo y nivel de
// autoridad vacíos significan «sin jefe» y «operativo». Por eso la lista trae
// esos datos y cualquier actualización los vuelve a mandar tal como están.

function fmtLastSeen(iso) {
  if (!iso) return i18n.t('users.nunca', 'Nunca');
  try {
    return new Date(iso).toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return i18n.t('users.nunca', 'Nunca');
  }
}

export const mapUser = (u) => ({
  id: u.id, name: u.name, email: u.email || '',
  role: u.roleName || '', roleId: u.roleId ?? null,
  branch: u.branchName || '', branchId: u.branchId ?? null,
  status: u.status || 'active', last: fmtLastSeen(u.lastSeenAt),
  // Tiene la app abierta ahora. Lo dice el ERP: el reloj de esta computadora puede estar mal.
  online: Boolean(u.online),
  // Árbol de autorizaciones: jefe directo, nivel y sucursales que cubre al aprobar.
  managerId: u.managerId ?? null, authLevelId: u.authLevelId ?? null, branchIds: u.branchIds || [],
  // WhatsApp (fase 4b): su teléfono y si TINO lo atiende o le avisa por ahí.
  phone: u.phone || '', whatsappStaff: Boolean(u.whatsappStaff), whatsappAlerts: Boolean(u.whatsappAlerts),
});

/** La misma regla del ERP (ActivationService): 8 o más, con letras y números. */
export const claveValida = (clave) => clave.length >= 8 && /\p{L}/u.test(clave) && /\d/.test(clave);

/** Activar o desactivar: cambia el estado y conserva todo lo demás. */
export function statusPayload(u, status) {
  return {
    name: u.name, email: u.email, password: null,
    roleId: u.roleId, branchId: u.branchId, status,
    managerId: u.managerId ?? null, authLevelId: u.authLevelId ?? null, branchIds: u.branchIds || [],
  };
}
