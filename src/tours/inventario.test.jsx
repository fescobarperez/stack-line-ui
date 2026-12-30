import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Catalog from '../modules/Catalog.jsx';
import Inventory from '../modules/Inventory.jsx';
import Purchases from '../modules/Purchases.jsx';
import StockCount from '../modules/StockCount.jsx';
import Transfers from '../modules/Transfers.jsx';
import UOM from '../modules/UOM.jsx';
import Variants from '../modules/Variants.jsx';
import {
  abrir, anterior, completo, empezar as empezarEn, escrituras, hasta, limpiar, paso, preparar, siguiente, tarjeta, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección Inventario, cada uno sobre su pantalla de verdad. */
const PANTALLAS = {
  inventory: Inventory, rawmaterials: Catalog, variants: Variants, stockcount: StockCount, uom: UOM, purchases: Purchases, transfers: Transfers,
};
const MODULOS = ['inventory_plus', 'purchases'];
const empezar = (id) => empezarEn(id, PANTALLAS[id], MODULOS);
const elegir = async (campo, opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: campo }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
const yaCumplio = () => waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
const escribir = (etiqueta, value) => fireEvent.change(etiqueta, { target: { value } });
const campo = (marca, cual = 'input') => document.querySelector(`[data-tour="${marca}"] ${cual}`);
const REAL = [{ id: 7, sku: 'P-7', name: 'Puerta real', price: 65, cost: 40, minStock: 1, categoryId: 1, itemType: 'sellable', status: 'ACTIVE', suppliers: [] }];

describe('Recorridos de Inventario', () => {
  beforeEach(() => preparar((ruta) => (ruta === '/api/products' ? { content: REAL, totalSize: 1 } : undefined)));
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    const leidos = await completo(id, PANTALLAS[id], MODULOS);
    // Los días del semáforo son una preferencia, no un dato que se enseñe.
    expect(leidos.filter((ruta) => ruta !== '/api/settings')).toEqual([]);
  });

  describe('Productos y stock', () => {
    it('el producto nuevo queda en la lista y el ajuste en el kárdex', async () => {
      await empezar('inventory');
      await hasta('inventory', 'nuevo');
      tocar('inv-new');
      await paso('Nombre y código');
      escribir(campo('inv-name'), 'Miel de abeja');
      escribir(screen.getByPlaceholderText('Ej. CAB-12'), '750123');
      await yaCumplio();
      siguiente();
      await paso('Costo y precio');
      escribir(campo('inv-cost'), '20');
      escribir(campo('inv-price'), '35');
      await yaCumplio();
      siguiente();
      await paso('Guárdalo');
      tocar('inv-save');
      await paso('¿Tienes muchos?');
      siguiente();
      await paso('Abre un producto');
      expect(await screen.findByText('Miel de abeja')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Café molido'));
      await paso('Cuánto hay en cada sucursal');
      const existencias = document.querySelector('[data-tour="inv-branches"]');
      expect(await within(existencias).findByText('24 Unidad')).toBeInTheDocument();
      expect(within(existencias).getByText('12 Unidad')).toBeInTheDocument();
      siguiente();
      await paso('Corrige las existencias');
      expect(document.querySelector('.drawer')).toBeNull();
      const ajuste = within(document.querySelector('[data-tour="inv-adjust"]'));
      fireEvent.focus(ajuste.getByRole('combobox', { name: 'Producto' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: /Café molido/ }));
      escribir(ajuste.getByPlaceholderText('0'), '4');
      fireEvent.click(ajuste.getByRole('button', { name: 'Registrar ajuste' }));
      await waitFor(() => expect(ajuste.getByPlaceholderText('0').value).toBe(''));
      siguiente();
      await paso('Todo queda anotado');
      expect(await screen.findByText('-4')).toBeInTheDocument();
      expect(escrituras()).toEqual([]);
    });

    it('un ajuste a medio llenar no se pierde por abrir la ayuda', async () => {
      const pushToast = await abrir('inventory', Inventory, MODULOS);
      fireEvent.click(screen.getByRole('button', { name: 'Omitir' }));
      fireEvent.click(screen.getByText('Ajustes & transferencias'));
      const cantidad = document.querySelector('[data-tour="inv-adjust"] input[type="number"]');
      escribir(cantidad, '9');
      fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
      expect(pushToast).toHaveBeenCalledWith('Termina o cierra lo que tienes abierto antes de ver el recorrido.');
      expect(document.querySelector('.tour')).toBeNull();
      expect(cantidad.value).toBe('9');
    });

    it('«Anterior» desde el ajuste vuelve a la lista', async () => {
      await empezar('inventory');
      await hasta('inventory', 'ajuste');
      anterior();
      await paso('Abre un producto');
      expect(await screen.findByText('Galletas de avena')).toBeInTheDocument();
    });
  });

  it('Materia prima: el material nuevo sale en su carpeta con el costo del proveedor', async () => {
    await empezar('rawmaterials');
    await hasta('rawmaterials', 'nuevo');
    tocar('raw-new');
    await paso('Nombre, código y carpeta');
    escribir(campo('raw-name'), 'Vainilla');
    escribir(screen.getByPlaceholderText('COR-45'), 'VAI-1');
    await elegir('Categoría', 'Ingredientes');
    await yaCumplio();
    siguiente();
    await paso('¿A quién se lo compras?');
    await elegir('Proveedor 1', 'Mayoreo del Sur');
    escribir(screen.getByLabelText('Costo del proveedor 1'), '18.5');
    await yaCumplio();
    siguiente();
    await paso('Guárdalo');
    tocar('raw-save');
    await paso('Elige un material');
    fireEvent.click(await screen.findByText('Vainilla'));
    await paso('Compara los precios');
    const detalle = within(document.querySelector('[data-tour="raw-detail"]'));
    expect(detalle.getByText('Mayoreo del Sur')).toBeInTheDocument();
    expect(detalle.getByText('Ingredientes')).toBeInTheDocument();
    expect(escrituras()).toEqual([]);
  });

  it('Variantes: la nueva se suma al grupo del producto', async () => {
    await empezar('variants');
    await hasta('variants', 'abrir');
    fireEvent.click(await screen.findByText('Café molido'));
    await paso('Compara sus variantes');
    const detalle = within(document.querySelector('[data-tour="var-detail"]'));
    expect(['250 g', '500 g', '1 kg', '2 kg'].every((v) => detalle.getByText(v))).toBe(true);
    expect(escrituras()).toEqual([]);
  });

  it('Conteo físico: lo que no cuadra se ve en el resumen y en el historial', async () => {
    await empezar('stockcount');
    await hasta('stockcount', 'contar');
    // Café 24, arroz 40, aceite 4, agua 60 y jugo 18: faltan dos cafés y sobra un jugo.
    [22, 40, 4, 60, 19].forEach((n, i) => escribir(document.querySelectorAll('.count-input')[i], String(n)));
    await yaCumplio();
    siguiente();
    await paso('Finaliza el conteo');
    tocar('count-finish');
    await paso('Revisa las diferencias');
    const resumen = within(document.querySelector('[data-tour="count-summary"]'));
    expect(resumen.getByText('2')).toBeInTheDocument();
    expect(resumen.getByText('3')).toBeInTheDocument();
    expect(resumen.getByText('Q 92.00')).toBeInTheDocument();   // dos cafés de 42 y un jugo de 8
    siguiente();
    await paso('Ajusta el inventario');
    tocar('count-apply');
    await paso('Todos tus conteos');
    const fila = within((await screen.findByText('EJ-CNT-2')).closest('tr'));
    expect(fila.getByText('Encargado de bodega')).toBeInTheDocument();
    expect(fila.getByText('3')).toBeInTheDocument();
    expect(escrituras()).toEqual([]);
  });

  it('en el teléfono, si la tarjeta tapa lo que hay que llenar, la pantalla deja bajar', async () => {
    await empezar('stockcount');
    await hasta('stockcount', 'abrir');
    const raiz = document.documentElement;
    expect(raiz).not.toHaveAttribute('data-tour-room');
    // Una lista casi tan alta como el teléfono, y la tarjeta de 300 × 300.
    vi.stubGlobal('innerWidth', 375);
    vi.stubGlobal('innerHeight', 812);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    HTMLElement.prototype.getBoundingClientRect.mockReturnValue({ left: 10, top: 50, right: 365, bottom: 790, width: 355, height: 740 });
    await hasta('stockcount', 'contar');
    await waitFor(() => expect(raiz).toHaveAttribute('data-tour-room'));
    expect(raiz.style.getPropertyValue('--tour-room')).toBe('328px');
    fireEvent.click(within(tarjeta()).getByRole('button', { name: 'Omitir' }));
    await waitFor(() => expect(raiz).not.toHaveAttribute('data-tour-room'));
  });

  it('Unidades: un código repetido no se puede guardar', async () => {
    await empezar('uom');
    await hasta('uom', 'datos');
    const [codigo, nombre, simbolo] = document.querySelectorAll('[data-tour="uom-form"] input');
    escribir(codigo, 'lb'); escribir(nombre, 'Otra libra'); escribir(simbolo, 'l');
    expect(document.querySelector('[data-tour="uom-save"]')).toBeDisabled();
    expect(document.querySelector('.tour-ask')).not.toBeNull();
    escribir(codigo, 'gal');
    await yaCumplio();
    siguiente();
    await paso('Guárdala');
    tocar('uom-save');
    await paso('En qué se guarda y en qué se compra');
    expect(escrituras()).toEqual([]);
  });

  describe('Compras', () => {
    it('si llega menos, el resto queda pendiente', async () => {
      await empezar('purchases');
      await hasta('purchases', 'productos');
      escribir(screen.getByPlaceholderText('Buscar producto para agregar…'), 'arroz');
      fireEvent.click(await screen.findByText('Arroz blanco'));
      const [cantidad, costo] = document.querySelectorAll('[data-tour="pur-items"] input[type="number"]');
      expect(costo.value).toBe('21');
      escribir(cantidad, '10');
      await yaCumplio();
      siguiente();
      await paso('Crea la orden');
      tocar('pur-create');
      await paso('Cuando llegue, ábrela');
      fireEvent.click(await screen.findByText('EJ-OC-2'));
      await paso('Recibe la mercadería');
      tocar('pur-receive');
      await paso('Anota cuánto llegó');
      escribir(campo('pur-quantities'), '6');
      siguiente();
      await paso('Confirma la recepción');
      tocar('pur-confirm');
      await paso('Y cuando te den la factura');
      expect(screen.getByText('6/10')).toBeInTheDocument();
      expect(document.querySelector('.drawer')).toHaveTextContent('EJ-2');
      expect(escrituras()).toEqual([]);
    });

    it('«Anterior» desde la recepción la cierra sin recibir', async () => {
      await empezar('purchases');
      await hasta('purchases', 'cantidades');
      anterior();
      await paso('Recibe la mercadería');
      expect(document.querySelector('[data-tour="pur-quantities"]')).toBeNull();
      expect(screen.getByText('0/12')).toBeInTheDocument();
    });
  });

  it('Transferencias: también se puede despachar y recibir desde el detalle', async () => {
    await empezar('transfers');
    await hasta('transfers', 'despachar');
    fireEvent.click(await screen.findByText('EJ-TR-2'));
    await waitFor(() => expect(tarjeta()).toBeNull());   // el detalle tapa la lista: el recorrido espera
    fireEvent.click(within(document.querySelector('.drawer')).getByRole('button', { name: 'Despachar' }));
    await paso('Recíbela cuando llegue');
    fireEvent.click(await screen.findByText('EJ-TR-2'));
    await waitFor(() => expect(tarjeta()).toBeNull());
    fireEvent.click(within(document.querySelector('.drawer')).getByRole('button', { name: 'Recibir' }));
    await paso('Todo queda aquí');
    expect(within(screen.getByText('EJ-TR-2').closest('tr')).getByText('Completada')).toBeInTheDocument();
    expect(escrituras()).toEqual([]);
  });
});
