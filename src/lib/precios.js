// El precio de cada renglón de la caja. Lo calcula el ERP (PriceService): aquí
// solo se busca, entre los escalones que mandó, el que toca por la cantidad.
// Sin React, para probarlo solo.
import { redondear } from './cantidades.js';

/** Los escalones de un producto o de una de sus unidades, del que pide menos al que pide más. */
export const leerEscalones = (tiers) => (tiers ?? []).map((e) => ({ min: Number(e.min), price: Number(e.price), source: e.source }));

/** El escalón que alcanza con esa cantidad; nulo = se cobra el precio público. */
export const escalonDe = (tiers, cantidad) => (tiers ?? []).filter((e) => e.min <= cantidad).at(-1) ?? null;

/** Lo que falta para que baje el precio, cuando ya se lleva la mitad o más; antes sería ruido. */
export const escalonCercano = (tiers, cantidad) => {
  const sigue = (tiers ?? []).find((e) => e.min > cantidad);
  return sigue && cantidad * 2 >= sigue.min ? sigue : null;
};

/** La primera cantidad que se puede vender y ya lleva ese precio: desde 12, de 5 en 5, son 15. */
export const cantidadPara = (escalon, paso) => redondear(Math.ceil(redondear(escalon.min / paso)) * paso);

/** El renglón con el precio que se cobra. `publicPrice` es el que se tacha cuando baja. */
export function conPrecio(linea) {
  const escalon = escalonDe(linea.tiers, linea.qty);
  return {
    ...linea, publicPrice: linea.price, price: escalon ? escalon.price : linea.price, tier: escalon, nextTier: escalonCercano(linea.tiers, linea.qty),
  };
}
