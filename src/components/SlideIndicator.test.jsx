import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import SlideIndicator from './SlideIndicator.jsx';

// jsdom no maqueta: cada botón dice dónde está con data-x / data-w.
const PESTANAS = { uno: [0, 80], dos: [82, 120], tres: [204, 60] };
let ancho = 400;

function Barra({ active, ids = Object.keys(PESTANAS) }) {
  return (
    <div className="tabs">
      {ids.map((id) => (
        <button key={id} className={`tab${id === active ? ' active' : ''}`} data-x={PESTANAS[id][0]} data-w={PESTANAS[id][1]}>{id}</button>
      ))}
      <SlideIndicator />
    </div>
  );
}

const marca = (c) => c.querySelector('.slide-ind');
const lugar = (c) => [marca(c).style.left, marca(c).style.right];

describe('SlideIndicator', () => {
  beforeEach(() => {
    ancho = 400;
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function x() { return Number(this.dataset.x || 0); });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function w() { return Number(this.dataset.w || 0); });
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => ancho);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('arranca sobre la opción activa y no la leen los lectores de pantalla', () => {
    const { container } = render(<Barra active="dos" />);
    expect(lugar(container)).toEqual(['82px', '198px']);
    expect(marca(container)).toHaveAttribute('data-ready');
    expect(marca(container)).toHaveAttribute('aria-hidden', 'true');
  });

  it('al cambiar sabe hacia qué lado va, para adelantar ese borde', () => {
    const { container, rerender } = render(<Barra active="uno" />);
    rerender(<Barra active="tres" />);
    expect(lugar(container)).toEqual(['204px', '136px']);
    expect(marca(container)).toHaveAttribute('data-dir', 'forward');
    rerender(<Barra active="dos" />);
    expect(lugar(container)).toEqual(['82px', '198px']);
    expect(marca(container)).toHaveAttribute('data-dir', 'back');
  });

  it('si las opciones siguen en otra fila, la marca baja con ellas', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function y() { return this.textContent === 'tres' ? 35 : 3; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32);
    const { container, rerender } = render(<Barra active="uno" />);
    expect(marca(container).style.getPropertyValue('--op-top')).toBe('3px');
    rerender(<Barra active="tres" />);
    expect(marca(container).style.getPropertyValue('--op-top')).toBe('35px');
    expect(marca(container).style.getPropertyValue('--op-alto')).toBe('32px');
  });

  it('sin opción activa deja de mostrarse', () => {
    const { container, rerender } = render(<Barra active="uno" />);
    rerender(<Barra active="otra" />);
    expect(marca(container)).not.toHaveAttribute('data-ready');
  });

  it('si la barra cambia de ancho se recoloca sin animarse', () => {
    let avisar;
    const observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(fn) { avisar = fn; }
      observe = observe;
      disconnect() {}
    });
    const { container } = render(<Barra active="dos" />);
    expect(observe).toHaveBeenCalledTimes(4);
    ancho = 300;
    avisar();
    expect(lugar(container)).toEqual(['82px', '98px']);
    expect(marca(container).style.transition).toBe('');
  });
});
