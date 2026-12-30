// POS → un solo buscador: código de barras, SKU o nombre en el mismo campo, la
// cantidad delante («100*») y cada producto en la cantidad en que se vende.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const { PRODUCTOS, CAJAS } = vi.hoisted(() => ({
  CAJAS: [],
  PRODUCTOS: [
    { id: 1, sku: 'FER-01', barcode: '7401234567890', name: 'Martillo', brand: 'Truper', price: 85, sellStep: 1, categoryId: 1, categoryName: 'Herramienta', unit: 'Unidad', tracksStock: true, stock: 4, minStock: 2, stockElsewhere: 0 },
    { id: 2, sku: 'FER-02', barcode: '7409999999999', name: 'Cable THHN', brand: 'Phelps', price: 3.33, sellStep: 0.5, categoryId: 2, categoryName: 'Eléctrico', unit: 'Metro', tracksStock: true, stock: 0, minStock: 0, stockElsewhere: 120 },
    { id: 3, sku: 'FER-03', barcode: null, name: 'Regla 2x4 pino', brand: null, price: 30, sellStep: 1, categoryId: 3, categoryName: 'Madera', unit: 'Unidad', tracksStock: true, stock: 9, minStock: 0, stockElsewhere: 0 },
    { id: 4, sku: 'FER-04', barcode: null, name: 'Martillo de goma', brand: null, price: 40, sellStep: 1, categoryId: 1, categoryName: 'Herramienta', unit: 'Unidad', tracksStock: true, stock: 9, minStock: 0, stockElsewhere: 0 },
  ],
}));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [{ id: 1, name: 'Herramienta' }, { id: 2, name: 'Eléctrico' }] }));
vi.mock('../hooks/useOperations.js', () => ({ useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../hooks/useMasters.js', () => ({ useBranches: () => ({ items: [] }) }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn(async () => ({ promotions: [], lines: [], totalDiscount: 0 })) }));
vi.mock('../api/pos.js', () => ({ getPosOptions: async () => ({}), getPosCredit: vi.fn(), createSale: vi.fn(), listPosProducts: vi.fn() }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { createSale, listPosProducts } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

/** Como contesta el ERP. */
const servidor = async ({ q = '', categoryId, ids = [], page = 0, size = 40 }) => {
  const palabras = q.toLowerCase().replace(/(\d)\s*x\s*(?=\d)/g, '$1x').split(' ').filter(Boolean);
  const hay = PRODUCTOS.filter((p) => (ids.length ? ids.includes(p.id) : (categoryId == null || p.categoryId === categoryId)
    && palabras.every((w) => [p.sku, p.barcode, p.name, p.brand, p.categoryName].join(' ').toLowerCase().includes(w))));
  const exact = (p) => [p.sku, p.barcode].some((c) => c && c.toLowerCase() === q.toLowerCase());
  return { content: hay.map((p) => ({ ...p, exact: exact(p) })).slice(page * size, (page + 1) * size), totalSize: hay.length };
};

const campo = () => screen.getByRole('textbox', { name: 'Busca un producto o escanea su código' });
const renglon = (nombre) => screen.getByRole('group', { name: `Cantidad de ${nombre}` });
const cantidad = (nombre) => within(renglon(nombre)).getByRole('textbox', { name: 'Cantidad' });
const escribir = (texto, enter = true) => {
  fireEvent.change(campo(), { target: { value: texto } });
  if (enter) fireEvent.keyDown(campo(), { key: 'Enter' });
};
/** Un lector: cada carácter 5 ms después del anterior, en donde esté el cursor. */
let reloj = 1000;
const escanear = (codigo, { enter = true, donde = document.activeElement, trabadas = 0 } = {}) => {
  const tecla = (key) => {
    const e = createEvent.keyDown(donde, { key });
    Object.defineProperty(e, 'timeStamp', { value: (reloj += 5) });
    fireEvent(donde, e);
    return !e.defaultPrevented;
  };
  reloj += 1000;
  let escrito = donde.value ?? '';
  // Seleccionado, lo que se escribe lo reemplaza.
  if (donde.selectionStart === 0 && donde.selectionEnd === escrito.length) escrito = '';
  for (const [i, c] of [...codigo].entries()) {
    if (i < trabadas) reloj += 60;
    if (tecla(c) && donde.matches('input')) { escrito += c; fireEvent.change(donde, { target: { value: escrito } }); escrito = donde.value; }
  }
  return enter ? tecla('Enter') : true;
};
let pushToast;
const montar = async () => {
  pushToast = vi.fn();
  render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);
  await screen.findByRole('button', { name: /Martillo de goma/ });
};
const peticiones = () => listPosProducts.mock.calls.length;

describe('POS · un solo buscador', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    CAJAS.splice(0, CAJAS.length, { id: 3, status: 'open', userId: 5, branchId: 7, businessDate: hoyISO(), branchName: 'Central' });
    listPosProducts.mockImplementation(servidor);
    createSale.mockResolvedValue({ id: 90, docNumber: 'F-1' });
    vi.stubGlobal('innerWidth', 1280); // escritorio: el cursor vuelve al buscador
  });
  afterEach(() => vi.unstubAllGlobals());

  it('abre con una sola petición, la de la sucursal del turno', async () => {
    await montar();
    expect(listPosProducts.mock.calls).toEqual([[{ q: '', categoryId: null, branchId: 7, clientId: null, size: 40 }]]);
    expect(screen.getByRole('button', { name: /Cable THHN/ })).toHaveTextContent('120 en otra sucursal');
  });

  it.each([['el código de barras', '7401234567890'], ['el SKU, en minúsculas', 'fer-01'], ['la marca, si es el único', 'truper']])('Enter agrega con %s', async (_, texto) => {
    await montar();
    escribir(texto);
    await waitFor(() => expect(cantidad('Martillo')).toHaveValue('1'));
    expect(campo()).toHaveValue('');
  });

  it('con varios que coinciden no adivina: deja el texto y la lista', async () => {
    await montar();
    escribir('martillo');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Hay varios productos: elige uno de la lista', 'danger'));
    expect(campo()).toHaveValue('martillo');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Cable THHN/ })).toBeNull());
    escribir('zzz');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Ningún producto coincide con «zzz»', 'danger'));
  });

  it('mientras se escribe busca en todo el catálogo, aunque haya una categoría elegida', async () => {
    await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Eléctrico' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Martillo/ })).toBeNull());
    escribir('goma', false);
    expect(await screen.findByRole('button', { name: /Martillo de goma/ })).toBeInTheDocument();
    expect(listPosProducts).toHaveBeenLastCalledWith({ q: 'goma', categoryId: null, branchId: 7, clientId: null, size: 40 });
    fireEvent.click(screen.getByRole('button', { name: 'Eléctrico' }));
    expect(campo()).toHaveValue('');
    expect(await screen.findByRole('button', { name: /Cable THHN/ })).toBeInTheDocument();
  });

  describe('«100 ×»', () => {
    it('100* y el código escaneado agregan 100, y otra vez suma', async () => {
      await montar();
      for (const total of ['100', '200']) {
        escribir('100*', false);
        expect(screen.getByRole('button', { name: 'Quitar la cantidad 100' })).toHaveTextContent('100 ×');
        expect(campo()).toHaveValue('');
        act(() => campo().focus());
        escanear('7401234567890');
        // eslint-disable-next-line no-await-in-loop
        await waitFor(() => expect(cantidad('Martillo')).toHaveValue(total));
        expect(screen.queryByRole('button', { name: /Quitar la cantidad/ })).toBeNull();
      }
    });

    it('con el nombre: se elige de la lista y entra con esa cantidad', async () => {
      await montar();
      escribir('12.5x cable', false);
      expect(campo()).toHaveValue('cable');
      fireEvent.click(screen.getByRole('button', { name: /Cable THHN/ }));
      expect(cantidad('Cable THHN')).toHaveValue('12.5');
      expect(screen.queryByRole('button', { name: /Quitar la cantidad/ })).toBeNull();
      expect(screen.getByText('Q 3.33 / Metro')).toBeInTheDocument();
    });

    it('2x4 y 2 x 4 son la medida; pegada a un SKU es cantidad', async () => {
      await montar();
      escribir('2x4 pino');
      await waitFor(() => expect(cantidad('Regla 2x4 pino')).toHaveValue('1'));
      escribir('2 x 4 pino');
      await waitFor(() => expect(cantidad('Regla 2x4 pino')).toHaveValue('2'));
      escribir('5xFER-01');
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('5'));
    });

    it('borrar hacia atrás la quita y deja el texto', async () => {
      await montar();
      escribir('3* martillo', false);
      campo().setSelectionRange(0, 0);
      fireEvent.keyDown(campo(), { key: 'Backspace' });
      expect(screen.queryByRole('button', { name: /Quitar la cantidad/ })).toBeNull();
      expect(campo()).toHaveValue('martillo');
    });

    it('medio martillo no entra, y se puede corregir', async () => {
      await montar();
      escribir('0.5* fer-01');
      await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Martillo se vende por unidad entera', 'danger'));
      expect(screen.queryByRole('group', { name: 'Cantidad de Martillo' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Quitar la cantidad 0.5' })).toBeInTheDocument();
      expect(campo()).toHaveValue('fer-01');
    });

    it('lo que no entró queda marcado: el siguiente lo reemplaza, y Escape limpia todo', async () => {
      await montar();
      act(() => campo().focus());
      escanear('0.5*7401234567890', { enter: false });
      await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Martillo se vende por unidad entera', 'danger'));
      await waitFor(() => expect([campo().value, campo().selectionStart, campo().selectionEnd]).toEqual(['7401234567890', 0, 13]));
      escanear('7409999999999');
      await waitFor(() => expect(cantidad('Cable THHN')).toHaveValue('0.5'));
      expect(campo()).toHaveValue('');
      escribir('3* no-existe');
      await waitFor(() => expect(campo()).toHaveValue('no-existe'));
      fireEvent.keyDown(campo(), { key: 'Escape' });
      expect(campo()).toHaveValue('');
      expect(screen.queryByRole('button', { name: /Quitar la cantidad/ })).toBeNull();
    });
  });

  describe('cantidad en el renglón', () => {
    it('se escribe, Enter regresa al buscador, y los botones avanzan de a lo que se vende', async () => {
      await montar();
      escribir('fer-02');
      await waitFor(() => expect(cantidad('Cable THHN')).toHaveValue('1'));
      act(() => cantidad('Cable THHN').focus());
      fireEvent.change(cantidad('Cable THHN'), { target: { value: '12.5' } });
      fireEvent.keyDown(cantidad('Cable THHN'), { key: 'Enter' });
      expect(campo()).toHaveFocus();
      fireEvent.click(within(renglon('Cable THHN')).getByRole('button', { name: 'Más' }));
      expect(cantidad('Cable THHN')).toHaveValue('13');
      fireEvent.click(within(renglon('Cable THHN')).getByRole('button', { name: 'Menos' }));
      expect(cantidad('Cable THHN')).toHaveValue('12.5');
    });

    it('la que no se vende así vuelve a como estaba', async () => {
      await montar();
      escribir('fer-02');
      await waitFor(() => renglon('Cable THHN'));
      for (const [mal, mensaje] of [['0.3', 'Cable THHN se vende de 0.5 en 0.5'], ['abc', 'Escribe la cantidad con números']]) {
        fireEvent.focus(cantidad('Cable THHN'));
        fireEvent.change(cantidad('Cable THHN'), { target: { value: mal } });
        fireEvent.blur(cantidad('Cable THHN'));
        expect(pushToast).toHaveBeenLastCalledWith(mensaje, 'danger');
        expect(cantidad('Cable THHN')).toHaveValue('1');
      }
    });

    it('escanear con el cursor ahí agrega el producto y no toca la cantidad', async () => {
      await montar();
      escribir('3* fer-02');
      await waitFor(() => expect(cantidad('Cable THHN')).toHaveValue('3'));
      act(() => cantidad('Cable THHN').focus());
      escanear('7401234567890');
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('1'));
      expect(cantidad('Cable THHN')).toHaveValue('3');
      expect(campo()).toHaveFocus();
    });
  });

  describe('lector', () => {
    it('tres seguidos entran los tres, en orden y sin volver a pedir la lista', async () => {
      await montar();
      act(() => campo().focus());
      ['7401234567890', '7409999999999', '7401234567890'].forEach((c) => escanear(c));
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('2'));
      expect(screen.getAllByRole('group', { name: /Cantidad de/ }).map((g) => g.getAttribute('aria-label'))).toEqual(['Cantidad de Martillo', 'Cantidad de Cable THHN']);
      expect(peticiones()).toBe(4);
    });

    it('si no manda Enter, el código completo entra igual; un texto rápido no', async () => {
      await montar();
      act(() => campo().focus());
      escanear('7401234567890', { enter: false });
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('1'));
      expect(campo()).toHaveValue('');
      escanear('martillo', { enter: false });
      await screen.findByRole('button', { name: /Martillo de goma/ });
      await new Promise((ok) => { setTimeout(ok, 300); });
      expect(campo()).toHaveValue('martillo');
      expect(cantidad('Martillo')).toHaveValue('1');
      expect(pushToast).not.toHaveBeenCalled();
    });

    it.each([['con Enter', true], ['sin Enter', false]])('si se traba en las primeras teclas, vale el código completo (%s)', async (_, enter) => {
      await montar();
      act(() => campo().focus());
      escanear('100*7401234567890', { enter, trabadas: 9 });
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('100'));
      expect(campo()).toHaveValue('');
      expect(pushToast).not.toHaveBeenCalled();
    });

    it('con algo escrito antes, entra lo escaneado', async () => {
      await montar();
      act(() => campo().focus());
      escribir('cable', false);
      campo().setSelectionRange(5, 5);
      escanear('7401234567890');
      await waitFor(() => expect(cantidad('Martillo')).toHaveValue('1'));
      expect(campo()).toHaveValue('');
    });

    it('sin el cursor en el buscador también se lee, y su Enter no presiona el botón marcado', async () => {
      await montar();
      const goma = screen.getByRole('button', { name: /Martillo de goma/ });
      act(() => goma.focus());
      expect(escanear('7409999999999')).toBe(false); // preventDefault
      await waitFor(() => expect(cantidad('Cable THHN')).toHaveValue('1'));
      expect(screen.queryByRole('group', { name: 'Cantidad de Martillo de goma' })).toBeNull();
    });
  });

  it('en táctil el cursor no va al buscador: abriría el teclado de la pantalla', async () => {
    vi.stubGlobal('innerWidth', 800);
    await montar();
    fireEvent.click(screen.getByRole('button', { name: /Martillo de goma/ }));
    expect(campo()).not.toHaveFocus();
  });

  it('cobra cada renglón al centavo y después solo actualiza lo vendido', async () => {
    await montar();
    escribir('12.5* fer-02');
    await waitFor(() => expect(cantidad('Cable THHN')).toHaveValue('12.5'));
    escribir('fer-01');
    await waitFor(() => renglon('Martillo'));
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toHaveTextContent('Q 126.63');
    expect(screen.getByText('2 artículos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Tarjeta/ }));
    const antes = peticiones();
    PRODUCTOS[0].stock = 1;
    fireEvent.click(screen.getByRole('button', { name: /Confirmar cobro/ }));
    await waitFor(() => expect(createSale).toHaveBeenCalled());
    expect(createSale.mock.calls[0][0].items).toEqual([
      expect.objectContaining({ productId: 2, quantity: 12.5, unitPrice: 3.33 }), expect.objectContaining({ productId: 1, quantity: 1, unitPrice: 85 }),
    ]);
    expect(await screen.findByText('Quedan 1')).toBeInTheDocument();
    PRODUCTOS[0].stock = 4;
    expect(listPosProducts.mock.calls.slice(antes)).toEqual([[{ ids: [1, 2], branchId: 7, size: 100 }]]);
  });

  it('si el ERP no contesta lo dice y se puede reintentar', async () => {
    listPosProducts.mockRejectedValue(new Error('caído'));
    render(<MemoryRouter><POSModule pushToast={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    listPosProducts.mockImplementation(servidor);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: /Martillo de goma/ })).toBeInTheDocument();
  });

  it('pide de 40 en 40', async () => {
    const muchos = Array.from({ length: 90 }, (_, i) => ({ ...PRODUCTOS[0], id: 100 + i, sku: `T-${i}`, name: `Tornillo ${i}` }));
    listPosProducts.mockImplementation(async ({ page = 0, size }) => ({ content: muchos.slice(page * size, (page + 1) * size), totalSize: 90 }));
    render(<MemoryRouter><POSModule pushToast={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver más (40 de 90)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ver más (80 de 90)' }));
    expect(await screen.findByRole('button', { name: /Tornillo 89/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver más/ })).toBeNull();
  });
});
