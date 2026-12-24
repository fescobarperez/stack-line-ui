import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// Configuración → FEL / SAT: solo lo de la empresa. El certificador y sus
// credenciales se registran y se asignan en la consola de Stackline.
const api = vi.hoisted(() => ({ listSettings: vi.fn(), putSetting: vi.fn() }));

vi.mock('../api/wave2.js', () => ({
  listSettings: api.listSettings,
  putSetting: api.putSetting,
  uploadCompanyLogo: vi.fn(),
  getMailSettings: vi.fn(() => Promise.resolve(null)),
  saveMailSettings: vi.fn(() => Promise.resolve({})),
  testMailSettings: vi.fn(),
}));
vi.mock('../api/inventory.js', () => ({ testInventoryWhatsapp: vi.fn() }));
vi.mock('../components/StockLocationsManager.jsx', () => ({ default: () => null }));

import Config from './Config.jsx';

async function abrirFel(pushToast = vi.fn()) {
  render(<Config pushToast={pushToast} />);
  fireEvent.click(await screen.findByRole('button', { name: /FEL \/ SAT/ }));
  return pushToast;
}

describe('Configuración · FEL / SAT', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    api.listSettings.mockResolvedValue([{ settingKey: 'fel.series', settingValue: 'A' }]);
    api.putSetting.mockResolvedValue({});
  });

  afterEach(() => vi.clearAllMocks());

  it('no pide el certificador ni sus credenciales', async () => {
    await abrirFel();
    expect(await screen.findByDisplayValue('A')).toBeInTheDocument();
    expect(screen.getByText('Resolución SAT')).toBeInTheDocument();
    expect(screen.getByText('Plazo para anular (horas)')).toBeInTheDocument();
    ['Certificador', 'Ambiente', 'Usuario FEL', 'Contraseña'].forEach((x) => expect(screen.queryByText(x)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Probar conexión' })).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeNull();
  });

  it('la serie sigue guardándose con el resto', async () => {
    const pushToast = await abrirFel();
    fireEvent.change(await screen.findByDisplayValue('A'), { target: { value: 'B' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Configuración guardada correctamente', 'success'));
    expect(api.putSetting).toHaveBeenCalledWith('fel.series', expect.objectContaining({ settingValue: 'B' }));
  });
});
