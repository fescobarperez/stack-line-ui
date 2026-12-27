import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { useAncho } from './useAncho.js';

// jsdom no maqueta: el ancho lo dice la prueba, y ella avisa cuando cambia.
let ancho = 0;
let observados = [];
const cambiar = (nuevo) => act(() => { ancho = nuevo; observados.forEach((o) => o.avisar()); });

function Caja({ como: Elemento = 'div' }) {
  const [ref, w] = useAncho(800);
  return <Elemento ref={ref}>{w}</Elemento>;
}

describe('useAncho', () => {
  beforeEach(() => {
    observados = [];
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => ancho);
    vi.stubGlobal('ResizeObserver', class {
      constructor(avisar) { this.avisar = avisar; }
      observe(el) { this.el = el; observados.push(this); }
      disconnect() { observados = observados.filter((o) => o !== this); }
    });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('da el ancho real desde el principio y lo sigue si cambia', () => {
    ancho = 311;
    const { container, unmount } = render(<Caja />);
    expect(container.textContent).toBe('311');
    cambiar(640);
    expect(container.textContent).toBe('640');
    unmount();
    expect(observados).toEqual([]);
  });

  it('escondido se queda con el último ancho, o con el inicial si nunca se vio', () => {
    ancho = 0;
    const { container } = render(<Caja />);
    expect(container.textContent).toBe('800');
    cambiar(311);
    cambiar(0);
    expect(container.textContent).toBe('311');
  });

  it('si React cambia el elemento, mide el nuevo', () => {
    ancho = 311;
    const { container, rerender } = render(<Caja />);
    rerender(<Caja como="section" />);
    expect(observados.map((o) => o.el)).toEqual([container.querySelector('section')]);
  });

  it('sin ResizeObserver mide una vez', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    ancho = 311;
    expect(render(<Caja />).container.textContent).toBe('311');
  });
});
