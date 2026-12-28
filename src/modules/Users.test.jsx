import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('../api/client.js', async (original) => ({ ...(await original()), api }));

import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import Users from './Users.jsx';

const usuario = (id, name, roleName, mas = {}) => ({ id, name, email: `${id}@empresa.gt`, roleId: roleName ? roleName.length : null, roleName, status: 'active', branchIds: [], ...mas });
let usuarios;
const abrir = async () => {
  const pushToast = vi.fn();
  render(<ConfirmProvider><Users pushToast={pushToast} /></ConfirmProvider>);
  await screen.findByText('Ana Ruiz');
  return pushToast;
};
const marcar = (nombre) => fireEvent.click(within(screen.getByText(nombre).closest('tr')).getByRole('checkbox'));

describe('Usuarios y roles', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    sessionStorage.setItem('maya_session', JSON.stringify({ user: { id: 1, name: 'Ana Ruiz' } }));
    usuarios = [
      usuario(1, 'Ana Ruiz', 'Administrador'), usuario(2, 'Luis Paz', 'Cajero', { managerId: 1 }),
      usuario(3, 'Eva Sol', 'Cajero', { email: null }), usuario(4, 'Ex Cajero', 'Cajero', { status: 'inactive' }),
    ];
    api.get.mockImplementation(async (ruta) => {
      const r = ruta.split('?')[0];
      if (r === '/api/users') return usuarios;
      if (r === '/api/roles') return [{ id: 13, name: 'Administrador', permissions: ['*'] }, { id: 6, name: 'Cajero', permissions: ['pos|ver'] }, { id: 5, name: 'Bodega', permissions: [] }];
      if (r === '/api/branches') return [{ id: 1, name: 'Central' }];
      return [];
    });
    api.put.mockResolvedValue({}); api.post.mockResolvedValue({});
  });
  afterEach(() => { sessionStorage.clear(); vi.clearAllMocks(); });

  it('sin correo lo dice, no inventa uno; y cada rol cuenta a su gente', async () => {
    await abrir();
    expect(within(screen.getByText('Eva Sol').closest('tr')).getByText('Sin correo')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('@stackline.gt');
    fireEvent.click(document.querySelector('[data-tour="usr-roles-tab"]'));
    const cuenta = (rol) => within(document.querySelector('[data-tour="usr-roles"] table')).getByText(rol).closest('tr').querySelector('td.num').textContent;
    expect([cuenta('Administrador'), cuenta('Cajero'), cuenta('Bodega')]).toEqual(['1', '3', '0']);
  });

  it('pide 8 caracteres con letras y números; la sucursal es opcional', async () => {
    const pushToast = await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo usuario' }));
    const modal = within(document.querySelector('.modal'));
    fireEvent.change(modal.getByPlaceholderText('Ej. María García'), { target: { value: 'Rosa Gil' } });
    fireEvent.change(modal.getByPlaceholderText('usuario@empresa.com'), { target: { value: 'rosa@empresa.gt' } });
    const rol = modal.getByRole('combobox', { name: 'Rol' });
    fireEvent.focus(rol); fireEvent.mouseDown(rol); fireEvent.change(rol, { target: { value: 'Caj' } });
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Cajero' }));
    const clave = document.querySelector('[data-tour="usr-password"] input');
    for (const mala of ['abc123', 'solamenteletras', '1234567890']) {
      fireEvent.change(clave, { target: { value: mala } });
      fireEvent.click(modal.getByRole('button', { name: 'Crear usuario' }));
      expect(document.querySelector('[data-tour="usr-password"] .login-error')).toHaveTextContent('Mínimo 8 caracteres, con letras y números');
    }
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(clave, { target: { value: 'practica-1234' } });
    fireEvent.click(modal.getByRole('button', { name: 'Crear usuario' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Usuario creado', 'success'));
    expect(api.post).toHaveBeenCalledWith('/api/users', expect.objectContaining({ name: 'Rosa Gil', roleId: 6, branchId: null }));
  });

  it('desactiva a los marcados, menos a uno mismo y a los que ya lo están', async () => {
    const pushToast = await abrir();
    ['Ana Ruiz', 'Luis Paz', 'Eva Sol', 'Ex Cajero'].forEach(marcar);
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar seleccionados' }));
    const aviso = await screen.findByRole('alertdialog');
    expect(aviso).toHaveTextContent('¿Desactivar a 2 usuarios?');
    expect(aviso).toHaveTextContent('Luis Paz, Eva Sol.');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.put).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar seleccionados' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Usuarios desactivados: 2', 'success'));
    expect(api.put.mock.calls.map(([r, d]) => [r, d.status, d.managerId])).toEqual([['/api/users/2', 'inactive', 1], ['/api/users/3', 'inactive', null]]);
    expect(screen.queryByRole('button', { name: 'Desactivar seleccionados' })).toBeNull();
  });

  it('si uno falla, dice cuál; y a uno mismo no se puede', async () => {
    const pushToast = await abrir();
    marcar('Ana Ruiz');
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar seleccionados' }));
    expect(pushToast).toHaveBeenCalledWith('No puedes quitarte la entrada a ti.', 'danger');
    marcar('Luis Paz');
    api.put.mockRejectedValue(new Error('sin permiso'));
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar seleccionados' }));
    const aviso = await screen.findByRole('alertdialog');
    expect(aviso).toHaveTextContent('¿Desactivar a Luis Paz?');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo desactivar a todos. Luis Paz: sin permiso', 'danger'));
  });
});
