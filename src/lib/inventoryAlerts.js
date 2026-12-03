// Resumen diario de alertas de inventario por WhatsApp (fase 4b de insumos):
// lo que se configura en Configuración → Inventario. Los valores viajan como
// texto en los ajustes de la empresa (inventory.alerts.whatsapp.*); el ERP
// usa sus valores por defecto para lo que falte.

/** Días de la semana: 1 = lunes … 7 = domingo (como java.time). */
export const WEEKDAYS = [
  { id: 1, short: 'L', label: 'Lunes' }, { id: 2, short: 'M', label: 'Martes' }, { id: 3, short: 'M', label: 'Miércoles' },
  { id: 4, short: 'J', label: 'Jueves' }, { id: 5, short: 'V', label: 'Viernes' }, { id: 6, short: 'S', label: 'Sábado' },
  { id: 7, short: 'D', label: 'Domingo' },
];

/** Tipos de alerta que puede contar el resumen (los del centro de alertas). */
export const ALERT_TYPES = [
  { id: 'expired', label: 'Vencidos' },
  { id: 'expiring', label: 'Vence pronto' },
  { id: 'attention', label: 'Atención (vence con tiempo)' },
  { id: 'below_min', label: 'Bajo el mínimo' },
  { id: 'reorder', label: 'Punto de reorden' },
];

export const DEFAULTS = {
  hour: '7', days: '1,2,3,4,5,6', permission: 'inventory|ver', types: 'expired,expiring,below_min,reorder',
};

const parts = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** «1,3,5» → [1, 3, 5]; vacío → los de por defecto. */
export function parseDays(s) {
  const d = parts(s).map(Number).filter((n) => n >= 1 && n <= 7);
  return d.length ? [...new Set(d)].sort((a, b) => a - b) : parseDays(DEFAULTS.days);
}

/** Marca o quita un día; nunca deja la lista vacía. */
export function toggleDay(s, day) {
  const d = parseDays(s);
  const next = d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort((a, b) => a - b);
  return (next.length ? next : d).join(',');
}

export function parseTypes(s) {
  const valid = ALERT_TYPES.map((t) => t.id);
  const t = parts(s).filter((x) => valid.includes(x));
  return t.length ? [...new Set(t)] : parseTypes(DEFAULTS.types);
}

/** Marca o quita un tipo, en el orden de ALERT_TYPES; nunca deja la lista vacía. */
export function toggleType(s, type) {
  const t = parseTypes(s);
  const on = t.includes(type) ? t.filter((x) => x !== type) : [...t, type];
  const ordered = ALERT_TYPES.map((x) => x.id).filter((id) => on.includes(id));
  return (ordered.length ? ordered : t).join(',');
}

/** Las horas del día para elegir: «07:00». */
export const HOURS = Array.from({ length: 24 }, (_, h) => ({ id: String(h), name: `${String(h).padStart(2, '0')}:00` }));

/** Opciones de permiso: «quien puede ver X» con los módulos del menú. */
export function permissionOptions(modules = []) {
  return modules.map((m) => ({ id: `${m.id}|ver`, name: m.label }));
}
