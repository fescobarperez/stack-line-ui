// La campana muestra cada aviso solo a quien puede abrir la pantalla a la que
// lleva, con la misma regla que arma el menú (permiso «ver» y plan). Así un
// cajero sin inventario no ve los lotes vencidos ni el stock bajo.

/** «inventory?tab=alertas» → «inventory»: el módulo de la ruta del aviso. */
export function notificationModule(route) {
  const limpio = String(route ?? '').replace(/^\/+/, '');
  const modulo = limpio.split(/[/?#]/)[0];
  return modulo || null;
}

/**
 * Los avisos que el usuario puede ver. `canOpen(moduleId)` es la regla del
 * menú. Un aviso sin ruta no lleva a ninguna pantalla y se deja pasar.
 */
export function visibleNotifications(list, canOpen) {
  if (!Array.isArray(list)) return [];
  if (typeof canOpen !== 'function') return list;
  return list.filter((n) => {
    const modulo = notificationModule(n?.route);
    return modulo == null || canOpen(modulo);
  });
}
