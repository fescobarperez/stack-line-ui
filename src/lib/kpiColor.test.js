// @vitest-environment node
// En node (no jsdom) para leer global.css tal cual: el import `?raw` de un .css
// llega vacío en las pruebas.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KPI_COLOR_POR_ICONO, KPI_FAMILIAS, claseColorKpi } from './kpiColor.js';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const css = leer('../styles/global.css');
const iconos = leer('../components/Icon.jsx');

describe('color del icono de StatCard', () => {
  it('el icono decide el color, no el tone del módulo', () => {
    expect(claseColorKpi('cash', 'err')).toBe('c-green');
    expect(claseColorKpi('clock', 'sec')).toBe('c-amber');
    expect(claseColorKpi('check', 'err')).toBe('c-teal');
    expect(claseColorKpi('alert', 'ter')).toBe('c-orange');
    expect(claseColorKpi('return', 'pri')).toBe('c-orange');
  });

  it('un icono sin color propio conserva su tone', () => {
    expect(claseColorKpi('settings', 'ter')).toBe('ter');
    expect(claseColorKpi('pos')).toBe('pri');
    expect(claseColorKpi('toString', 'sec')).toBe('sec');
  });

  it('color fuerza una familia conocida; una desconocida se ignora', () => {
    expect(claseColorKpi('cash', 'pri', 'orange')).toBe('c-orange');
    expect(claseColorKpi('cash', 'pri', 'fucsia')).toBe('c-green');
  });

  it('cada familia tiene su clase y sus tokens en claro y oscuro', () => {
    const oscuro = css.slice(css.indexOf('[data-theme="dark"] {'));
    for (const f of KPI_FAMILIAS) {
      expect(css).toContain(`.kpi-ic.c-${f}`);
      expect(css).toContain(`--kpi-${f}-bg:`);
      expect(css).toContain(`--kpi-${f}-fg:`);
      if (f !== 'orange') expect(oscuro).toContain(`--kpi-${f}-bg:`);
    }
  });

  it('el mapa solo usa iconos que existen', () => {
    for (const nombre of Object.keys(KPI_COLOR_POR_ICONO)) {
      expect(iconos).toMatch(new RegExp(`\\b${nombre}\\s*:`));
    }
  });
});
