// Lotes y vencimientos: estado de un lote para el semáforo y formato de fechas.
// Los días del semáforo vienen de Configuración → Inventario
// (inventory.expiry_critical_days / inventory.expiry_warning_days).

export const LOT_CONTROLS = ['none', 'lot', 'lot_expiry'];

export const DEFAULT_THRESHOLDS = { critical: 30, warning: 90 };

/** Los días del semáforo a partir de las filas de /api/settings. */
export function thresholdsFrom(settings = []) {
  const byKey = Object.fromEntries((settings || []).map((s) => [s.settingKey, s.settingValue]));
  const num = (v, d) => {
    const n = Number.parseInt(String(v ?? '').trim(), 10);
    return Number.isFinite(n) && n >= 0 ? n : d;
  };
  const critical = num(byKey['inventory.expiry_critical_days'], DEFAULT_THRESHOLDS.critical);
  const warning = Math.max(critical, num(byKey['inventory.expiry_warning_days'], DEFAULT_THRESHOLDS.warning));
  return { critical, warning };
}

/**
 * Estado de un lote para mostrarlo. Primero lo que lo saca de uso (vencido,
 * cuarentena, retirado); después el semáforo por días.
 * → { key, variant } con key: expired | quarantine | retired | critical | warning | ok | noExpiry
 */
export function lotState(row, thresholds = DEFAULT_THRESHOLDS) {
  if (row?.expired) return { key: 'expired', variant: 'danger' };
  if (row?.status === 'cuarentena') return { key: 'quarantine', variant: 'warning' };
  if (row?.status === 'retirado') return { key: 'retired', variant: 'neutral' };
  const d = row?.daysLeft;
  if (d == null) return { key: 'noExpiry', variant: 'neutral' };
  if (d <= thresholds.critical) return { key: 'critical', variant: 'danger' };
  if (d <= thresholds.warning) return { key: 'warning', variant: 'warning' };
  return { key: 'ok', variant: 'success' };
}

/** ¿Pide atención? Vencido o dentro del semáforo rojo, con existencia. */
export const needsAttention = (row, thresholds = DEFAULT_THRESHOLDS) =>
  Number(row?.quantity) > 0 && ['expired', 'critical'].includes(lotState(row, thresholds).key);

/** 2026-12-15 → 15/12/2026; vacío → '—'. */
export function fechaCorta(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : String(iso);
}

/** Filtro de la pestaña: 'all' | 'expired' | número de días. */
export function filterLots(rows, { range = 'all', branchId = null, q = '' } = {}) {
  const term = q.trim().toLowerCase();
  return rows.filter((r) => {
    if (branchId != null && r.branchId !== branchId) return false;
    if (range === 'expired' && !r.expired) return false;
    if (typeof range === 'number' && (r.daysLeft == null || r.daysLeft > range)) return false;
    if (!term) return true;
    return [r.code, r.productName, r.sku].some((v) => String(v ?? '').toLowerCase().includes(term));
  });
}

/** Tipos de movimiento del kárdex: etiqueta por defecto, icono y color. */
export const MOVEMENT_TYPES = {
  sale:                { label: 'Venta',              icon: 'receipt',  variant: '' },
  sale_void:           { label: 'Anulación de venta', icon: 'return',   variant: 'info' },
  reception:           { label: 'Recepción',          icon: 'truck',    variant: 'success' },
  transfer:            { label: 'Traslado',           icon: 'transfer', variant: 'tertiary' },
  adjustment:          { label: 'Ajuste',             icon: 'edit',     variant: 'warning' },
  return:              { label: 'Devolución',         icon: 'return',   variant: 'info' },
  return_void:         { label: 'Anulación de devolución', icon: 'receipt', variant: '' },
  project_consumption: { label: 'Consumo de proyecto', icon: 'box',     variant: 'neutral' },
  project_return:      { label: 'Devolución de proyecto', icon: 'return', variant: 'info' },
  expiry_writeoff:     { label: 'Baja por vencimiento', icon: 'trash',  variant: 'danger' },
  relocation:          { label: 'Reabastecimiento',   icon: 'transfer', variant: 'tertiary' },
  clinical_consumption: { label: 'Consumo en cita',    icon: 'health',   variant: 'neutral' },
  clinical_return:     { label: 'Devolución de cita', icon: 'return',   variant: 'info' },
};

// ── Ubicaciones ──────────────────────────────────────────────────────
// La bodega de la sucursal no es una ubicación del backend (locationId nulo);
// en los selectores se representa con este valor.
export const BODEGA = 'bodega';

/** Opciones de ubicación de una sucursal: la bodega y sus consultorios activos. */
export function locationOptions(locations = [], branchId, t = (k, d) => d) {
  return [
    { id: BODEGA, name: t('locations.warehouse', 'Bodega de la sucursal') },
    ...locations
      .filter((l) => l.active && String(l.branchId) === String(branchId))
      .map((l) => ({ id: String(l.id), name: l.name })),
  ];
}

/** «Bodega Central · Consultorio 1», «Bodega Central», o todas las sucursales si no hay sucursal. */
export function placeLabel(row, t = (k, d) => d) {
  if (!row?.branchName && !row?.branchId) return t('alerts.allBranches', 'Todas las sucursales');
  return row.locationName ? `${row.branchName} · ${row.locationName}` : row.branchName;
}

// ── Alertas ──────────────────────────────────────────────────────────
/** Tipos de alerta en el orden en que se muestran, con su color e icono. */
export const ALERT_TYPES = {
  expired:   { label: 'Vencidos',          variant: 'danger',  icon: 'trash' },
  expiring:  { label: 'Vencen pronto',     variant: 'danger',  icon: 'clock' },
  below_min: { label: 'Bajo el mínimo',    variant: 'danger',  icon: 'alert' },
  reorder:   { label: 'Punto de reorden',  variant: 'warning', icon: 'truck' },
  attention: { label: 'En atención',       variant: 'warning', icon: 'calendar' },
};

/** Lo que falta para llegar al punto de reorden (o al mínimo): lo que conviene reponer. */
export function suggestedRefill(alert) {
  const meta = Number(alert?.reorderQty ?? alert?.minQty ?? 0);
  const hay = Number(alert?.quantity ?? 0);
  const falta = meta - hay;
  return falta > 0 ? Math.ceil(falta * 1000) / 1000 : 0;
}

/** Filtra las alertas por tipo ('all' o un tipo) y por sucursal. */
export function filterAlerts(items = [], { type = 'all', branchId = null } = {}) {
  return items.filter((a) => (type === 'all' || a.type === type)
    && (branchId == null || a.branchId == null || a.branchId === branchId));
}
