// Fidelización: las listas se ven al entrar, los ajustes no cuentan como canje
// y las reglas (niveles y bonos) se guardan en el ERP.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('../lib/xlsx.js', async (original) => ({ ...(await original()), descargaXlsx: vi.fn(() => 2) }));

import { api } from '../api/client.js';
import { descargaXlsx } from '../lib/xlsx.js';
import Loyalty from './Loyalty.jsx';

const PROGRAMA = {
  pointsPerQ10: 1, pointValue: 0.1, expiryMonths: 12, earnOnCredit: false,
  tiers: [{ code: 'basico', name: 'Básico', minPoints: 0, multiplier: 1 }, { code: 'plata', name: 'Plata', minPoints: 500, multiplier: 1.25 }],
  bonuses: { weekend: { active: false, multiplier: 2 }, birthday: { active: false, multiplier: 3 }, firstOfMonth: { active: false, multiplier: 1.5 } },
};
const MIEMBROS = [
  { id: 1, memberCode: 'MEM-000001', clientId: 10, name: 'Ana López', nit: '123', phone: '', pointsBalance: 40, pointsEarned: 600, pointsRedeemed: 560, totalSpent: 6000, tier: 'plata', joinDate: '2026-01-02', lastPurchaseDate: '2026-12-01', expiresOn: '2027-12-01' },
  { id: 2, memberCode: 'MEM-000002', clientId: 11, name: 'Beto Ruiz', nit: null, phone: '', pointsBalance: 90, pointsEarned: 90, pointsRedeemed: 0, totalSpent: 900, tier: 'basico', joinDate: '2026-02-02', lastPurchaseDate: null, expiresOn: null },
];
const MOVS = [
  { id: 31, accountId: 1, movementType: 'reversed', points: -20, reference: 'NCR-1', amount: 200, movementDate: '2026-12-02' },
  { id: 30, accountId: 2, movementType: 'earned', points: 90, reference: 'FAC-1', amount: 900, movementDate: '2026-12-01' },
];

let movs;
const montar = async () => {
  const pushToast = vi.fn();
  render(<Loyalty pushToast={pushToast} />);
  await screen.findByText('Puntos por cada Q10: 1 · 1 punto vale Q 0.10');
  return pushToast;
};
const pestana = (n) => fireEvent.click(screen.getByRole('button', { name: n }));

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('es');
  movs = MOVS;
  api.get.mockImplementation(async (url) => {
    if (url === '/api/loyalty/program') return PROGRAMA;
    if (url.startsWith('/api/loyalty/movements')) {
      const n = Number(new URLSearchParams(url.split('?')[1]).get('page')) * 100;
      return { content: movs.slice(n, n + 100), totalSize: movs.length };
    }
    if (url.endsWith('/movements')) return [MOVS[0]];
    if (url.startsWith('/api/clients')) return { content: [{ id: 10, name: 'Ana López', nit: '123' }, { id: 12, name: 'Carla Paz', nit: '456' }] };
    return MIEMBROS;
  });
  api.post.mockResolvedValue({ id: 3, name: 'Carla Paz', memberCode: 'MEM-000003' });
  api.put.mockImplementation(async (_u, d) => d);
});

describe('Fidelización', () => {
  it('miembros y movimientos se ven al entrar, sin tocar ningún filtro', async () => {
    await montar();
    pestana('Miembros');
    expect(screen.getByText('Ana López')).toBeInTheDocument();
    expect(screen.getByText('Beto Ruiz')).toBeInTheDocument();
    // Ana gastó casi todos sus puntos pero ganó 600: sigue en Plata.
    expect(within(screen.getByText('Ana López').closest('tr')).getByText('Plata')).toBeInTheDocument();
    pestana('Movimientos');
    expect(screen.getByText('NCR-1')).toBeInTheDocument();
    expect(within(screen.getByText('NCR-1').closest('tr')).getByText('Devolución')).toBeInTheDocument();
  });

  it('trae los movimientos más antiguos sin repetir', async () => {
    movs = Array.from({ length: 101 }, (_, i) => ({ ...MOVS[1], id: 500 - i, reference: `FAC-${500 - i}` }));
    await montar();
    pestana('Movimientos');
    expect(screen.getByText('Los 100 más recientes de 101')).toBeInTheDocument();
    // Entre una página y la otra se vende algo: las filas se corren un lugar.
    movs = [{ ...MOVS[1], id: 501, reference: 'FAC-501' }, ...movs];
    fireEvent.click(screen.getByRole('button', { name: 'Ver más antiguos' }));
    expect(await screen.findByText('Los 101 más recientes de 102')).toBeInTheDocument();
  });

  it('inscribe a un cliente que todavía no es miembro', async () => {
    const pushToast = await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo miembro' }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/api/clients?')));
    fireEvent.focus(screen.getByRole('combobox', { name: 'Cliente' }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: /Carla Paz/ }));
    expect(screen.queryByRole('option', { name: /Ana López/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Inscribir' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/loyalty/accounts', { clientId: 12, memberCode: null }));
    expect(pushToast).toHaveBeenCalledWith('Carla Paz inscrito como MEM-000003', 'success');
  });

  it('descontar a mano es un ajuste, y no deja el saldo bajo cero', async () => {
    await montar();
    pestana('Miembros');
    fireEvent.click(within(screen.getByText('Ana López').closest('tr')).getByRole('button', { name: 'Ajustar' }));
    const puntos = screen.getByLabelText(/Puntos \(positivo/);
    const aplicar = screen.getByRole('button', { name: 'Aplicar ajuste' });
    fireEvent.change(puntos, { target: { value: '-41' } });
    expect(aplicar).toBeDisabled();
    fireEvent.change(puntos, { target: { value: '-15' } });
    fireEvent.click(aplicar);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/loyalty/accounts/1/movements', { movementType: 'ajuste', points: -15, reference: 'Ajuste manual' }));
  });

  it('guarda niveles y bonos', async () => {
    await montar();
    pestana('Configuración');
    fireEvent.click(screen.getByRole('switch', { name: 'Cumpleaños del cliente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar nivel' }));
    fireEvent.change(screen.getAllByLabelText('Nivel').at(-1), { target: { value: 'Diamante' } });
    fireEvent.change(screen.getAllByLabelText('Desde (puntos ganados)').at(-1), { target: { value: '9000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const [url, datos] = api.put.mock.calls[0];
    expect(url).toBe('/api/loyalty/program');
    expect(datos.bonuses.birthday).toEqual({ active: true, multiplier: 3 });
    expect(datos.tiers.at(-1)).toEqual({ code: null, name: 'Diamante', minPoints: 9000, multiplier: 1 });
    expect(datos.expiryMonths).toBe(12);
  });

  it('exporta lo que se está viendo', async () => {
    await montar();
    pestana('Miembros');
    fireEvent.click(screen.getByRole('button', { name: 'Plata' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await waitFor(() => expect(descargaXlsx).toHaveBeenCalled());
    const [nombre, [bloque]] = descargaXlsx.mock.calls[0];
    expect(nombre).toMatch(/^fidelizacion-miembros-/);
    expect(bloque.filas).toHaveLength(1);
    expect(bloque.filas[0]).toHaveLength(bloque.cabeceras.length);
    expect(bloque.filas[0].slice(0, 6)).toEqual(['MEM-000001', 'Ana López', '123', '', 'Plata', 40]);
  });
});
