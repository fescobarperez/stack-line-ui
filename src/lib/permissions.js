// Stackline — Permisos
//
// Un permiso por OPCIÓN de menú, no por sección. Antes había diez grupos
// —'Inventario' cubría productos, catálogo, variantes, conteo, unidades y
// traslados— y eso obligaba a dar de más: quien pudiera ver un informe podía
// crear cotizaciones, porque ambas colgaban de 'Reportes'.
//
// El formato persistido no cambia: sigue siendo "clave|acción" en
// Role.permissions. Lo que cambia es que la clave ahora es el id del módulo.

export const ACTIONS = ['ver', 'crear', 'editar', 'eliminar'];

/**
 * Las opciones del menú agrupadas por sección, en el mismo orden.
 *
 * La matriz de Usuarios y roles ya no se arma con esta lista sino con el
 * catálogo del ERP (`GET /api/auth/permission-catalog`, ver
 * `usePermissionCatalog`). Esta queda para el menú, `canView` y el árbol de
 * Mantenimiento, y de respaldo si el ERP no responde: debe tener las mismas
 * claves que el catálogo del ERP (PermissionCatalog.SECTIONS).
 *
 * `exento: true` = visible siempre, sin permiso. Solo el Dashboard: sin él un
 * usuario entra a una pantalla vacía y no sabe qué hacer.
 *
 * ⚠️ Debe reflejar NAV de App.jsx. Una opción de menú que no esté aquí queda
 * SIN control: `canView` la deja pasar para todos, que es como Proyectos
 * estuvo visible para cualquier rol.
 */
export const PERM_SECTIONS = [
  { section: 'OPERACIÓN', items: [
    { id: 'dashboard', label: 'Dashboard',            exento: true },
    { id: 'pos',       label: 'Punto de venta' },
    { id: 'billing',   label: 'Facturación' },
    { id: 'fel',       label: 'FEL · SAT' },
    { id: 'returns',   label: 'Devoluciones' },
    { id: 'cash',      label: 'Caja y Cortes' },
  ]},
  { section: 'INVENTARIO', items: [
    { id: 'inventory',  label: 'Productos y stock' },
    { id: 'rawmaterials', label: 'Materia prima' },
    { id: 'variants',   label: 'Variantes' },
    { id: 'stockcount', label: 'Conteo físico' },
    { id: 'uom',        label: 'Unidades de Medida' },
    { id: 'purchases',  label: 'Compras y OCs' },
    { id: 'transfers',  label: 'Transferencias' },
  ]},
  { section: 'ANÁLISIS', items: [
    { id: 'reports',    label: 'Reportería' },
    { id: 'quotes',     label: 'Cotizaciones' },
    { id: 'projects',   label: 'Proyectos' },
    { id: 'promotions', label: 'Promociones' },
    { id: 'pricelists', label: 'Listas de precios' },
  ]},
  { section: 'CRM', items: [
    { id: 'clients', label: 'Clientes' },
    { id: 'loyalty', label: 'Fidelización' },
    { id: 'cxc',     label: 'Cuentas por Cobrar' },
    { id: 'cxp',     label: 'Cuentas por Pagar' },
  ]},
  // Salud: `clinical_record` no es una opción del menú sino el permiso de ver
  // y editar los datos clínicos dentro del expediente. Se separa de
  // `patients` (la ficha) para que recepción pueda registrar pacientes sin
  // leer sus alergias, antecedentes ni medicamentos. El backend lo valida.
  { section: 'SALUD', items: [
    { id: 'patients',        label: 'Pacientes' },
    { id: 'clinical_record', label: 'Expediente clínico' },
    { id: 'agenda',          label: 'Agenda' },
    // Como `clinical_record`, no es opción del menú: abre la pestaña
    // Configuración de la Agenda (profesionales, horarios, recursos, tipos).
    { id: 'agenda_config',   label: 'Configuración de agenda' },
    // Fase 7 y Caja de la clínica: cobrar citas (Salud → Caja de la
    // clínica, que es su opción del menú), vender paquetes y recibir
    // anticipos (pestaña «Cuenta» del paciente). Caja lo tiene sin ver el
    // expediente.
    { id: 'salud_billing',   label: 'Caja de la clínica' },
    // Tampoco es opción del menú: los insumos usados en la cita (ver,
    // registrar y cerrar la lista = crear, reabrirla = editar). Quien cobra
    // los ve con `salud_billing`.
    { id: 'salud_supplies',  label: 'Insumos de la cita' },
    { id: 'salud_followup',  label: 'Seguimiento de controles' },
    { id: 'salud_reports',   label: 'Reportes de salud' },
  ]},
  { section: 'CONTABILIDAD', items: [
    { id: 'accounting',   label: 'Contabilidad' },
    { id: 'postingtemplates', label: 'Partidas automáticas' },
    { id: 'costcenters',  label: 'Centros de Costo' },
    { id: 'presupuestos', label: 'Presupuestos' },
    { id: 'ledger',       label: 'Mayor General' },
    { id: 'financials',   label: 'Estados Financieros' },
    { id: 'banks',        label: 'Bancos y Cuentas' },
    { id: 'bankrec',      label: 'Conciliación Bancaria' },
  ]},
  { section: 'ADMINISTRACIÓN', items: [
    { id: 'maintenance', label: 'Mantenimientos' },
    { id: 'users',       label: 'Usuarios y roles' },
    { id: 'payroll',     label: 'Planilla' },
    { id: 'fixedassets', label: 'Activos Fijos' },
    { id: 'audit',       label: 'Auditoría' },
    { id: 'config',      label: 'Configuración' },
  ]},
];

/** Los ids que se controlan, sin los exentos. */
export const PERM_ITEMS = PERM_SECTIONS.flatMap(s => s.items.filter(i => !i.exento));
export const PERM_IDS = PERM_ITEMS.map(i => i.id);

export const labelOf = (id) =>
  PERM_SECTIONS.flatMap(s => s.items).find(i => i.id === id)?.label || id;

/**
 * El catálogo del ERP en la forma de PERM_SECTIONS: `{ section, code, items:
 * [{ id, label, exento }] }`. Devuelve null si no trae nada usable, para que
 * quien lo use se quede con PERM_SECTIONS.
 */
export const catalogToSections = (catalog) => {
  const secciones = (Array.isArray(catalog?.sections) ? catalog.sections : [])
    .map((s) => ({
      section: s?.label || s?.code || '',
      code: s?.code || '',
      items: (Array.isArray(s?.items) ? s.items : [])
        .filter((i) => i && typeof i.key === 'string' && i.key)
        .map((i) => ({ id: i.key, label: i.label || i.key, ...(i.exempt ? { exento: true } : {}) })),
    }))
    .filter((s) => s.items.length > 0);
  return secciones.length ? secciones : null;
};

/** Los ids que se controlan en unas secciones (sin los exentos). */
export const idsOf = (sections) =>
  sections.flatMap((s) => s.items.filter((i) => !i.exento).map((i) => i.id));

/** Claves que están en el catálogo del ERP y no en el menú, y al revés. */
export const diferenciasConMenu = (sections) => {
  const erp = new Set(idsOf(sections));
  const menu = new Set(PERM_IDS);
  return {
    soloErp: [...erp].filter((id) => !menu.has(id)),
    soloMenu: [...menu].filter((id) => !erp.has(id)),
  };
};

// Las funciones de la matriz reciben los ids del catálogo (`ids`); sin ellos
// usan los de PERM_SECTIONS.
export const initPerms = (ids = PERM_IDS) =>
  Object.fromEntries(ids.map(id => [id, { ver: false, crear: false, editar: false, eliminar: false }]));

/**
 * Nombres del esquema anterior y las opciones que cubría cada uno.
 *
 * Los roles guardados dicen "Inventario|ver", y si se ignoraran esos permisos
 * el usuario perdería el acceso de golpe. Aquí se expanden al leer, así que
 * los roles viejos siguen funcionando sin migrar la base. Al guardar el rol
 * queda escrito en el formato nuevo.
 */
const GRUPOS_ANTIGUOS = {
  'Punto de venta': ['pos', 'promotions'],
  'Facturación':    ['billing', 'fel', 'returns'],
  'Cierre de caja': ['cash'],
  'Inventario':     ['inventory', 'rawmaterials', 'variants', 'stockcount', 'uom', 'transfers'],
  'Compras':        ['purchases', 'cxp'],
  'Reportes':       ['reports', 'quotes'],
  'Clientes':       ['clients', 'loyalty', 'cxc'],
  'Contabilidad':   ['accounting', 'postingtemplates', 'costcenters', 'presupuestos', 'ledger', 'financials', 'banks', 'bankrec'],
  'Mantenimientos': ['maintenance', 'users', 'payroll', 'fixedassets', 'audit'],
  'Configuración':  ['config'],
};

/**
 * Ids que cambiaron de nombre. Se traducen al leer un rol guardado.
 *
 * Renombrar el id de un módulo no es cosmético: los roles guardan
 * "catalog|ver" en la base, y sin esta traducción el usuario pierde el acceso
 * la próxima vez que entre. Al guardar, el rol queda con el nombre nuevo.
 */
const IDS_RENOMBRADOS = {
  catalog: 'rawmaterials',
};

/** Códigos cortos del mock original (pos, inv:r, …). */
const CODIGOS_CORTOS = {
  'pos':     [['pos', ['ver', 'crear']]],
  'pos:r':   [['pos', ['ver']]],
  'inv':     [['inventory', ['ver', 'crear', 'editar']]],
  'inv:r':   [['inventory', ['ver']]],
  'rpt':     [['reports', ['ver']]],
  'rpt:com': [['reports', ['ver']], ['purchases', ['ver']]],
  'tkt':     [['billing', ['ver', 'crear']]],
  'tkt:r':   [['billing', ['ver']]],
};

export const permsToMatrix = (perms = [], ids = PERM_IDS) => {
  const m = initPerms(ids);
  if (perms.includes('*')) {
    ids.forEach(id => ACTIONS.forEach(a => { m[id][a] = true; }));
    return m;
  }
  perms.forEach(p => {
    if (typeof p === 'string' && p.includes('|')) {
      const [clave, accion] = p.split('|');
      if (!ACTIONS.includes(accion)) return;
      const id = IDS_RENOMBRADOS[clave] || clave;
      if (m[id]) { m[id][accion] = true; return; }                // id actual o renombrado
      (GRUPOS_ANTIGUOS[clave] || []).forEach(id => {              // formato viejo
        if (m[id]) m[id][accion] = true;
      });
      return;
    }
    (CODIGOS_CORTOS[p] || []).forEach(([id, accs]) =>
      accs.forEach(a => { if (m[id]) m[id][a] = true; }));
  });
  return m;
};

export const matrixToPerms = (matrix, ids = PERM_IDS) => {
  const todo = ids.every(id => ACTIONS.every(a => matrix[id]?.[a]));
  if (todo) return ['*'];
  const out = [];
  ids.forEach(id => ACTIONS.forEach(a => {
    if (matrix[id]?.[a]) out.push(`${id}|${a}`);
  }));
  return out;
};

/**
 * Sin `ver`, el módulo no aparece y las demás acciones no significan nada.
 * Se limpian al guardar para no dejar roles con «crear factura pero no ver
 * Facturación», que no se puede cumplir y confunde a quien lo lea después.
 */
export const normalizarMatriz = (matrix, ids = PERM_IDS) => {
  const out = {};
  ids.forEach(id => {
    const p = matrix[id] || {};
    out[id] = p.ver
      ? { ver: true, crear: !!p.crear, editar: !!p.editar, eliminar: !!p.eliminar }
      : { ver: false, crear: false, editar: false, eliminar: false };
  });
  return out;
};

/**
 * El expediente clínico no entra en los puntos de partida genéricos: ni el
 * gerente ni «solo ver» deberían leer datos clínicos sin que alguien lo
 * decida a propósito.
 */
const SIN_CLINICO = (ids) => ids.filter((id) => id !== 'clinical_record');

/**
 * Puntos de partida. No son roles fijos: rellenan y quedan editables.
 * `module` limita el preset a las empresas con ese módulo en su plan.
 */
export const PRESETS = [
  { id: 'cajero', label: 'Cajero',
    total: ['pos', 'cash', 'returns'], ver: ['billing', 'fel', 'clients'] },
  { id: 'contador', label: 'Contador',
    total: ['accounting', 'postingtemplates', 'costcenters', 'presupuestos', 'ledger', 'financials', 'banks', 'bankrec'],
    ver: ['reports', 'billing', 'cxc', 'cxp', 'fixedassets'] },
  { id: 'gerente', label: 'Gerente',
    total: SIN_CLINICO(PERM_IDS.filter(id => !['users', 'config', 'audit'].includes(id))),
    ver: ['users', 'audit'] },
  { id: 'lectura', label: 'Solo ver', total: [], ver: SIN_CLINICO(PERM_IDS) },
  { id: 'recepcion_clinica', label: 'Recepción de clínica', module: 'salud',
    total: ['patients', 'agenda'], ver: ['clients'] },
  { id: 'profesional_salud', label: 'Profesional de salud', module: 'salud',
    total: ['clinical_record', 'agenda', 'salud_supplies'], ver: ['patients'] },
];

export const aplicarPreset = (preset, ids = PERM_IDS) => {
  const m = initPerms(ids);
  preset.ver.forEach(id => { if (m[id]) m[id].ver = true; });
  preset.total.forEach(id => {
    if (m[id]) ACTIONS.forEach(a => { m[id][a] = true; });
  });
  return m;
};

export const canView = (moduleId, perms = []) => {
  if (perms.includes('*')) return true;
  const item = PERM_SECTIONS.flatMap(s => s.items).find(i => i.id === moduleId);
  if (!item) return true;          // fuera del menú: no se controla aquí
  if (item.exento) return true;
  return permsToMatrix(perms)[moduleId]?.ver === true;
};
