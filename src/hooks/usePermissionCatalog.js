// Catálogo de permisos del ERP para la matriz de Usuarios y roles.
//
// El ERP es la fuente (PermissionCatalog.SECTIONS). Se pide una vez por
// sesión de la pestaña; mientras llega, o si el ERP no responde, se usa
// PERM_SECTIONS para que la pantalla nunca quede sin matriz.
import { useEffect, useState } from 'react';
import { getPermissionCatalog } from '../api/auth.js';
import { PERM_SECTIONS, catalogToSections, diferenciasConMenu, idsOf } from '../lib/permissions.js';

const RESPALDO = { sections: PERM_SECTIONS, ids: idsOf(PERM_SECTIONS), fromErp: false };

let cache = null;      // { sections, ids, fromErp }
let pending = null;    // promesa en curso, compartida entre instancias

function cargar() {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = getPermissionCatalog()
      .then((cat) => {
        const sections = catalogToSections(cat);
        if (!sections) return RESPALDO;
        if (import.meta.env?.DEV) {
          const { soloErp, soloMenu } = diferenciasConMenu(sections);
          if (soloErp.length || soloMenu.length) {
            console.warn('[permisos] El catálogo del ERP y el menú no coinciden', { soloErp, soloMenu });
          }
        }
        cache = { sections, ids: idsOf(sections), fromErp: true };
        return cache;
      })
      // Sin catálogo no se guarda en caché: se reintenta al volver a la pantalla.
      .catch(() => RESPALDO)
      .finally(() => { pending = null; });
  }
  return pending;
}

/** `{ sections, ids, fromErp }`: secciones e ids de la matriz de permisos. */
export function usePermissionCatalog() {
  const [catalog, setCatalog] = useState(cache || RESPALDO);
  useEffect(() => {
    let vivo = true;
    cargar().then((c) => { if (vivo) setCatalog(c); });
    return () => { vivo = false; };
  }, []);
  return catalog;
}

/** Solo para pruebas. */
export function _resetPermissionCatalog() {
  cache = null;
  pending = null;
}
