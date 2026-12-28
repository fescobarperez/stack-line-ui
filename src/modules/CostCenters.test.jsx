import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';

vi.mock('../api/security.js', async (original) => ({ ...(await original()), listUsers: vi.fn(async () => [
  { id: 4, name: 'Ana', roleName: 'Ventas', status: 'active' }, { id: 5, name: 'Beto', roleName: 'Ventas', status: 'inactive' },
  { id: 6, name: 'Caro', roleName: 'Ventas', status: 'inactive' }, { id: 7, name: 'Tino (asistente)', status: 'active' }]) }));
vi.mock('../api/wave2.js', async (original) => ({ ...(await original()), updateCostCenter: vi.fn(async () => ({})), listCostCenters: vi.fn(async () => [
  { id: 1, code: 'VTA', name: 'Ventas', costGroup: 'Comercial', centerType: 'profit', responsibleUserId: 5, responsibleName: 'Beto', budget: 1000, active: true, monthSpent: 1250 },
  { id: 2, code: 'ADM', name: 'Administración', costGroup: 'Apoyo', centerType: 'cost', budget: 500, active: true, monthSpent: 80.5 },
  { id: 3, code: 'LIB', name: 'Sin presupuesto', costGroup: 'Apoyo', centerType: 'cost', budget: 0, active: true, monthSpent: 10 },
]) }));
import { updateCostCenter } from '../api/wave2.js';
import CostCenters from './CostCenters.jsx';

it('cada centro dice cuánto lleva gastado este mes, y marca solo al que se pasó', async () => {
  render(<ConfirmProvider><CostCenters pushToast={vi.fn()} /></ConfirmProvider>);
  const fila = async (nombre) => (await screen.findByText(nombre)).closest('tr');
  expect((await fila('Ventas')).querySelector('.over-budget')).toHaveTextContent('1,250');
  expect(document.querySelectorAll('.over-budget')).toHaveLength(1);
  expect(screen.getByText('Gastado este mes', { selector: '.kpi *' }).closest('.kpi')).toHaveTextContent('1,340.5');
});

it('al editar o desactivar un centro conserva a su responsable, y se puede cambiar', async () => {
  render(<ConfirmProvider><CostCenters pushToast={vi.fn()} /></ConfirmProvider>);
  const fila = within((await screen.findByText('Ventas')).closest('tr'));
  const ultimo = () => updateCostCenter.mock.calls.at(-1);
  fireEvent.click(fila.getByRole('button', { name: 'Desactivar' }));
  await waitFor(() => expect(ultimo()).toEqual([1, expect.objectContaining({ responsibleUserId: 5, active: false })]));

  fireEvent.click(fila.getByTitle('Editar'));
  const campo = screen.getByRole('combobox', { name: 'Responsable (opcional)' });
  expect(campo).toHaveValue('Beto');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(updateCostCenter).toHaveBeenCalledTimes(2));
  expect(ultimo()[1]).toMatchObject({ responsibleUserId: 5, active: true });

  await waitFor(() => expect(document.querySelector('.modal')).toBeNull());
  fireEvent.click(fila.getByTitle('Editar'));
  fireEvent.focus(screen.getByRole('combobox', { name: 'Responsable (opcional)' }));
  // Los activos y quien ya lo era; no los demás inactivos ni TINO.
  await waitFor(() => expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Ana', 'Beto']));
  fireEvent.mouseDown(screen.getByRole('option', { name: 'Ana' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(updateCostCenter).toHaveBeenCalledTimes(3));
  expect(ultimo()[1]).toMatchObject({ responsibleUserId: 4 });
});
