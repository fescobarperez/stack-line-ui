// La ficha del producto → «Cómo se vende».
import React, { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';
import { SaleUnitsField } from './ProductSaleFields.jsx';
import { ventaForm, ventaPayload } from '../lib/fichaVenta.js';

const UNIDADES = [{ code: 'QQ', name: 'Quintal', symbol: 'qq', sellStep: 0.25 }, { code: 'LB', name: 'Libra', symbol: 'lb', sellStep: 1 }];
let ficha;
function Ficha({ p }) {
  const [form, setForm] = useState({ itemType: 'sellable', unit: 'Libra', price: '6.50', purchaseUnit: '', purchaseFactor: '', ...ventaForm(p), ...p?.mas });
  ficha = form;
  return <SaleUnitsField form={form} unidades={UNIDADES} onChange={(c) => setForm((f) => ({ ...f, ...c }))} />;
}
const poner = (grupo, campo, value) => fireEvent.change(within(grupo).getByLabelText(campo), { target: { value } });

describe('SaleUnitsField', () => {
  beforeEach(() => i18n.changeLanguage('es'));

  it('agrega un quintal: propone el precio por lo que trae y su paso, y queda en lo que se guarda', () => {
    render(<Ficha />);
    expect(screen.queryByText('existencia')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar unidad de venta' }));
    expect(screen.getByText('existencia')).toBeTruthy();
    const u = screen.getByRole('group', { name: 'Unidad 2' });
    poner(u, 'Unidad', 'Quintal');
    poner(u, 'Trae (Libra)', '100');
    expect(within(u).getByLabelText('Precio (Q)').placeholder).toBe('650.00');
    expect(within(u).getByLabelText('Se vende de a').value).toBe('0.25');
    fireEvent.click(screen.getByRole('radio', { name: 'La caja propone Quintal' }));
    const codigo = within(u).getByLabelText('Códigos de barras');
    fireEvent.change(codigo, { target: { value: '7401234567890' } });
    fireEvent.keyDown(codigo, { key: 'Enter' });
    expect(ventaPayload(ficha).saleUnits).toEqual([
      { id: null, name: 'Quintal', factor: 100, price: null, sellStep: 0.25, preferred: true, barcodes: ['7401234567890'], volumePrices: [] },
    ]);
    // Solo una es la que propone la caja.
    fireEvent.click(screen.getByRole('radio', { name: 'La caja propone Libra' }));
    expect(ficha.saleUnits[0].preferred).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Quintal' }));
    expect(ficha.saleUnits).toEqual([]);
  });

  it('copia la unidad de compra y deja volver a vender por una que se quitó', () => {
    render(<Ficha p={{ saleUnits: [{ id: 8, name: 'Saco', factor: 50, price: 300, sellStep: 1, active: false }], mas: { purchaseUnit: 'Quintal', purchaseFactor: '100' } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vender también por Quintal (100 Libra)' }));
    expect(screen.queryByRole('button', { name: /Vender también/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a vender por Saco' }));
    expect(ventaPayload(ficha).saleUnits.map((u) => [u.id, u.name, u.factor])).toEqual([[null, 'Quintal', 100], [8, 'Saco', 50]]);
    expect(screen.queryByRole('button', { name: /Volver a vender/ })).toBeNull();
  });

  it('dice cuando no cuadra', () => {
    render(<Ficha p={{ saleUnits: [{ id: 1, name: 'Pulgada', factor: 0.0254, price: 1, sellStep: 1 }], mas: { unit: 'Metro' } }} />);
    expect(screen.getByRole('status').textContent).toContain('vender 1 Pulgada saca 0.0254 Metro');
  });
});
