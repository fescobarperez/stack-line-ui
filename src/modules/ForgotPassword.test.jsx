import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/auth.js', () => ({ login: vi.fn(), lookupCompany: vi.fn(), requestPasswordReset: vi.fn() }));
import { lookupCompany, requestPasswordReset } from '../api/auth.js';
import Login from './Login.jsx';
import ForgotPassword from './ForgotPassword.jsx';

const montar = () => render(
  <MemoryRouter initialEntries={['/login']}>
    <Routes>
      <Route path="/login" element={<Login onLogin={() => {}} />} />
      <Route path="/recuperar" element={<ForgotPassword />} />
    </Routes>
  </MemoryRouter>,
);
const escribe = (campo, v) => fireEvent.change(screen.getByLabelText(campo), { target: { value: v } });
const pulsa = (nombre) => fireEvent.click(screen.getByRole('button', { name: nombre }));

/** Desde el login, con el código y el correo ya escritos. */
function abrir() {
  montar();
  escribe('Código de empresa', 'corvex');
  escribe('Correo electrónico', 'ana@corvex.gt');
  pulsa('¿Olvidaste tu contraseña?');
}

describe('Recuperar la contraseña', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    lookupCompany.mockResolvedValue({ name: 'Corvex' });
    await i18n.changeLanguage('es');
  });

  it('trae lo escrito en el login, pide el enlace y no afirma que la cuenta exista', async () => {
    requestPasswordReset.mockResolvedValue({ byEmail: true });
    abrir();
    expect(screen.getByLabelText('Código de empresa')).toHaveValue('corvex');
    pulsa('Enviar enlace');
    expect(await screen.findByText(/^Si ana@corvex.gt tiene una cuenta/)).toBeInTheDocument();
    expect(requestPasswordReset).toHaveBeenCalledWith({ companyCode: 'corvex', email: 'ana@corvex.gt' });

    pulsa('Volver al inicio de sesión');
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('ana@corvex.gt');
  });

  it('si la empresa no envía correos, manda con el administrador', async () => {
    requestPasswordReset.mockResolvedValue({ byEmail: false });
    abrir();
    pulsa('Enviar enlace');
    expect(await screen.findByText(/no tiene configurado el envío de correos/)).toBeInTheDocument();
    expect(screen.queryByText('Revisa tu correo')).toBeNull();
  });

  it('revisa los campos y señala el código que no existe', async () => {
    montar();
    pulsa('¿Olvidaste tu contraseña?');
    pulsa('Enviar enlace');
    expect(screen.getByText('Ingresa el código de tu empresa')).toBeInTheDocument();
    expect(requestPasswordReset).not.toHaveBeenCalled();

    requestPasswordReset.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }));
    escribe('Código de empresa', 'nada');
    escribe('Correo electrónico', 'ana@corvex.gt');
    pulsa('Enviar enlace');
    expect(await screen.findByText('Código de empresa no encontrado')).toBeInTheDocument();
  });

  it('muestra lo que dice el ERP si hay que esperar', async () => {
    requestPasswordReset.mockRejectedValue(Object.assign(new Error('Demasiados intentos.'), { status: 429 }));
    abrir();
    pulsa('Enviar enlace');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Demasiados intentos.'));
    expect(screen.getByRole('button', { name: 'Enviar enlace' })).toBeEnabled();
  });
});
