// Dónde va la luz y dónde la tarjeta. Sin React ni DOM, para poder probarlo.

const AIRE = 8;      // entre el elemento y el borde de la luz
const SEPARA = 16;   // entre la luz y la tarjeta
const MARGEN = 12;   // entre la tarjeta y el borde de la pantalla
const ARRIBA = 40;   // el aviso de práctica
const PESTANAS = 76; // las pestañas de abajo, en el teléfono

/** El hueco iluminado: el elemento con un poco de aire, sin salirse de la pantalla; si se bajó hasta perderlo, se va con él. */
export function huecoDe(r, { ancho, alto }, aire = AIRE) {
  const x = Math.max(6, r.left - aire);
  const y = Math.max(Math.min(6, r.bottom), r.top - aire);
  return { x, y, w: Math.max(0, Math.min(ancho - 6, r.right + aire) - x), h: Math.max(0, Math.min(alto - 6, r.bottom + aire) - y) };
}

/** El rectángulo que abarca a los dos; sin el segundo, el primero. */
export const juntos = (a, b) => (b ? {
  left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
} : a);

/** Lo que se ve de `r` dentro de `caja`, que desplaza lo suyo; si no se ve nada, `r` completo. */
export function visibleEn(r, caja) {
  if (!caja) return r;
  const top = Math.max(r.top, caja.top);
  const bottom = Math.min(r.bottom, caja.bottom);
  return bottom > top ? { left: r.left, right: r.right, top, bottom } : r;
}

export const mismoHueco = (a, b) => (!a && !b)
  || Boolean(a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.5));

/** Si la tarjeta, donde quedó, pisa lo iluminado. */
export const loTapa = (hueco, { left, top }, { w, h }) => left < hueco.x + hueco.w && left + w > hueco.x
  && top < hueco.y + hueco.h && top + h > hueco.y;

/**
 * La tarjeta va del lado donde quepa sin tapar lo iluminado. `lado` dice hacia
 * dónde apunta su pico; 'fijo' no lleva. En el teléfono no hay lados: va
 * abajo si lo iluminado está arriba, y al revés.
 */
export function lugarDe(hueco, tarjeta, { ancho, alto }) {
  const { w: a, h: b } = tarjeta;
  const enX = (v) => Math.min(Math.max(v, MARGEN), Math.max(MARGEN, ancho - a - MARGEN));
  const enY = (v) => Math.min(Math.max(v, ARRIBA), Math.max(ARRIBA, alto - b - MARGEN));
  if (!hueco) return { left: enX((ancho - a) / 2), top: enY(alto - b - PESTANAS), lado: 'fijo' };
  const derecha = hueco.x + hueco.w;
  const debajo = hueco.y + hueco.h;

  if (ancho < 600) {
    const left = enX((ancho - a) / 2);
    if (hueco.y - SEPARA - b < ARRIBA && debajo + SEPARA + b + MARGEN > alto) return { left, top: enY(alto), lado: 'fijo' };
    if (hueco.y + hueco.h / 2 >= alto / 2) return { left, top: enY(hueco.y - b - SEPARA), lado: 'fijo' };
    const alPie = alto - b - PESTANAS;
    return { left, top: enY(alPie > debajo + SEPARA ? alPie : debajo + SEPARA), lado: 'fijo' };
  }
  // Al costado, a la altura del inicio de lo iluminado: lo muy alto se empieza a leer por arriba.
  const top = enY(hueco.y + Math.min(hueco.h, 220) / 2 - b / 2);
  if (derecha + SEPARA + a + MARGEN <= ancho) return { left: derecha + SEPARA, top, lado: 'izquierda' };
  if (hueco.x - SEPARA - a >= MARGEN) return { left: hueco.x - SEPARA - a, top, lado: 'derecha' };
  if (debajo + SEPARA + b + MARGEN <= alto) return { left: enX(hueco.x), top: debajo + SEPARA, lado: 'arriba' };
  if (hueco.y - SEPARA - b >= ARRIBA) return { left: enX(hueco.x), top: hueco.y - SEPARA - b, lado: 'abajo' };
  return { left: enX(ancho), top: enY(alto), lado: 'fijo' };
}
