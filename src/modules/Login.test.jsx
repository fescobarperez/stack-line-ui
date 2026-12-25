import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/auth.js', () => ({ login: vi.fn(), lookupCompany: vi.fn() }));
import { login, lookupCompany } from '../api/auth.js';
import Login from './Login.jsx';

const codigo = () => screen.getByLabelText('Código de empresa');
const escribe = (v) => fireEvent.change(codigo(), { target: { value: v } });
const montar = (onLogin = vi.fn()) => { render(<MemoryRouter><Login onLogin={onLogin} /></MemoryRouter>); return onLogin; };
const error = (status) => Object.assign(new Error('x'), { status });

describe('Empresa en el login', () => {
  beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('es'); });

  it('muestra el nombre y el ambiente que dice el ERP, y pregunta una sola vez al terminar de escribir', async () => {
    lookupCompany.mockResolvedValue({ name: 'Corvex', environment: 'DEV' });
    montar();
    for (const v of ['c', 'cor', ' corvex ']) escribe(v);

    expect(await screen.findByText('Corvex')).toBeInTheDocument();
    expect(screen.getByText('DEV')).toBeInTheDocument();
    expect(lookupCompany).toHaveBeenCalledTimes(1);
    expect(lookupCompany.mock.calls[0][0]).toBe('CORVEX');
  });

  it('en producción no hay etiqueta de ambiente', async () => {
    lookupCompany.mockResolvedValue({ name: 'Stackline' });
    montar();
    escribe('STACKLINE');
    expect((await screen.findByRole('status')).textContent).toBe('Stackline');
  });

  it('avisa si el código no existe y quita el aviso al corregirlo', async () => {
    lookupCompany.mockRejectedValueOnce(error(404));
    montar();
    escribe('TIENDA-DEMO');
    expect(await screen.findByText('Código de empresa no encontrado')).toBeInTheDocument();
    escribe('TIENDA');
    expect(screen.queryByText('Código de empresa no encontrado')).toBeNull();
  });

  it('una respuesta atrasada no pisa el código nuevo', async () => {
    let tarde;
    lookupCompany.mockImplementationOnce(() => new Promise((r) => { tarde = r; }));
    montar();
    escribe('CORVEX');
    await waitFor(() => expect(lookupCompany).toHaveBeenCalledTimes(1));
    lookupCompany.mockResolvedValue({ name: 'Stackline', environment: 'DEV' });
    escribe('STACKLINE');
    tarde({ name: 'Corvex', environment: 'DEV' });
    expect(await screen.findByText('Stackline', { selector: '.login-company-name' })).toBeInTheDocument();
    expect(screen.queryByText('Corvex')).toBeNull();
  });

  it('si el ERP pide esperar o no contesta, no estorba: se puede entrar igual', async () => {
    lookupCompany.mockRejectedValue(error(429));
    login.mockResolvedValue({ token: 'x' });
    const onLogin = montar();
    escribe('STACKLINE');
    await waitFor(() => expect(lookupCompany).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.gt' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'prueba123' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar al sistema' }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ token: 'x' }));
  });
});
