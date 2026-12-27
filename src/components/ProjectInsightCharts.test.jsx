// Las gráficas del detalle de un proyecto y de Rentabilidad de proyectos.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CashflowChart, CashflowSeriesChart, CostCompositionChart } from './ProjectInsightCharts.jsx';

const gasto = (costDate, amount) => ({ costDate, amount });
const cobro = (paymentDate, amount) => ({ paymentDate, amount });
const textos = (c, lado) => [...c.querySelectorAll(`text[text-anchor="${lado}"]`)].map((e) => e.textContent);

describe('Cobros contra gastos', () => {
  // El ancho de la tarjeta en un teléfono.
  beforeEach(() => { vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => 293); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('la de todos los proyectos se dibuja al ancho de su tarjeta, con el eje en miles', () => {
    const { container } = render(<CashflowSeriesChart points={[
      { date: '2026-10-01', collected: 50000, spent: 20000 }, { date: '2026-11-15', collected: 90000, spent: 70000 }, { date: '2026-12-20', collected: 150000, spent: 98000 },
    ]} />);
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 293 220');
    expect(textos(container, 'end')).toEqual(['200k', '150k', '100k', '50k', '0', '12-20']);
    expect(textos(container, 'start')).toEqual(['10-01']);
    expect(screen.getByText(/Cobrado Q 150,000\.00/)).toBeInTheDocument();
  });

  it('la del proyecto suma por fecha y se mide aunque aparezca después de cargar', () => {
    const { container, rerender } = render(<CashflowChart project={{ costs: [gasto('2026-12-01', 300)], payments: [] }} />);
    expect(screen.getByText('Hace falta más de un movimiento para dibujar la evolución.')).toBeInTheDocument();
    rerender(<CashflowChart project={{ costs: [gasto('2026-12-01', 300), gasto('2026-12-09', 200)], payments: [cobro('2026-12-09', 1000)] }} />);
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 293 200');
    expect(textos(container, 'end')).toEqual(['1200', '900', '600', '300', '0', '12-09']);
    expect(screen.getByText(/Gastado Q 500\.00/)).toBeInTheDocument();
  });

  it('con movimientos en cero no se rompe', () => {
    const { container } = render(<CashflowSeriesChart points={[{ date: '2026-12-01', collected: 0, spent: 0 }, { date: '2026-12-02', collected: 0, spent: 0 }]} />);
    expect(textos(container, 'end')).toEqual(['1', '0', '12-02']);
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});

it('En qué se fue el gasto: suma los cargos del proyecto y los de sus cotizaciones aprobadas', () => {
  const { container } = render(<CostCompositionChart project={{
    costs: [{ source: 'material', amount: 333 }, { source: 'labor', amount: 700 }, { source: 'labor', amount: 50 }],
    quotes: [
      { status: 'aprobada', charges: [{ category: 'Transporte', computedAmount: 417 }] },
      { status: 'borrador', charges: [{ category: 'Viáticos', computedAmount: 999 }] },
    ],
  }} />);
  expect([...container.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
    'Mano de obraQ 750.0050.0%', 'TransporteQ 417.0027.8%', 'Materiales consumidosQ 333.0022.2%',
  ]);
});
