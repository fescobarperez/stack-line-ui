import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// Configuración guarda todas las claves de una vez: lo que no se leyó o no
// puso la empresa no puede quedar guardado como suyo.
const api = vi.hoisted(() => ({ listSettings: vi.fn(), putSetting: vi.fn(), getMailSettings: vi.fn(), saveMailSettings: vi.fn(), getCompany: vi.fn() }));
vi.mock('../api/wave2.js', () => ({ ...api, uploadCompanyLogo: vi.fn(), testMailSettings: vi.fn() }));
vi.mock('../api/org.js', () => ({ getCompany: api.getCompany }));
vi.mock('../api/inventory.js', () => ({ testInventoryWhatsapp: vi.fn() }));
vi.mock('../components/StockLocationsManager.jsx', () => ({ default: () => null }));

import Config from './Config.jsx';

const guardar = () => screen.getByRole('button', { name: 'Guardar cambios' });
const seccion = (nombre) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const guardado = () => Object.fromEntries(api.putSetting.mock.calls.map(([k, v]) => [k, v.settingValue]));
const campo = (rotulo) => screen.getByText(rotulo).closest('.field, .field-group, .cfg-field, div').querySelector('input');

describe('Configuración · datos de la empresa', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    api.listSettings.mockResolvedValue([]);
    api.putSetting.mockResolvedValue({});
    api.getMailSettings.mockResolvedValue({ host: 'smtp.empresa.gt', port: 587, enabled: true, hasPassword: true });
    api.saveMailSettings.mockResolvedValue({ host: 'smtp.empresa.gt', port: 587, enabled: true, hasPassword: true });
    api.getCompany.mockResolvedValue({ name: 'Madera Viva', nit: '555-1' });
  });
  afterEach(() => vi.clearAllMocks());

  it('sin nada guardado no se inventa la empresa: sale con el nombre registrado', async () => {
    const pushToast = vi.fn();
    render(<Config pushToast={pushToast} />);
    await waitFor(() => expect(guardar()).toBeEnabled());
    await waitFor(() => expect(campo('Razón social').placeholder).toBe('Madera Viva'));
    expect(campo('Razón social').value).toBe('');
    fireEvent.click(guardar());
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Configuración guardada correctamente', 'success'));
    const s = guardado();
    for (const k of ['company.legal_name', 'company.trade_name', 'company.nit', 'company.address', 'company.phone', 'company.email', 'fel.resolution', 'fel.sat_category', 'fel.establishment']) {
      expect([k, s[k]]).toEqual([k, '']);
    }
    expect(s['tax.iva_rate']).toBe('12');
    // Lo que nada usa ya no se guarda; y el correo, que no se tocó, tampoco.
    expect(Object.keys(s).filter((k) => /ticket_prefix|valuation|threshold/.test(k))).toEqual([]);
    expect(api.saveMailSettings).not.toHaveBeenCalled();
  });

  it('la razón social y el nombre comercial se leen y se guardan', async () => {
    api.listSettings.mockResolvedValue([{ settingKey: 'company.legal_name', settingValue: 'Maderas del Norte, S.A.' }, { settingKey: 'seq.oc_prefix', settingValue: 'com' }]);
    render(<Config pushToast={vi.fn()} />);
    await waitFor(() => expect(campo('Razón social').value).toBe('Maderas del Norte, S.A.'));
    expect(campo('Nombre comercial').placeholder).toBe('Maderas del Norte, S.A.');
    fireEvent.change(campo('Nombre comercial'), { target: { value: 'Madera Viva GT' } });
    expect(screen.getByText('Así sale: COM-000001')).toBeInTheDocument();
    expect(screen.getByText('Así sale: TR-000001')).toBeInTheDocument();
    fireEvent.click(guardar());
    await waitFor(() => expect(guardado()).toMatchObject({ 'company.legal_name': 'Maderas del Norte, S.A.', 'company.trade_name': 'Madera Viva GT', 'seq.oc_prefix': 'com' }));
  });

  it('si no se pudo leer lo guardado, lo dice y no deja guardar encima', async () => {
    api.listSettings.mockRejectedValueOnce(new Error('sin red'));
    render(<Config pushToast={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer lo guardado.');
    expect(guardar()).toBeDisabled();
    fireEvent.submit(document.querySelector('form'));
    expect(api.putSetting).not.toHaveBeenCalled();
    api.listSettings.mockResolvedValue([{ settingKey: 'company.nit', settingValue: '77-7' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(guardar()).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByDisplayValue('77-7')).toBeInTheDocument();
  });

  it('el correo se guarda solo cuando se cambia', async () => {
    render(<Config pushToast={vi.fn()} />);
    await waitFor(() => expect(guardar()).toBeEnabled());
    seccion(/SMTP|Correo/);
    fireEvent.change(await screen.findByDisplayValue('smtp.empresa.gt'), { target: { value: 'smtp.nuevo.gt' } });
    fireEvent.click(guardar());
    await waitFor(() => expect(api.saveMailSettings).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.nuevo.gt', password: null, enabled: true })));
  });
});
