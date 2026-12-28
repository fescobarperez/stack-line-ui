// Stackline — Fechas locales
//
// `new Date().toISOString().slice(0, 10)` da la fecha en UTC, no la del
// usuario. En Guatemala (UTC−6) eso significa que a partir de las 18:00 hora
// local el sistema ya cree que es mañana: el POS no encontraba el turno recién
// abierto porque comparaba su `businessDate` —que el backend calcula con
// `LocalDate.now()`, hora local del servidor— contra un «hoy» adelantado un
// día, y todos los formularios proponían por defecto la fecha equivocada.
//
// Estas funciones trabajan siempre en la zona del navegador.

function pad(n) { return String(n).padStart(2, '0'); }

/** Una fecha cualquiera como YYYY-MM-DD en hora local. */
export function fechaISO(d) {
  const f = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(f.getTime())) return '';
  return `${f.getFullYear()}-${pad(f.getMonth() + 1)}-${pad(f.getDate())}`;
}

/** Un instante como YYYY-MM-DD HH:mm:ss en hora local. */
export function fechaHoraISO(d) {
  const f = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(f.getTime())) return '';
  return `${fechaISO(f)} ${pad(f.getHours())}:${pad(f.getMinutes())}:${pad(f.getSeconds())}`;
}

/** Hoy como YYYY-MM-DD en hora local. */
export function hoyISO() {
  return fechaISO(new Date());
}

/** El mes en curso como YYYY-MM en hora local. */
export function mesActual() {
  return hoyISO().slice(0, 7);
}

/** Cuántos días van desde una fecha YYYY-MM-DD hasta hoy, contando los dos. */
export function diasDesde(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const hoy = new Date();
  // Se redondea porque, donde hay horario de verano, un día puede durar 23 o 25 horas.
  return Math.round((new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - new Date(a, m - 1, d)) / 86400000) + 1;
}

/** Cuántos días lleva vencida una fecha YYYY-MM-DD: 0 si es hoy, negativo si aún no llega. */
export function diasVencida(iso) {
  return iso ? diasDesde(iso) - 1 : 0;
}

/** Los últimos `n` meses como YYYY-MM, el actual primero. */
export function ultimosMeses(n) {
  const hoy = new Date();
  return Array.from({ length: n }, (_, i) => fechaISO(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1)).slice(0, 7));
}

/** Primer y último día de un mes YYYY-MM, para pedir sus registros. */
export function rangoDelMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return { from: `${mes}-01`, to: fechaISO(new Date(a, m, 0)) };
}
