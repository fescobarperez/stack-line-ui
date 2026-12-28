import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('../api/client.js', async (original) => ({ ...(await original()), api }));

import Maintenance from './Maintenance.jsx';

const pagina = (content) => ({ content, totalSize: content.length, totalPages: 1, pageNumber: 0, size: 100 });
let ajustes, sucursales, establecimientos;

const abrir = () => render(
  <MemoryRouter initialEntries={['/maintenance']}>
    <Routes>
      <Route path="/maintenance" element={<Maintenance pushToast={vi.fn()} />} />
      <Route path="/config" element={<p>Aquí se cambia</p>} />
    </Routes>
  </MemoryRouter>,
);
const seccion = (nombre) => fireEvent.click(within(document.querySelector('[data-tour="maint-tabs"]')).getByText(nombre));
const opcion = (nombre) => fireEvent.click(within(document.querySelector('[data-tour="maint-menu"]')).getByRole('button', { name: nombre }));
const editar = async (fila) => fireEvent.click(within((await screen.findByText(fila)).closest('tr')).getByRole('button', { name: /^Editar/ }));
const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

describe('Mantenimientos: editar no borra lo que no se ve', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    ajustes = [
      { settingKey: 'company.legal_name', settingValue: 'Maderas del Norte, S.A.' }, { settingKey: 'company.nit', settingValue: '123-4' },
      { settingKey: 'tax.regime', settingValue: 'PequenioContribuyente' }, { settingKey: 'tax.iva_rate', settingValue: '5' },
    ];
    sucursales = [{ id: 2, name: 'Zona 10', address: '10 calle', status: 'active', establishmentId: 4, establishmentName: 'Tienda' }];
    establecimientos = [{ id: 4, satCode: 1, commercialName: 'Tienda' }, { id: 5, satCode: 2, commercialName: 'Bodega' }];
    api.get.mockImplementation(async (ruta) => {
      const r = ruta.split('?')[0];
      if (r === '/api/settings') { if (!ajustes) throw new Error('sin conexión'); return ajustes; }
      if (r === '/api/company') return { name: 'Registrada', nit: '999' };
      if (r === '/api/branches') return sucursales;
      if (r === '/api/establishments') return establecimientos;
      if (r === '/api/suppliers') return pagina([{ id: 9, name: 'Ferretería Central', nit: '77-7', balance: 2500, status: 'active' }]);
      return [];
    });
    api.put.mockResolvedValue({}); api.post.mockResolvedValue({});
  });
  afterEach(() => vi.clearAllMocks());

  it('el saldo de un proveedor no viaja: lo llevan sus facturas', async () => {
    abrir();
    seccion('Inventario'); opcion('Compras y OCs');
    await editar('Ferretería Central');
    fireEvent.change(screen.getByDisplayValue('77-7'), { target: { value: '77-8' } });
    guardar();
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const [ruta, datos] = api.put.mock.calls[0];
    expect(ruta).toBe('/api/suppliers/9');
    expect(datos).toMatchObject({ name: 'Ferretería Central', nit: '77-8' });
    expect(datos).not.toHaveProperty('balance');
  });

  it('una sucursal conserva su establecimiento, y se le puede cambiar', async () => {
    abrir();
    seccion('Administración');
    await editar('Zona 10');
    expect(document.querySelector('.modal-head')).toHaveTextContent('Editar sucursal');
    guardar();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/branches/2', expect.objectContaining({ establishmentId: 4 })));

    await editar('Zona 10');
    const lista = screen.getByRole('combobox', { name: 'Establecimiento ante la SAT' });
    expect(lista.value).toBe('Tienda · Est. 1');
    fireEvent.focus(lista); fireEvent.mouseDown(lista); fireEvent.change(lista, { target: { value: 'Bod' } });
    fireEvent.mouseDown(await screen.findByRole('option', { name: /Bodega/ }));
    guardar();
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith('/api/branches/2', expect.objectContaining({ establishmentId: 5 })));
  });

  it('sin establecimientos registrados no se pregunta por uno, y se dice «Nueva sucursal»', async () => {
    establecimientos = [];
    abrir();
    seccion('Administración');
    await screen.findByText('Zona 10');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar sucursal' }));
    expect(document.querySelector('.modal-head')).toHaveTextContent('Nueva sucursal');
    expect(screen.queryByText('Establecimiento ante la SAT')).toBeNull();
  });

  it('Impuestos & SAT enseña lo guardado y lleva a Configuración', async () => {
    abrir();
    opcion(/Facturación|FEL/);
    expect(await screen.findByText('Maderas del Norte, S.A.')).toBeInTheDocument();
    expect(screen.getByText('Pequeño Contribuyente (5% sobre ventas)')).toBeInTheDocument();
    expect(screen.getByText('5 %')).toBeInTheDocument();
    expect(screen.getByText('Sin configurar')).toBeInTheDocument();   // la categoría SAT
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar en Configuración' }));
    expect(screen.getByText('Aquí se cambia')).toBeInTheDocument();
  });

  it('sin nada guardado usa lo que se registró, y si no se puede leer lo dice', async () => {
    ajustes = [];
    const { unmount } = abrir();
    opcion(/Facturación|FEL/);
    expect(await screen.findByText('Registrada')).toBeInTheDocument();
    expect(screen.getByText('12 %')).toBeInTheDocument();
    unmount();
    ajustes = null;
    abrir();
    opcion(/Facturación|FEL/);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron leer los datos fiscales.');
    ajustes = [];
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Registrada')).toBeInTheDocument();
  });
});
