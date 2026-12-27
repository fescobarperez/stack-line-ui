// La gráfica de ventas del Dashboard y de Reportería, a distintos anchos.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { fechaISO } from '../lib/fechas.js';
import { AreaChart } from './Dashboard.jsx';

const dias = (cuantos, total = 100) => Array.from({ length: cuantos }, (_, i) => ({ d: fechaISO(new Date(2026, 11, 27 - cuantos + 1 + i)), total }));
const meses = Array.from({ length: 12 }, (_, i) => ({ d: `2026-${String(i + 1).padStart(2, '0')}`, total: 1000 * i }));

/** La pinta en una tarjeta de ese ancho y devuelve lo que se lee en ella. */
function pintar(ancho, data) {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => ancho);
  const { container, unmount } = render(<AreaChart data={data} />);
  const textos = (lado) => [...container.querySelectorAll(`text[text-anchor="${lado}"]`)].map((e) => ({ texto: e.textContent, x: Number(e.getAttribute('x')) }));
  const leido = { medida: container.querySelector('svg').getAttribute('viewBox'), abajo: textos('middle'), eje: textos('end').map((e) => e.texto) };
  unmount();
  return leido;
}

describe('AreaChart', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('se dibuja al ancho de su tarjeta, sin encoger las letras', () => {
    expect(pintar(280, meses).medida).toBe('0 0 280 220');
    expect(pintar(1100, meses).medida).toBe('0 0 1100 220');
  });

  it('en el teléfono salta meses, y en pantallas grandes van todos', () => {
    expect(pintar(280, meses).abajo.map((e) => e.texto)).toEqual(['Feb', 'Abr', 'Jun', 'Ago', 'Oct', 'Dic']);
    expect(pintar(700, meses).abajo).toHaveLength(12);
  });

  // Cada letra mide unos 6.6 px: «12-27» ocupa 33 y «Dic» 20.
  it.each([[240, 'chico'], [280, 'teléfono'], [640, 'tableta'], [1100, 'computadora']])('a %i px (%s) no se encima ni se corta ninguna fecha, y la última siempre está', (ancho) => {
    for (const [data, largo] of [[dias(7), 33], [dias(14), 33], [dias(31), 33], [dias(90), 33], [meses, 20]]) {
      const { abajo } = pintar(ancho, data);
      expect(abajo.at(-1).texto).toBe(data === meses ? 'Dic' : '12-27');
      expect(abajo.at(-1).x + largo / 2).toBeLessThanOrEqual(ancho);
      abajo.slice(1).forEach((e, i) => expect(e.x - abajo[i].x, `${data.length} puntos`).toBeGreaterThan(largo + 4));
    }
  });

  it('el eje va en unidades, miles o millones; sin ventas también se dibuja', () => {
    expect(pintar(280, dias(7, 500)).eje).toEqual(['600', '450', '300', '150', '0']);
    expect(pintar(280, dias(7, 14410)).eje).toEqual(['16k', '12k', '8k', '4k', '0']);
    expect(pintar(280, dias(7, 12e6)).eje).toEqual(['16M', '12M', '8M', '4M', '0']);
    expect(pintar(280, dias(7, 0)).eje).toEqual(['1', '0']);
  });

  it('un día con más devoluciones que ventas queda debajo de la línea del cero', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => 280);
    const { container } = render(<AreaChart data={[{ d: '2026-12-26', total: 5000 }, { d: '2026-12-27', total: -300 }]} />);
    const y = (texto) => Number([...container.querySelectorAll('text')].find((e) => e.textContent === texto).getAttribute('y')) - 4;
    const [alta, baja] = [...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('cy')));
    expect(alta).toBeGreaterThan(y('6k'));
    expect(alta).toBeLessThan(y('4.5k'));
    expect(baja).toBeGreaterThan(y('0'));
    expect(baja).toBeLessThan(y('-1.5k'));
  });

  it('un solo día deja su punto con la fecha; sin ventas ese día, lo dice', () => {
    expect(pintar(280, dias(1)).abajo.map((e) => e.texto)).toEqual(['12-27']);
    expect(pintar(280, dias(1, 0)).abajo.map((e) => e.texto)).toEqual(['Sin datos']);
    expect(pintar(280, []).abajo.map((e) => e.texto)).toEqual(['Sin datos']);
  });
});
