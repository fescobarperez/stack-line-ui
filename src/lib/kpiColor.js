// Color del icono de las tarjetas de indicador (StatCard) según lo que el icono
// representa: el billete es verde, el reloj ámbar, la alerta naranja de error…
// Antes cada módulo elegía un `tone` (vino/grises/error) sin relación con el
// icono, así que el mismo billete salía de tres colores distintos.
//
// Las familias tienen su par de tokens (--kpi-<familia>-bg / -fg) en global.css,
// para claro y oscuro. Un icono que no está aquí cae al `tone` de la tarjeta.

export const KPI_COLOR_POR_ICONO = Object.freeze({
  cash: 'green',        // dinero, ventas, cobros
  check: 'teal',        // aprobado, autorizado, completo
  receipt: 'blue',      // documentos: facturas, tickets, órdenes
  edit: 'blue',         // borradores
  folder: 'amber',      // carpetas y grupos (carpeta manila)
  clock: 'amber',       // pendiente, en espera
  calendar: 'amber',    // fechas, períodos, vencimientos
  bell: 'amber',        // avisos
  alert: 'orange',      // vencido, diferencias, requiere atención
  return: 'orange',     // anulaciones, devoluciones, notas de crédito
  chart: 'indigo',      // análisis: márgenes, promedios
  dashboard: 'indigo',
  arrowUp: 'indigo',    // variaciones
  arrowDown: 'indigo',
  users: 'violet',      // personas: clientes, usuarios, proveedores
  user: 'violet',
  supplier: 'violet',
  truck: 'cyan',        // movimiento: compras en tránsito, traslados, sucursales
  transfer: 'cyan',
  branch: 'cyan',
  box: 'brown',         // inventario (caja de cartón)
  tag: 'pink',          // precios y etiquetas
  health: 'pink',
  card: 'slate',        // tarjetas y cuentas por cobrar
  shield: 'slate',      // seguridad, SAT, IGSS
  lock: 'slate',        // acceso bloqueado, usuarios inactivos
  online: 'cyan',       // conectados en este momento
});

export const KPI_FAMILIAS = Object.freeze([...new Set(Object.values(KPI_COLOR_POR_ICONO))]);

/**
 * Clase de color del contenedor del icono: la familia del icono (`c-green`…),
 * la que se pida a la fuerza con `color`, o el `tone` de siempre si el icono no
 * tiene color propio.
 */
export function claseColorKpi(icon, tone = 'pri', color = null) {
  const propia = Object.prototype.hasOwnProperty.call(KPI_COLOR_POR_ICONO, icon) ? KPI_COLOR_POR_ICONO[icon] : null;
  const familia = (color && KPI_FAMILIAS.includes(color)) ? color : propia;
  return familia ? `c-${familia}` : tone;
}
