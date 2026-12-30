// Vender más de lo que hay: qué falta y cuánto vale, para avisarlo antes de cobrar
// y pedir la autorización. El ERP lo vuelve a revisar al registrar (SaleStockPolicy);
// los casos de existencia.test.js son los mismos de SaleStockPolicyTest.
// Sin React, para probarlo solo.
import { centavos, redondear } from './cantidades.js';

/** Qué hace la caja si no alcanza la existencia (Configuración → Punto de venta). */
export const SIN_EXISTENCIA = { AVISAR: 'avisar', AUTORIZAR: 'autorizar', BLOQUEAR: 'bloquear' };

/**
 * Los productos del carrito que no alcanzan. Un producto cuenta entre todas sus
 * unidades: una caja de 100 y 60 sueltos son 160. Todo en la unidad de la existencia.
 * @returns {{ id, name, unit, price, varias: boolean, pedido, hay, falta, lots: boolean }[]}
 */
export function faltantes(cart) {
  const porProducto = new Map();
  cart.filter((i) => i.tracksStock).forEach((i) => {
    const p = porProducto.get(i.id) ?? {
      id: i.id, name: i.name, unit: i.options[0].name, price: i.options[0].price, varias: i.options.length > 1,
      // Una existencia en negativo no suma a lo que falta: esas ya se vendieron.
      hay: Math.max(0, Number(i.stock) || 0), pedido: 0, lots: Boolean(i.lots),
    };
    porProducto.set(i.id, { ...p, pedido: redondear(p.pedido + i.qty * i.factor) });
  });
  return [...porProducto.values()].map((p) => ({ ...p, falta: redondear(p.pedido - p.hay) })).filter((p) => p.falta > 0);
}

/** Lo que vale lo que no hay, al precio público, y qué parte de lo pedido es: con eso decide el motor. */
export function pesoDeLoQueFalta(faltan) {
  const falta = faltan.reduce((s, p) => s + p.price * p.falta, 0);
  const pedido = faltan.reduce((s, p) => s + p.price * p.pedido, 0);
  return { amount: centavos(falta), percent: pedido > 0 ? redondear((falta / pedido) * 100) : 100 };
}
