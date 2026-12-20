import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';

// Configuración → Asistente: el interruptor del dictado por voz de Tino.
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
vi.mock('../api/fel.js', () => ({
  getFelSettings: vi.fn(() => Promise.resolve(null)),
  saveFelSettings: vi.fn(() => Promise.resolve({})),
  testFelSettings: vi.fn(),
}));
vi.mock('../components/StockLocationsManager.jsx', () => ({ default: () => null }));

import Config from './Config.jsx';

const CLAVE = 'assistant.voice_dictation.enabled';
const sesion = (modulos) => sessionStorage.setItem('maya_session', JSON.stringify({ enabledModules: modulos }));

describe('Configuración · Asistente', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    api.listSettings.mockResolvedValue([]);
    api.putSetting.mockResolvedValue({});
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('sin el módulo de IA no aparece la pestaña', () => {
    sesion(['base']);
    render(<Config pushToast={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Asistente/ })).not.toBeInTheDocument();
  });

  it('sin ajuste guardado el dictado está activo; lo guardado se respeta', async () => {
    sesion(['base', 'ai']);
    api.listSettings.mockResolvedValue([{ settingKey: CLAVE, settingValue: 'false' }]);
    const user = userEvent.setup();
    render(<Config pushToast={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /Asistente/ }));
    const campo = screen.getByRole('combobox', { name: 'Dictado por voz' });
    await waitFor(() => expect(campo).toHaveValue('Desactivado'));
  });

  it('guardar manda la clave con la categoría assistant', async () => {
    sesion(['base', 'ai']);
    const user = userEvent.setup();
    render(<Config pushToast={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /Asistente/ }));
    expect(screen.getByRole('combobox', { name: 'Dictado por voz' })).toHaveValue('Activo');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.putSetting).toHaveBeenCalledWith(CLAVE, { settingValue: 'true', category: 'assistant' }));
  });
});
