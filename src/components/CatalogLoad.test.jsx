import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import CatalogLoad from './CatalogLoad.jsx';
import * as api from '../api/catalogLoad.js';

vi.mock('../api/catalogLoad.js', () => ({
  listCatalogLoads: vi.fn(), catalogLoadRows: vi.fn(), reviewCatalogLoad: vi.fn(), saveCatalogLoad: vi.fn(), discardCatalogLoad: vi.fn(),
}));

const SUCURSALES = [{ id: 1, name: 'Central', status: 'active' }, { id: 2, name: 'Zona 4', status: 'active' }, { id: 3, name: 'Cerrada', status: 'inactive' }];
const carga = (cambios) => ({
  id: 7, fileName: 'lista.csv', branchId: 1, branchName: 'Central', userName: 'Ana', status: 'review', createdAt: '2026-12-28T15:00:00Z', finishedAt: null,
  rows: 3, creates: 1, updates: 1, same: 0, errors: 1, notes: 0, saved: 0, openingProducts: 1, openingValue: 340.5, stockSkipped: 1,
  newCategories: ['Plomería'], newUnits: [], ...cambios,
});
const fila = (row, action, cells, extra) => ({ row, action, productId: null, message: null, note: null, opening: null, cells, ...extra });
const CSV = 'Código,Nombre,Precio,Pasillo\nA-1,Tubo,12,4\nA-2,Codo,3,4\nA-3,,x,4\n';

function subir(texto = CSV) {
  const file = { name: 'lista.csv', arrayBuffer: async () => new TextEncoder().encode(texto).buffer };
  fireEvent.change(screen.getByLabelText('Archivo del catálogo'), { target: { files: [file] } });
}
const boton = (name) => screen.getByRole('button', { name });

describe('Cargar catálogo', () => {
  let pushToast; let onLoaded; let onBack;
  const abrir = (branches = SUCURSALES) => render(<CatalogLoad branches={branches} pushToast={pushToast} onLoaded={onLoaded} onBack={onBack} />);
  beforeEach(() => {
    pushToast = vi.fn(); onLoaded = vi.fn(); onBack = vi.fn();
    api.listCatalogLoads.mockResolvedValue([]);
    api.catalogLoadRows.mockImplementation(async (id, { kind }) => ({
      content: kind === 'error' ? [fila(4, 'error', { sku: 'A-3', price: 'x' }, { message: 'Falta el nombre' })] : [fila(2, 'create', { sku: 'A-1', name: 'Tubo' })], totalSize: 1,
    }));
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('enseña qué cambiaría y guarda por bloques hasta terminar', async () => {
    api.reviewCatalogLoad.mockResolvedValue(carga());
    let soltar;
    api.saveCatalogLoad.mockResolvedValueOnce(carga({ status: 'saving', saved: 1 }))
      .mockImplementationOnce(() => new Promise((r) => { soltar = r; }));
    abrir();
    subir();
    await screen.findByText('Esto es lo que va a pasar');
    expect(api.reviewCatalogLoad).toHaveBeenCalledWith({
      fileName: 'lista.csv', branchId: 1, fields: ['sku', 'name', 'price'],
      rows: [{ row: 2, values: ['A-1', 'Tubo', '12'] }, { row: 3, values: ['A-2', 'Codo', '3'] }, { row: 4, values: ['A-3', '', 'x'] }],
    });
    // Lo primero que se ve es lo que hay que corregir.
    expect(await screen.findByText('Falta el nombre')).toBeTruthy();
    expect(screen.getByText(/no se cargan: Pasillo/)).toBeTruthy();
    expect(screen.getByText(/Se crearán estas categorías: Plomería/)).toBeTruthy();
    expect(screen.getByText('Q 340.50')).toBeTruthy();
    expect(api.saveCatalogLoad).not.toHaveBeenCalled();

    fireEvent.click(boton(/Cargar 2 productos/));
    expect(await screen.findByText(/1 de 2 productos/)).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
    expect(boton(/Volver a Inventario/).disabled).toBe(true);
    soltar(carga({ status: 'done', saved: 2 }));
    await screen.findByText('Catálogo cargado');
    expect(api.saveCatalogLoad).toHaveBeenCalledTimes(2);
    expect(onLoaded).toHaveBeenCalledTimes(1);
    expect(pushToast).toHaveBeenCalledWith('Catálogo cargado', 'success');
    fireEvent.click(boton('Ver productos'));
    expect(onBack).toHaveBeenCalled();
  });

  it('con muchas categorías nuevas dice las primeras y cuántas faltan', async () => {
    api.reviewCatalogLoad.mockResolvedValue(carga({ newCategories: Array.from({ length: 40 }, (_, i) => `Familia ${i + 1}`) }));
    abrir();
    subir();
    expect(await screen.findByText(/Se crearán estas categorías: Familia 1, .*Familia 8 y 32 más\./)).toBeTruthy();
  });

  it('abre la revisión aunque el ERP omita las listas vacías', async () => {
    const { newCategories, newUnits, ...sinListas } = carga();
    api.reviewCatalogLoad.mockResolvedValue(sinListas);
    api.catalogLoadRows.mockResolvedValue({ content: [{ row: 4, action: 'error', message: 'Falta el código' }], totalSize: 1 });
    abrir();
    subir();
    await screen.findByText('Esto es lo que va a pasar');
    expect(await screen.findByText('Falta el código')).toBeTruthy();
    expect(screen.queryByText(/Se crearán estas categorías|no están en Unidades/)).toBeNull();
  });

  it('si se corta, dice por qué y se continúa', async () => {
    api.reviewCatalogLoad.mockResolvedValue(carga({ errors: 0 }));
    api.saveCatalogLoad.mockResolvedValueOnce(carga({ errors: 0, status: 'saving', saved: 1 })).mockRejectedValueOnce(new Error('Se fue la conexión'));
    abrir();
    subir();
    fireEvent.click(await screen.findByRole('button', { name: /Cargar 2 productos/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Se fue la conexión');
    expect(screen.getByText('Esta carga quedó a medias')).toBeTruthy();
    expect(onLoaded).not.toHaveBeenCalled();
    api.saveCatalogLoad.mockResolvedValueOnce(carga({ errors: 0, status: 'done', saved: 2 }));
    fireEvent.click(boton('Continuar'));
    await screen.findByText('Catálogo cargado');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('la que quedó a medias se retoma desde la lista', async () => {
    api.listCatalogLoads.mockResolvedValue([carga({ status: 'saving', saved: 1 }), carga({ id: 6, fileName: 'vieja.xlsx', status: 'done' })]);
    api.saveCatalogLoad.mockResolvedValueOnce(carga({ status: 'done', saved: 2 }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    await screen.findByText('Catálogo cargado');
    expect(api.saveCatalogLoad).toHaveBeenCalledWith(7);
  });

  it('con otra sucursal lo revisa de nuevo; con una sola no pregunta', async () => {
    api.reviewCatalogLoad.mockImplementation(async ({ branchId }) => carga({ branchId, branchName: SUCURSALES[branchId - 1].name }));
    const { unmount } = abrir();
    subir();
    await screen.findByText('Esto es lo que va a pasar');
    fireEvent.focus(screen.getByLabelText('Sucursal donde entra la existencia inicial'));
    fireEvent.mouseDown(await screen.findByText('Zona 4'));
    await waitFor(() => expect(api.reviewCatalogLoad).toHaveBeenCalledTimes(2));
    expect(api.reviewCatalogLoad.mock.calls[1][0].branchId).toBe(2);
    await screen.findByText(/1 producto en Zona 4/);
    unmount();
    abrir([SUCURSALES[0]]);
    expect(screen.queryByLabelText('Sucursal donde entra la existencia inicial')).toBeNull();
  });

  it('sin nada que guardar no ofrece cargar, y se descarta', async () => {
    api.reviewCatalogLoad.mockResolvedValue(carga({ creates: 0, updates: 0, errors: 0, same: 3 }));
    api.discardCatalogLoad.mockResolvedValue(null);
    abrir();
    subir();
    await screen.findByText(/Todo está igual/);
    expect(screen.queryByRole('button', { name: /^Cargar \d/ })).toBeNull();
    fireEvent.click(boton('Descartar'));
    await screen.findByText('2. Sube tu archivo');
    expect(api.discardCatalogLoad).toHaveBeenCalledWith(7);
  });

  it('un archivo que no sirve dice por qué y deja elegir otro', async () => {
    abrir();
    subir('Nombre,Precio\nTubo,3');
    expect((await screen.findByRole('alert')).textContent).toContain('«Código»');
    expect(api.reviewCatalogLoad).not.toHaveBeenCalled();
    expect(boton(/Elige el archivo/).disabled).toBe(false);
  });
});
