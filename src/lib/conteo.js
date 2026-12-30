// Conteo de efectivo al cerrar la caja: cuántos billetes y cuántas monedas hay de cada valor.
//
// Los valores van en centavos: 0.10 × 3 en coma flotante no da 0.30.

/** Lo que circula en Guatemala. Cada empresa lo cambia en Configuración → Punto de venta. */
export const BILLETES = '200, 100, 50, 20, 10, 5, 1';
export const MONEDAS = '1, 0.50, 0.25, 0.10, 0.05, 0.01';

/** Los valores de una lista como «200, 100, 50»: de mayor a menor y sin repetir. Lo que no es un valor no cuenta. */
export function leerValores(texto, porDefecto) {
  const leer = (s) => [...new Set(String(s ?? '').replace(/q/gi, '').split(/[,;\s]+/)
    .map((x) => Math.round(Number(x) * 100)).filter((n) => n > 0))].sort((a, b) => b - a);
  const suyos = leer(texto);
  return suyos.length ? suyos : leer(porDefecto);
}

/** Qué se cuenta en esta empresa, a partir de las filas de /api/settings. */
export function denominacionesDe(settings) {
  const byKey = Object.fromEntries((Array.isArray(settings) ? settings : []).map((s) => [s.settingKey, s.settingValue]));
  return { bill: leerValores(byKey['pos.cash_bills'], BILLETES), coin: leerValores(byKey['pos.cash_coins'], MONEDAS) };
}

/** De Q 1 hay billete y moneda: cada uno lleva su cuenta. */
export const claveDe = (tipo, valor) => `${tipo}-${valor}`;

const pares = (denominaciones) => ['bill', 'coin'].flatMap((tipo) => denominaciones[tipo].map((valor) => [tipo, valor]));

/** Lo que suma el conteo, en quetzales. */
export function sumaDelConteo(denominaciones, cantidades) {
  return pares(denominaciones).reduce((s, [tipo, valor]) => s + valor * Number(cantidades[claveDe(tipo, valor)] || 0), 0) / 100;
}

/** El conteo como lo guarda el ERP: solo los valores de los que había algo. */
export function conteoParaGuardar(denominaciones, cantidades) {
  return pares(denominaciones)
    .map(([kind, valor]) => ({ kind, value: valor / 100, quantity: Number(cantidades[claveDe(kind, valor)] || 0) }))
    .filter((c) => c.quantity > 0);
}

/** El conteo guardado en un corte, listo para mostrarse. */
export function conteoGuardado(conteo = []) {
  const valor = (c) => Math.round(Number(c.value) * 100);
  const de = (tipo) => conteo.filter((c) => c.kind === tipo).map(valor).sort((a, b) => b - a);
  return {
    denominaciones: { bill: de('bill'), coin: de('coin') },
    cantidades: Object.fromEntries(conteo.map((c) => [claveDe(c.kind, valor(c)), c.quantity])),
  };
}
