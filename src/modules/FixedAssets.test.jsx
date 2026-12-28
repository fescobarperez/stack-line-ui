import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';

const { erp, actual, anterior, nombre } = vi.hoisted(() => {
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const en = (d) => { const f = new Date(); const x = new Date(f.getFullYear(), f.getMonth() + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  return { erp: { activos: [] }, actual: en(0), anterior: en(-1), nombre: (m) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` };
});
vi.mock('../hooks/useOperations.js', () => ({ useAssets: () => ({ items: erp.activos, reload: vi.fn(async () => {}) }) }));
vi.mock('../hooks/useAccounting.js', () => ({ useAccounts: () => ({ items: [] }) }));
vi.mock('../hooks/useMasters.js', () => ({ useBranches: () => ({ items: [{ id: 3, name: 'Central', status: 'active' }] }) }));
vi.mock('../api/wave2.js', () => ({ listSettings: vi.fn(async () => []), getSetting: vi.fn(async () => null), putSetting: vi.fn() }));
vi.mock('../api/wave3.js', () => ({
  createAsset: vi.fn(async () => ({})), updateAsset: vi.fn(async () => ({})), disposeAsset: vi.fn(),
  assetDepreciation: vi.fn(), registerAssetDepreciation: vi.fn(),
}));
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { assetDepreciation, createAsset, registerAssetDepreciation, updateAsset } from '../api/wave3.js';
import FixedAssets from './FixedAssets.jsx';

const CAMION = { id: 8, assetCode: 'AF-000008', name: 'Camión', category: 'vehiculos', purchaseCost: 120000, acquiredDate: `${anterior}-01`, serial: 'P-123',
  branchId: 3, status: 'active', depreciationRate: 0.15, usefulLifeYears: 6, accumulatedDepreciation: 1500, notes: 'Azul' };
const VENDIDO = { ...CAMION, id: 9, assetCode: 'AF-000009', name: 'Moto', status: 'baja', purchaseCost: 9000, accumulatedDepreciation: 450 };
const mes = (extra) => ({ period: actual, pending: 1500, registered: 0, problem: null, earlierPending: [],
  assets: [{ assetId: 8, assetCode: 'AF-000008', name: 'Camión', category: 'vehiculos', amount: 1500, registered: false }],
  entry: [{ accountCode: '520104', accountName: 'Depreciaciones', description: 'Dep', debit: 1500, credit: 0 }, { accountCode: '120201', accountName: 'Acumulada', description: 'Dep', debit: 0, credit: 1500 }], ...extra });
const abrir = () => { const pushToast = vi.fn(); render(<ConfirmProvider><FixedAssets pushToast={pushToast} /></ConfirmProvider>); return pushToast; };
const depreciacion = () => { const p = abrir(); fireEvent.click(screen.getByText('Depreciación del período')); return p; };

beforeEach(() => { vi.clearAllMocks(); erp.activos = [CAMION, VENDIDO]; assetDepreciation.mockResolvedValue(mes()); });

describe('Activos fijos: la ficha', () => {
  it('los valores son los de contabilidad, también los de un activo dado de baja', () => {
    abrir();
    expect(screen.getAllByText('Q 118,500.00').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Bajas'));
    const fila = screen.getByText('Moto').closest('tr');
    expect(fila).toHaveTextContent('Q 450.00');
    expect(fila).toHaveTextContent('Q 8,550.00');
  });

  it('editar conserva el código, la serie y la tasa que tenía', async () => {
    const pushToast = abrir();
    fireEvent.click(screen.getByText('Camión'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(screen.getByRole('heading', { name: 'Editar activo fijo' })).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('Camión'), { target: { value: 'Camión grande' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cambios de «Camión grande» guardados', 'success'));
    expect(updateAsset).toHaveBeenCalledWith(8, { assetCode: 'AF-000008', name: 'Camión grande', category: 'vehiculos', purchaseCost: 120000,
      acquiredDate: `${anterior}-01`, serial: 'P-123', branchId: 3, status: 'active', depreciationRate: 0.15, usefulLifeYears: 6, notes: 'Azul' });
    // Al registrar otro, la ficha no trae los datos de este.
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo activo' }));
    expect(screen.queryByDisplayValue('Camión grande')).toBeNull();
    expect(screen.getByLabelText('Código').value).toBe('');
  });

  it('en uno nuevo la serie no se manda como código', async () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo activo' }));
    fireEvent.change(screen.getByPlaceholderText(/Camión Isuzu/), { target: { value: 'Laptop' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '6000' } });
    fireEvent.change(screen.getByPlaceholderText(/ABC-1234/), { target: { value: 'SN-1' } });
    const fecha = screen.getByLabelText('Fecha de adquisición');
    fireEvent.click(fecha);
    fireEvent.click(document.querySelector('.dp-day.today, .dp-day.is-today') ?? screen.getAllByRole('button', { name: /^(Hoy|1)$/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar activo' }));
    await waitFor(() => expect(createAsset).toHaveBeenCalled());
    expect(createAsset.mock.calls[0][0]).toMatchObject({ assetCode: null, serial: 'SN-1', name: 'Laptop', depreciationRate: 0.3333, usefulLifeYears: 3 });
  });

  it('uno dado de baja se abre pero no se edita, y el que está en mantenimiento sigue contando', async () => {
    erp.activos = [{ ...CAMION, status: 'mantenimiento' }, VENDIDO];
    abrir();
    expect(screen.getByText('Activos (1)')).toBeTruthy();
    expect(screen.getByText('Camión')).toBeTruthy();
    const filtro = screen.getByLabelText('Estado');
    fireEvent.focus(filtro);
    fireEvent.mouseDown(await screen.findByText('Dados de baja'));
    fireEvent.click(screen.queryByText('Dados de baja') ?? filtro);
    fireEvent.click(await screen.findByText('Moto'));
    expect(screen.getByText('Datos del activo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull();
  });
});

describe('Activos fijos: la depreciación del mes', () => {
  it('se registra solo después de confirmar, y enseña las cuentas de la plantilla', async () => {
    registerAssetDepreciation.mockResolvedValue(mes({ pending: 0, registered: 1500, entry: [], assets: [{ ...mes().assets[0], registered: true }] }));
    const pushToast = depreciacion();
    expect(await screen.findByText('520104 · Depreciaciones')).toBeTruthy();
    expect(screen.getByText('Por registrar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar partida' }));
    const pregunta = await screen.findByRole('alertdialog');
    expect(pregunta).toHaveTextContent('Q 1,500.00');
    expect(registerAssetDepreciation).not.toHaveBeenCalled();
    fireEvent.click(within(pregunta).getByRole('button', { name: 'Registrar partida' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(`Depreciación de ${nombre(actual)} registrada: Q 1,500.00`, 'success'));
    expect(registerAssetDepreciation).toHaveBeenCalledWith(actual);
    expect(await screen.findByText('Registrada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar partida' }).disabled).toBe(true);
    expect(screen.getByText(new RegExp(`referencia DEP-${actual}`))).toBeTruthy();
  });

  it('avisa de los meses que faltan y lleva a ellos', async () => {
    assetDepreciation.mockResolvedValueOnce(mes({ earlierPending: [anterior] }));
    depreciacion();
    fireEvent.click(await screen.findByRole('button', { name: nombre(anterior) }));
    await waitFor(() => expect(assetDepreciation).toHaveBeenLastCalledWith(anterior));
    expect(await screen.findByRole('heading', { name: `Depreciación de ${nombre(anterior)}` })).toBeTruthy();
  });

  it('si falta la plantilla lo dice y no deja registrar', async () => {
    assetDepreciation.mockResolvedValue(mes({ entry: [], problem: 'Asocia una plantilla a «Depreciación del mes».' }));
    depreciacion();
    expect(await screen.findByText('Asocia una plantilla a «Depreciación del mes».')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar partida' }).disabled).toBe(true);
  });

  it('un fallo al leer no parece un mes vacío', async () => {
    assetDepreciation.mockRejectedValueOnce(new Error('x'));
    depreciacion();
    expect(await screen.findByText('No se pudo leer la depreciación de este mes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('520104 · Depreciaciones')).toBeTruthy();
  });
});
