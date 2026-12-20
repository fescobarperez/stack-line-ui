import { useSyncExternalStore } from 'react';

/**
 * El set de íconos a color (src/lib/categoryIcons.js, ~50 KB comprimido) se
 * carga aparte y solo cuando alguna pantalla pinta un ícono de categoría: así
 * no pesa en la carga inicial de la app. Mientras llega, CategoryIcon muestra
 * el emoji del sistema y después lo cambia por el dibujo.
 */
let set = null;
let promesa = null;
const oyentes = new Set();

// La categoría guarda el emoji tal cual; el selector de variante (FE0F) puede
// venir o no según quién lo escribió, así que no cuenta para buscarlo.
export const claveEmoji = (texto) => (texto || '').trim().replace(/\uFE0F/g, '');

function indexar(grupos) {
  const porEmoji = new Map();
  grupos.forEach((g) => g.iconos.forEach((i) => porEmoji.set(claveEmoji(i.emoji), i)));
  return { grupos, porEmoji };
}

export function cargarIconosCategoria() {
  if (!promesa) {
    promesa = import('./categoryIcons.js').then((m) => {
      set = indexar(m.GRUPOS_ICONOS);
      oyentes.forEach((avisar) => avisar());
      return set;
    });
  }
  return promesa;
}

function suscribir(avisar) {
  oyentes.add(avisar);
  if (!set) cargarIconosCategoria();
  return () => oyentes.delete(avisar);
}

/** { grupos, porEmoji } cuando ya cargó; null mientras tanto. */
export function useIconosCategoria() {
  return useSyncExternalStore(suscribir, () => set, () => set);
}
