// Indicadores de la pantalla de Variantes, a partir de sus grupos (un grupo =
// un producto con sus variantes). Sin variantes no hay dato: devuelven null y
// la tarjeta muestra «—», nunca «NaN%».
import { sobre } from './margen.js';

/**
 * Qué parte de las variantes activas tiene stock suficiente: ni agotada ni por
 * debajo de su mínimo, la misma regla de las alertas de la tabla.
 */
export function coberturaVariantes(groups) {
  const activas = groups.flatMap((g) => g.variants).filter((v) => v.active);
  const cubiertas = activas.filter((v) => v.stock > 0 && v.stock >= v.min).length;
  return sobre(cubiertas, activas.length);
}

/** El tipo de atributo con más grupos y en cuántos se usa; null sin grupos. */
export function atributoMasUsado(groups) {
  const veces = new Map();
  groups.forEach((g) => veces.set(g.attrType, (veces.get(g.attrType) || 0) + 1));
  const [mayor] = [...veces].sort((a, b) => b[1] - a[1]);
  return mayor ? { tipo: mayor[0], grupos: mayor[1] } : null;
}
