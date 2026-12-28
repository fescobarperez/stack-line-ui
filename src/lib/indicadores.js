// Cifras de las tarjetas de indicador, calculadas con los datos cargados. Lo que
// no se puede calcular es null y la tarjeta lo dice; nunca una cifra de ejemplo.
import { fechaISO, mesActual } from './fechas.js';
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

/** Suma por mes una serie diaria [{ d: 'YYYY-MM-DD', total, tickets }]. El `d` de cada mes queda como «YYYY-MM». */
export function porMes(serie) {
  const meses = new Map();
  for (const p of serie) {
    const d = p.d.slice(0, 7);
    const m = meses.get(d) ?? { d, total: 0, tickets: 0 };
    meses.set(d, { d, total: m.total + (Number(p.total) || 0), tickets: m.tickets + (Number(p.tickets) || 0) });
  }
  // Se redondea a centavos: sumar muchos importes en coma flotante deja residuos.
  return [...meses.values()].map((m) => ({ ...m, total: Math.round(m.total * 100) / 100 }));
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

/**
 * Cuántas cotizaciones se convirtieron este mes, sin importar cuándo se hicieron.
 * null si el ERP todavía no manda la fecha (versión anterior a `convertedAt`).
 */
export function convertidasDelMes(cotizaciones) {
  const convertidas = cotizaciones.filter((q) => q.status === 'convertida');
  if (convertidas.some((q) => !q.convertedAt)) return null;
  return convertidas.filter((q) => fechaISO(q.convertedAt).startsWith(mesActual())).length;
}

/** El conteo físico completado más reciente. null si ninguno se ha cerrado. */
export function ultimoConteo(sesiones) {
  return sesiones
    .filter((s) => s.status === 'completed')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.backendId - a.backendId)[0] ?? null;
}

/**
 * El eje de una gráfica de montos: sus marcas de arriba abajo, cada una como [valor, texto].
 * Van de número redondo en número redondo, para que digan justo lo que vale su línea, y siempre
 * pasan por cero: un día con más devoluciones que ventas queda debajo.
 */
export function marcasEje(montos) {
  // Un 10 % de aire, para que la línea no toque el borde.
  const mayor = Math.max(0, ...montos) * 1.1;
  const menor = Math.min(0, ...montos) * 1.1;
  const justo = Math.max(1, (mayor - menor) / 4);
  const base = 10 ** Math.floor(Math.log10(justo));
  const paso = base * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base >= justo);
  const [entre, letra] = paso >= 1e6 ? [1e6, 'M'] : paso >= 1000 ? [1000, 'k'] : [1, ''];
  // Sin ventas quedan dos marcas, 1 y 0: con una sola no habría altura entre la cual dibujar.
  const arriba = Math.ceil(mayor / paso) || 1;
  const abajo = Math.floor(menor / paso);
  return Array.from({ length: arriba - abajo + 1 }, (_, i) => {
    const valor = (arriba - i) * paso;
    return [valor, valor ? `${valor / entre}${letra}` : '0'];
  });
}

/** Un monto abreviado para espacios chicos: 950 → «Q950», 307600 → «Q307.6k». */
export function montoCorto(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 999950) return `Q${(v / 1e6).toFixed(1)}M`;
  return Math.abs(v) >= 1000 ? `Q${(v / 1000).toFixed(1)}k` : `Q${Math.round(v)}`;
}
