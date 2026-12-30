// Buscar en el historial de cortes de caja.

const llano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** «2026-12-29 20:48» también se busca como «29/12/2026». */
const alReves = (fecha) => String(fecha ?? '').slice(0, 10).split('-').reverse().join('/');

/**
 * @param {object[]} cortes  como los arma mapRegister: `openedAt` y `closedAt` son «AAAA-MM-DD HH:MM»
 * @param {string} texto     cada palabra tiene que estar en la sucursal, la caja, el cajero o las fechas
 * @param {string} apertura  el día en que se abrió (AAAA-MM-DD)
 * @param {string} cierre    el día en que se cerró
 */
export function filtrarCortes(cortes, { texto = '', apertura = '', cierre = '' }) {
  const palabras = llano(texto).split(/\s+/).filter(Boolean);
  return cortes.filter((c) => {
    if (apertura && !c.openedAt?.startsWith(apertura)) return false;
    if (cierre && !c.closedAt?.startsWith(cierre)) return false;
    const donde = llano([c.branch, c.cashPoint, c.cashier, c.openedAt, alReves(c.openedAt), c.closedAt, alReves(c.closedAt)].join(' '));
    return palabras.every((p) => donde.includes(p));
  });
}
