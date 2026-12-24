// Cifras de las tarjetas de indicador, calculadas con los datos cargados. Lo que
// no se puede calcular es null y la tarjeta lo dice; nunca una cifra de ejemplo.
import { sobre } from './margen.js';

/** Cuánto cambió `actual` frente a `anterior`, en %. null si no hay contra qué comparar. */
export const variacion = (actual, anterior) => sobre(Number(actual) - Number(anterior), anterior);

/**
 * Qué parte del total aporta cada monto, en %. Un neto negativo (en el período
 * se devolvió más de lo que se vendió) aporta 0: así ninguno pasa de 100.
 */
export function porcentajes(montos) {
  const partes = montos.map((m) => Math.max(0, Number(m) || 0));
  const total = partes.reduce((s, v) => s + v, 0);
  return partes.map((v) => (total ? Math.round((v / total) * 100) : 0));
}

/** Ticket promedio de una serie diaria [{ total, tickets }]. null si no hubo tickets. */
export function ticketPromedio(serie) {
  const tickets = serie.reduce((s, d) => s + (Number(d.tickets) || 0), 0);
  return tickets > 0 ? serie.reduce((s, d) => s + (Number(d.total) || 0), 0) / tickets : null;
}

/**
 * Cuánto cambió el ticket promedio de los últimos 7 días frente a los 7 anteriores.
 * null si la serie trae menos de 14 días o si una de las dos semanas no tuvo ventas.
 */
export function variacionTicketSemanal(serie) {
  if (serie.length < 14) return null;
  const actual = ticketPromedio(serie.slice(-7));
  const anterior = ticketPromedio(serie.slice(-14, -7));
  return actual == null || anterior == null ? null : variacion(actual, anterior);
}

/**
 * Usos de promociones en el mes y en los mismos días del anterior. null si el
 * ERP todavía no los envía (versión anterior a `usesMonth`).
 */
export function usosDelMes(promos) {
  if (promos.some((p) => p.usesMonth == null || p.usesPrevMonth == null)) return null;
  return {
    mes: promos.reduce((s, p) => s + p.usesMonth, 0),
    anterior: promos.reduce((s, p) => s + p.usesPrevMonth, 0),
  };
}

/** El conteo físico completado más reciente. null si ninguno se ha cerrado. */
export function ultimoConteo(sesiones) {
  return sesiones
    .filter((s) => s.status === 'completed')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.backendId - a.backendId)[0] ?? null;
}

/** Un monto abreviado para espacios chicos: 950 → «Q950», 307600 → «Q307.6k». */
export function montoCorto(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 999950) return `Q${(v / 1e6).toFixed(1)}M`;
  return Math.abs(v) >= 1000 ? `Q${(v / 1000).toFixed(1)}k` : `Q${Math.round(v)}`;
}
