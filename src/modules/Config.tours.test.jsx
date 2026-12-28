import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';

// Configuración → Empresa: si los recorridos guiados salen solos la primera vez.
const api = vi.hoisted(() => ({
  listSettings: vi.fn(),
  putSetting: vi.fn(),
}));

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

const CLAVE = 'tours.enabled';
const NOMBRE = /Mostrar el recorrido la primera vez/;

describe('Configuración · Recorridos guiados', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    sessionStorage.setItem('maya_session', JSON.stringify({ enabledModules: ['base'] }));
    api.listSettings.mockResolvedValue([]);
    api.putSetting.mockResolvedValue({});
  });
  afterEach(() => { sessionStorage.clear(); vi.clearAllMocks(); });

  it('sin ajuste guardado está encendido; apagarlo se guarda', async () => {
    const user = userEvent.setup();
    render(<Config pushToast={vi.fn()} />);
    const interruptor = await screen.findByRole('switch', { name: NOMBRE });
    expect(interruptor).toBeChecked();
    await user.click(interruptor);
    expect(interruptor).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.putSetting).toHaveBeenCalledWith(CLAVE, { settingValue: 'false', category: 'tours' }));
  });

  it('lo guardado se respeta', async () => {
    api.listSettings.mockResolvedValue([{ settingKey: CLAVE, settingValue: 'false' }]);
    render(<Config pushToast={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('switch', { name: NOMBRE })).not.toBeChecked());
  });
});
