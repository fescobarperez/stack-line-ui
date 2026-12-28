// Stackline — Períodos contables
//
// Las mismas reglas que aplica el ERP (PeriodGuard) para avisar mientras se
// escribe, no después de guardar: el período de una partida lo decide su fecha,
// y todo lo anterior al último cierre está cerrado.
import { fechaISO, hoyISO } from './fechas.js';

const abierto = (p) => p.status === 'open';

/** Día/mes/año de una fecha YYYY-MM-DD, sin pasar por la zona horaria. */
export const fechaDia = (iso) => String(iso ?? '').slice(0, 10).split('-').reverse().join('/');

/** El período que contiene la fecha, o null. */
export const periodoDe = (periods, iso) =>
  periods.find((p) => iso && iso >= p.startDate && iso <= p.endDate) ?? null;

/** Hasta qué día está cerrada la contabilidad, o null. */
export function cerradoHasta(periods) {
  return periods.filter((p) => !abierto(p)).map((p) => p.endDate).sort().at(-1) ?? null;
}

const finDeMes = (iso) => {
  const [a, m] = iso.split('-').map(Number);
  return fechaISO(new Date(a, m, 0));
};

/**
 * Por qué no se puede registrar una partida con esa fecha, o null si se puede.
 * Un mes pasado o en curso sin período lo abre el ERP al guardar; uno futuro no.
 */
export function problemaDeFecha(periods, iso, hoy = hoyISO()) {
  if (!iso) return null;
  const p = periodoDe(periods, iso);
  if (p && !abierto(p)) return { tipo: 'cerrado', nombre: p.name };
  const cierre = cerradoHasta(periods);
  if (cierre && iso <= cierre) return { tipo: 'anterior', fecha: fechaDia(cierre) };
  if (!p && iso > finDeMes(hoy)) return { tipo: 'futuro' };
  return null;
}

/** El mes que sigue al último período (o el actual si no hay ninguno), para proponerlo. */
export function siguientePeriodo(periods, idioma = 'es', hoy = hoyISO()) {
  const ultimo = periods.map((p) => p.endDate).sort().at(-1);
  let desde = `${hoy.slice(0, 7)}-01`;
  if (ultimo) {
    const [a, m, d] = ultimo.split('-').map(Number);
    desde = fechaISO(new Date(a, m - 1, d + 1));
  }
  return { ...nombreDeMes(desde, idioma), startDate: desde, endDate: finDeMes(desde) };
}

/** «Diciembre 2026», en el idioma de quien lo lee. */
export function nombreDeMes(iso, idioma) {
  const [a, m] = iso.split('-').map(Number);
  const mes = new Intl.DateTimeFormat(idioma, { month: 'long' }).format(new Date(a, m - 1, 1));
  return { name: `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${a}` };
}

/** Cada revisión del cierre: qué se revisó y, si falta algo, qué hacer. */
export function textoRevision(t, { code, count, items = [] }) {
  const cuales = items.join(', ') + (count > items.length ? '…' : '');
  const d = { n: count, cuales };
  switch (code) {
    case 'not_ended': return {
      ok: t('periods.check.ended', 'El período ya terminó'),
      falta: t('periods.check.notEnded', 'El período termina el {{cuales}}', d),
      ayuda: t('periods.check.notEndedHelp', 'Si lo cerraras hoy, nadie podría vender ni cobrar hasta reabrirlo.') };
    case 'previous_open': return {
      ok: t('periods.check.previousClosed', 'Los períodos anteriores están cerrados'),
      falta: t('periods.check.previousOpen', 'Primero hay que cerrar {{cuales}}', d),
      ayuda: t('periods.check.previousOpenHelp', 'Se cierra en orden: un mes abierto cambiaría el saldo inicial de los que le siguen.') };
    case 'broken_entries': return {
      ok: t('periods.check.entriesOk', 'Todas las partidas cuadran'),
      falta: t('periods.check.entriesBroken', 'Partidas en borrador o que no cuadran: {{cuales}}', d) };
    case 'result_account': return {
      ok: t('periods.check.accountOk', 'Hay una cuenta para el resultado del año'),
      falta: t('periods.check.accountMissing', 'Falta elegir la cuenta que recibe el resultado del año') };
    case 'open_shifts': return {
      ok: t('periods.check.shiftsOk', 'No quedan turnos de caja abiertos'),
      falta: t('periods.check.shiftsOpen', 'Turnos de caja abiertos: {{cuales}}', d),
      ayuda: t('periods.check.shiftsHelp', 'Ciérralos en Caja y Cortes para saber si hubo diferencia.') };
    case 'sales_without_entry': return {
      ok: t('periods.check.salesOk', 'Todas las ventas y notas tienen su partida'),
      falta: t('periods.check.salesMissing', 'Ventas o notas sin partida ({{n}}): {{cuales}}', d),
      ayuda: t('periods.check.salesHelp', 'No están en los ingresos ni en el IVA del período.') };
    case 'payments_without_entry': return {
      ok: t('periods.check.paymentsOk', 'Todos los cobros tienen su partida'),
      falta: t('periods.check.paymentsMissing', 'Cobros sin partida ({{n}}): {{cuales}}', d) };
    case 'fel_pending': return {
      ok: t('periods.check.felOk', 'No hay documentos sin certificar'),
      falta: t('periods.check.felPending', 'Documentos sin certificar ({{n}}): {{cuales}}', d) };
    case 'bank_unreconciled': return {
      ok: t('periods.check.banksOk', 'Las cuentas bancarias están conciliadas'),
      falta: t('periods.check.banksPending', 'Cuentas bancarias sin conciliar al fin del período: {{cuales}}', d) };
    default: return { ok: code, falta: `${code}: ${cuales}` };
  }
}
