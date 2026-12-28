import { describe, expect, it } from 'vitest';
import { huecoDe, juntos, loTapa, lugarDe, mismoHueco, visibleEn } from './geometry.js';

const PC = { ancho: 1440, alto: 900 };
const TEL = { ancho: 390, alto: 844 };
const TARJETA = { w: 340, h: 200 };
const tapa = (l, h) => l.left < h.x + h.w && l.left + TARJETA.w > h.x && l.top < h.y + h.h && l.top + TARJETA.h > h.y;
const dentro = (l, v) => l.left >= 0 && l.top >= 0 && l.left + TARJETA.w <= v.ancho && l.top + TARJETA.h <= v.alto;

describe('recorrido · dónde va cada cosa', () => {
  it('si se baja o se sube hasta perder lo iluminado, la luz no se queda en la pantalla', () => {
    const arriba = huecoDe({ left: 20, top: -500, right: 350, bottom: -60 }, TEL);
    expect(arriba.y + arriba.h).toBeLessThan(0);
    const abajo = huecoDe({ left: 20, top: 900, right: 350, bottom: 1300 }, TEL);
    expect(abajo.y).toBeGreaterThan(TEL.alto);
    expect(abajo.h).toBe(0);
  });

  it('una luz que va de un campo a otro los abarca a los dos, estén en el orden que estén', () => {
    const uno = { left: 100, top: 50, right: 300, bottom: 90 };
    const otro = { left: 40, top: 200, right: 240, bottom: 260 };
    const dos = { left: 40, top: 50, right: 300, bottom: 260 };
    expect(juntos(uno, otro)).toMatchObject(dos);
    expect(juntos(otro, uno)).toMatchObject(dos);
  });

  it('en una ventana que se desplaza no ilumina lo que queda detrás de su pie', () => {
    const lineas = { left: 10, right: 500, top: 300, bottom: 1100 };
    expect(visibleEn(lineas, { left: 0, right: 510, top: 90, bottom: 700 })).toEqual({ left: 10, right: 500, top: 300, bottom: 700 });
    expect(visibleEn(lineas, { left: 0, right: 510, top: 400, bottom: 1200 })).toEqual({ left: 10, right: 500, top: 400, bottom: 1100 });
    expect(visibleEn(lineas, { left: 0, right: 510, top: 0, bottom: 200 })).toBe(lineas);   // se bajó hasta perderlo
    expect(visibleEn(lineas, undefined)).toBe(lineas);
  });

  it('la luz deja aire y no se sale de la pantalla', () => {
    expect(huecoDe({ left: 100, top: 50, right: 300, bottom: 90 }, PC)).toEqual({ x: 92, y: 42, w: 216, h: 56 });
    expect(huecoDe({ left: 0, top: 0, right: 2000, bottom: 2000 }, PC)).toEqual({ x: 6, y: 6, w: 1428, h: 888 });
  });

  it('la tarjeta va al lado que tenga lugar, dentro de la pantalla y sin tapar', () => {
    const casos = [
      [{ x: 320, y: 90, w: 600, h: 60 }, 'izquierda'],
      [{ x: 1000, y: 400, w: 430, h: 60 }, 'derecha'],
      [{ x: 20, y: 90, w: 1400, h: 60 }, 'arriba'],
      [{ x: 20, y: 700, w: 1400, h: 60 }, 'abajo'],
    ];
    for (const [h, lado] of casos) {
      const l = lugarDe(h, TARJETA, PC);
      expect(l.lado).toBe(lado);
      expect(tapa(l, h)).toBe(false);
      expect(dentro(l, PC)).toBe(true);
    }
  });

  it('en el teléfono va abajo si lo iluminado está arriba, y al revés', () => {
    const arriba = { x: 20, y: 80, w: 350, h: 60 };
    const abajo = { x: 20, y: 690, w: 350, h: 80 };
    expect(lugarDe(arriba, TARJETA, TEL).top).toBeGreaterThan(arriba.y + arriba.h);
    expect(lugarDe(abajo, TARJETA, TEL).top + TARJETA.h).toBeLessThan(abajo.y);
  });

  it('en el teléfono, una lista que no cabe entera se lee desde el principio: se tapa el final', () => {
    const lista = { x: 20, y: 90, w: 350, h: 740 };
    const l = lugarDe(lista, TARJETA, TEL);
    expect(l.top - lista.y).toBeGreaterThan(lista.h / 2);
    expect(dentro(l, TEL)).toBe(true);
  });

  it('si no cabe en ningún lado, o no hay qué iluminar, igual queda dentro', () => {
    for (const v of [PC, TEL, { ancho: 320, alto: 480 }]) {
      const angosta = { w: Math.min(340, v.ancho - 24), h: 200 };
      for (const h of [null, { x: 6, y: 6, w: v.ancho - 12, h: v.alto - 12 }]) {
        const l = lugarDe(h, angosta, v);
        expect(l.lado).toBe('fijo');
        expect(l.left).toBeGreaterThanOrEqual(0);
        expect(l.left + angosta.w).toBeLessThanOrEqual(v.ancho);
        expect(l.top + angosta.h).toBeLessThanOrEqual(v.alto);
      }
    }
  });

  it('sabe si la tarjeta pisa lo iluminado, para dejar bajar a verlo', () => {
    const lista = { x: 20, y: 90, w: 350, h: 740 };
    expect(loTapa(lista, lugarDe(lista, TARJETA, TEL), TARJETA)).toBe(true);
    const boton = { x: 200, y: 700, w: 160, h: 56 };
    expect(loTapa(boton, lugarDe(boton, TARJETA, TEL), TARJETA)).toBe(false);
  });

  it('no se mueve por diferencias que no se ven', () => {
    const h = { x: 1, y: 2, w: 3, h: 4 };
    expect(mismoHueco(null, null)).toBe(true);
    expect(mismoHueco(h, null)).toBe(false);
    expect(mismoHueco(h, { ...h, x: 1.2 })).toBe(true);
    expect(mismoHueco(h, { ...h, y: 9 })).toBe(false);
  });
});
