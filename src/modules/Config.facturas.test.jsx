import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// Diseño de factura: la empresa elige uno por área. Se guarda aparte de las
// demás claves, y solo si se tocó.
const api = vi.hoisted(() => ({ listSettings: vi.fn(), putSetting: vi.fn(), getMailSettings: vi.fn(), saveMailSettings: vi.fn() }));
const facturas = vi.hoisted(() => ({ getInvoiceDesigns: vi.fn(), saveInvoiceDesigns: vi.fn(), previewInvoiceDesign: vi.fn() }));
vi.mock('../api/wave2.js', () => ({ ...api, uploadCompanyLogo: vi.fn(), testMailSettings: vi.fn() }));
vi.mock('../api/invoiceDesigns.js', () => facturas);
vi.mock('../components/DefaultChargesEditor.jsx', () => ({ default: () => null }));
vi.mock('../components/QuoteConditionsEditor.jsx', () => ({ default: () => null }));
vi.mock('../api/org.js', () => ({ getCompany: vi.fn().mockResolvedValue({}) }));
vi.mock('../api/inventory.js', () => ({ testInventoryWhatsapp: vi.fn() }));
vi.mock('../components/StockLocationsManager.jsx', () => ({ default: () => null }));

import Config from './Config.jsx';

const VISTA = {
  areas: [{ area: 'pos', designId: null, footer: null }, { area: 'proyectos', designId: 5, footer: 'Gracias por confiar' }],
  designs: [
    { id: 1, name: 'Rollo estándar', paper: 'roll_80', standard: true, logo: false },
    { id: 5, name: 'Carta con franja', paper: 'letter', standard: false, logo: true },
  ],
};
const guardar = () => screen.getByRole('button', { name: 'Guardar cambios' });
const area = (nombre) => screen.getByRole('region', { name: nombre });
const elegir = (de, diseno) => {
  const campo = screen.getByRole('combobox', { name: `Diseño de ${de}` });
  fireEvent.focus(campo);
  fireEvent.click(campo);
  fireEvent.mouseDown(screen.getByRole('option', { name: diseno }));
  const op = screen.queryByRole('option', { name: diseno });
  if (op) fireEvent.click(op);
};

describe('Configuración · Diseño de factura', () => {
  let toast;
  const abrir = async () => {
    render(<Config pushToast={toast} />);
    await waitFor(() => expect(guardar()).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Diseño de factura' }));
  };
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    toast = vi.fn();
    api.listSettings.mockResolvedValue([]);
    api.putSetting.mockResolvedValue({});
    api.getMailSettings.mockResolvedValue({});
    facturas.getInvoiceDesigns.mockResolvedValue(VISTA);
    facturas.saveInvoiceDesigns.mockImplementation(async (areas) => ({ ...VISTA, areas }));
    facturas.previewInvoiceDesign.mockImplementation(async ({ designId }) => (designId
      ? { html: '<html><head></head><body>carta</body></html>', paper: 'letter', logo: 'ok' }
      : { html: '<html><head></head><body>rollo</body></html>', paper: 'roll_80', logo: null }));
  });
  afterEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });

  it('muestra lo que tiene cada área y cómo sale la que se está viendo', async () => {
    render(<Config pushToast={toast} />);
    await waitFor(() => expect(guardar()).toBeEnabled());
    expect(facturas.getInvoiceDesigns).not.toHaveBeenCalled();   // hasta abrir su sección
    fireEvent.click(screen.getByRole('button', { name: 'Diseño de factura' }));
    expect(await screen.findByRole('combobox', { name: 'Diseño de Punto de venta' })).toHaveValue('Rollo estándar · rollo de 80 mm');
    expect(screen.getByRole('combobox', { name: 'Diseño de Proyectos' })).toHaveValue('Carta con franja · carta');
    expect(screen.queryByRole('region', { name: 'Salud' })).toBeNull();
    expect(screen.getByText(/Las ya emitidas conservan/)).toBeInTheDocument();
    expect(await screen.findByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('rollo'));

    fireEvent.click(screen.getByRole('button', { name: 'Ver cómo sale en Proyectos' }));
    await waitFor(() => expect(screen.getByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('carta')));
    expect(facturas.previewInvoiceDesign).toHaveBeenLastCalledWith({ designId: 5, footer: 'Gracias por confiar' });
    expect(screen.getByText('Así sale en Proyectos')).toBeInTheDocument();
  });

  it('se elige uno por área y se guarda con lo demás; el estándar va como nulo', async () => {
    await abrir();
    await screen.findByRole('combobox', { name: 'Diseño de Punto de venta' });
    elegir('Punto de venta', 'Carta con franja · carta');
    elegir('Proyectos', 'Rollo estándar · rollo de 80 mm');
    fireEvent.change(within(area('Punto de venta')).getByLabelText('Texto al pie'), { target: { value: 'Cambios en 8 días' } });
    fireEvent.click(guardar());
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Configuración guardada correctamente', 'success'));
    expect(facturas.saveInvoiceDesigns).toHaveBeenCalledWith([
      { area: 'pos', designId: 5, footer: 'Cambios en 8 días' }, { area: 'proyectos', designId: null, footer: 'Gracias por confiar' },
    ]);
    // Lo segundo que se guarda ya no trae cambios suyos.
    fireEvent.click(guardar());
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(facturas.saveInvoiceDesigns).toHaveBeenCalledTimes(1);
  });

  it('si ya no lo tiene habilitado, lo dice y conserva lo elegido', async () => {
    facturas.saveInvoiceDesigns.mockRejectedValue(new Error('Tu empresa ya no tiene habilitado ese diseño de factura. Elige otro.'));
    await abrir();
    await screen.findByRole('combobox', { name: 'Diseño de Punto de venta' });
    elegir('Punto de venta', 'Carta con franja · carta');
    fireEvent.click(guardar());
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('ya no tiene habilitado'), 'danger'));
    expect(screen.getByRole('combobox', { name: 'Diseño de Punto de venta' })).toHaveValue('Carta con franja · carta');
  });

  it('avisa cuando el logo no va a salir', async () => {
    await abrir();
    for (const [logo, texto] of [['missing', /aún no has subido uno/], ['unreadable', /Súbelo en PNG o JPG/], ['unavailable', /No se pudo leer tu logo/]]) {
      facturas.previewInvoiceDesign.mockResolvedValue({ html: '<html></html>', paper: 'letter', logo });
      fireEvent.change(within(await screen.findByRole('region', { name: 'Punto de venta' })).getByLabelText('Texto al pie'), { target: { value: logo } });
      expect(await screen.findByText(texto)).toBeInTheDocument();
    }
  });

  it('una muestra que llega tarde no tapa la de lo último que se eligió', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const llegadas = [];
      facturas.previewInvoiceDesign.mockImplementation(({ footer }) => new Promise((r) => {
        llegadas.push(() => r({ html: `<html><head></head><body>${footer}</body></html>`, paper: 'letter', logo: 'ok' }));
      }));
      await abrir();
      const pie = within(await screen.findByRole('region', { name: 'Punto de venta' })).getByLabelText('Texto al pie');
      for (const v of ['uno', 'dos']) {
        fireEvent.change(pie, { target: { value: v } });
        await act(() => vi.advanceTimersByTimeAsync(500));
      }
      await act(async () => { llegadas.at(-1)(); });
      await act(async () => { llegadas.slice(0, -1).forEach((l) => l()); });
      expect(screen.getByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('dos'));
    } finally { vi.useRealTimers(); }
  });

  it('si no se pueden leer se puede reintentar, y sin nada que facture no se ofrece', async () => {
    facturas.getInvoiceDesigns.mockRejectedValueOnce(new Error('sin conexión'));
    await abrir();
    expect(await screen.findByText(/sin conexión/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('combobox', { name: 'Diseño de Punto de venta' })).toBeInTheDocument();
  });

  it('sin caja, clínica ni proyectos en el plan, la sección no sale', async () => {
    sessionStorage.setItem('maya_session', JSON.stringify({ enabledModules: ['base', 'purchases'] }));
    render(<Config pushToast={toast} />);
    await waitFor(() => expect(guardar()).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Diseño de factura' })).toBeNull();
  });
});
