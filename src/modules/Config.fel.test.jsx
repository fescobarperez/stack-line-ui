import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// Configuración → FEL / SAT: el certificador va a su propio endpoint y la
// contraseña nunca vuelve del servidor.
const api = vi.hoisted(() => ({
  listSettings: vi.fn(),
  putSetting: vi.fn(),
  getFelSettings: vi.fn(),
  saveFelSettings: vi.fn(),
  testFelSettings: vi.fn(),
}));

vi.mock('../api/wave2.js', () => ({
  listSettings: api.listSettings,
  putSetting: api.putSetting,
  uploadCompanyLogo: vi.fn(),
  getMailSettings: vi.fn(() => Promise.resolve(null)),
  saveMailSettings: vi.fn(() => Promise.resolve({})),
  testMailSettings: vi.fn(),
}));
vi.mock('../api/fel.js', () => ({
  getFelSettings: api.getFelSettings,
  saveFelSettings: api.saveFelSettings,
  testFelSettings: api.testFelSettings,
}));
vi.mock('../api/inventory.js', () => ({ testInventoryWhatsapp: vi.fn() }));
vi.mock('../components/StockLocationsManager.jsx', () => ({ default: () => null }));

import Config from './Config.jsx';

const DIGIFACT = {
  provider: 'digifact', environment: 'pruebas', username: 'USER_TEST',
  hasPassword: true, issuerNit: '44653948', credentialsKeyReady: true,
};

async function abrirFel(pushToast = vi.fn()) {
  render(<Config pushToast={pushToast} />);
  fireEvent.click(await screen.findByRole('button', { name: /FEL \/ SAT/ }));
  return pushToast;
}

describe('Configuración · Certificador FEL', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    api.listSettings.mockResolvedValue([]);
    api.putSetting.mockResolvedValue({});
    api.getFelSettings.mockResolvedValue(DIGIFACT);
    api.saveFelSettings.mockImplementation(async (body) => ({ ...DIGIFACT, ...body, hasPassword: true }));
  });

  afterEach(() => vi.clearAllMocks());

  it('muestra lo guardado sin la contraseña y con el usuario que usará Digifact', async () => {
    await abrirFel();
    expect(await screen.findByDisplayValue('USER_TEST')).toBeInTheDocument();
    expect(screen.getByText('Se autentica como GT.000044653948.USER_TEST')).toBeInTheDocument();
    expect(screen.getByText('Ya hay una contraseña guardada. Déjalo vacío para no cambiarla.')).toBeInTheDocument();
  });

  it('guardar con la contraseña en blanco la conserva', async () => {
    await abrirFel();
    fireEvent.change(await screen.findByDisplayValue('USER_TEST'), { target: { value: 'USER_PROD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.saveFelSettings).toHaveBeenCalledWith({
      provider: 'digifact', environment: 'pruebas', username: 'USER_PROD', password: null,
    }));
  });

  it('sin cambios en el certificador no lo vuelve a guardar', async () => {
    const pushToast = await abrirFel();
    await screen.findByDisplayValue('USER_TEST');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Configuración guardada correctamente', 'success'));
    expect(api.saveFelSettings).not.toHaveBeenCalled();
  });

  it('si no se pudo leer el certificador, guardar no lo pisa', async () => {
    api.getFelSettings.mockRejectedValue(new Error('sin red'));
    const pushToast = await abrirFel();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Configuración guardada correctamente', 'success'));
    expect(api.saveFelSettings).not.toHaveBeenCalled();
  });

  it('una contraseña nueva se manda una vez y el campo se vacía', async () => {
    await abrirFel();
    await screen.findByDisplayValue('USER_TEST');
    const clave = document.querySelector('input[type="password"]');
    fireEvent.change(clave, { target: { value: 'nueva-clave' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.saveFelSettings).toHaveBeenCalledWith(
      expect.objectContaining({ password: 'nueva-clave' })));
    await waitFor(() => expect(document.querySelector('input[type="password"]')).toHaveValue(''));
  });

  it('probar la conexión muestra lo que respondió Digifact', async () => {
    api.testFelSettings.mockResolvedValue({ ok: false, message: 'Digifact rechazó el usuario o la contraseña (HTTP 401).' });
    await abrirFel();
    await screen.findByDisplayValue('USER_TEST');
    fireEvent.click(screen.getByRole('button', { name: 'Probar conexión' }));
    expect(await screen.findByText('Digifact rechazó el usuario o la contraseña (HTTP 401).')).toBeInTheDocument();
  });

  it('en modo simulado no pide usuario ni contraseña', async () => {
    api.getFelSettings.mockResolvedValue({ ...DIGIFACT, provider: 'simulado', username: null, hasPassword: false });
    await abrirFel();
    await waitFor(() => expect(api.getFelSettings).toHaveBeenCalled());
    expect(screen.queryByText('Usuario FEL')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Probar conexión' })).toBeNull();
  });

  it('avisa si el servidor no puede cifrar credenciales', async () => {
    api.getFelSettings.mockResolvedValue({ ...DIGIFACT, credentialsKeyReady: false });
    await abrirFel();
    expect(await screen.findByText(/CREDENTIALS_KEY/)).toBeInTheDocument();
  });
});
