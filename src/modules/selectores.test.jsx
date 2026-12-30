import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import Transfers from './Transfers.jsx';
import Variants from './Variants.jsx';
import TemplateEditor from '../components/TemplateEditor.jsx';
import { red } from '../test/red.js';

/** Las pantallas que eligen un producto: lo buscan en el ERP y ninguna descarga el catálogo. */
const PRODUCTOS = [
  { id: 7, sku: 'CAB-12', name: 'Cable THHN 12', stock: 80.5, sellStep: 0.5, itemType: 'sellable', barcodes: ['7401'] },
  { id: 8, sku: 'MAR-16', name: 'Martillo 16 oz', stock: 3, itemType: 'sellable', brand: 'Truper' },
];
function erp(otras = {}) {
  const pedidos = [];
  const escrito = red((ruta, method, body, q) => {
    if (method !== 'GET') return { ...body, id: 90, items: [] };
    if (ruta !== '/api/products') return otras[ruta];
    pedidos.push(String(q));
    const texto = (q.get('search') ?? '').toLowerCase();
    return { content: PRODUCTOS.filter((p) => JSON.stringify(p).toLowerCase().includes(texto)), totalSize: 15000 };
  });
  return { escrito, pedidos };
}
const elegir = async (combo, texto, opcion) => {
  const campo = typeof combo === 'string' ? screen.getByRole('combobox', { name: combo }) : combo;
  fireEvent.focus(campo);
  if (texto) fireEvent.change(campo, { target: { value: texto } });
  if (texto) await waitFor(() => expect(fetch.mock.calls.some(([url]) => String(url).includes(`search=${texto}`))).toBe(true));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('selectores de producto', () => {
  it('Traslados: entra con el lector, admite 12.5 y manda el producto elegido', async () => {
    const { escrito, pedidos } = erp({ '/api/branches': [{ id: 1, name: 'Central', status: 'active' }, { id: 2, name: 'Norte', status: 'active' }] });
    render(<Transfers pushToast={() => {}} />);
    fireEvent.click(document.querySelector('[data-tour="tra-new"]'));
    const [origen, destino] = within(document.querySelector('[data-tour="tra-branches"]')).getAllByRole('combobox');
    await elegir(origen, '', 'Central');
    await elegir(destino, '', 'Norte');
    const campo = screen.getByPlaceholderText('Buscar producto para agregar…');
    fireEvent.change(campo, { target: { value: '7401' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    const lineas = document.querySelector('[data-tour="tra-items"]');
    expect(await within(lineas).findByText('CAB-12')).toBeInTheDocument();
    fireEvent.change(lineas.querySelector('input[type="number"]'), { target: { value: '12.5' } });
    fireEvent.click(document.querySelector('[data-tour="tra-create"]'));
    await waitFor(() => expect(escrito).toHaveLength(1));
    expect(escrito[0].body.items).toEqual([expect.objectContaining({ productId: 7, quantity: 12.5 })]);
    expect(pedidos.every((q) => q.includes('size=20'))).toBe(true);
  });

  it('Variantes: un solo campo, y se encuentra también por la marca', async () => {
    const { pedidos } = erp({ '/api/product-variants': [{ id: 1, productId: 8, productName: 'Martillo 16 oz', categoryName: 'Herramientas', attributeType: 'peso', attributeValue: '16 oz', price: 10, active: true }] });
    render(<Variants pushToast={() => {}} />);
    expect((await screen.findAllByText('Herramientas')).length).toBeGreaterThan(0);
    expect(pedidos).toEqual([]);
    fireEvent.click(document.querySelector('[data-tour="var-new"]'));
    await elegir('Producto', 'truper', 'Martillo 16 oz · MAR-16');
    expect(screen.getByRole('combobox', { name: 'Producto' })).toHaveValue('Martillo 16 oz · MAR-16');
    expect(pedidos.at(-1)).toContain('search=truper');
  });

  it('Plantillas: busca solo entre lo que se vende, y el que ya tenía se ve sin buscarlo', async () => {
    const { pedidos } = erp();
    render(<TemplateEditor template={{ id: 1, productId: 500, productName: 'Puerta de pino', name: 'Puerta a la medida' }} onClose={() => {}} />);
    const campo = await screen.findByRole('combobox', { name: 'Producto que se vende' });
    expect(campo).toHaveValue('Puerta de pino');
    await elegir(campo, 'cable', 'Cable THHN 12 · CAB-12');
    expect(campo).toHaveValue('Cable THHN 12 · CAB-12');
    expect(screen.getByDisplayValue('Puerta a la medida')).toBeInTheDocument();
    expect(pedidos.filter((q) => q.includes('sellable')).every((q) => q.includes('size=20'))).toBe(true);
  });
});
