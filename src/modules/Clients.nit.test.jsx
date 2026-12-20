import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/fel.js', () => ({ consultarReceptor: vi.fn() }));
vi.mock('../api/partners.js', () => ({ createClient: vi.fn(), updateClient: vi.fn() }));
vi.mock('../api/receivables.js', () => ({ createPayment: vi.fn() }));
vi.mock('../hooks/useMasters.js', () => ({ useClients: () => ({ items: [], reload: vi.fn() }) }));
vi.mock('../hooks/useOperations.js', () => ({ usePayments: () => ({ items: [], reload: vi.fn() }) }));
vi.mock('../api/salud.js', () => ({ lookupPatients: vi.fn() }));

import { consultarReceptor } from '../api/fel.js';
import { ClientForm } from './Clients.jsx';

// El primer campo del formulario es el nombre.
const nombre = () => document.querySelector('.form-grid input.field-input');
const campoNit = () => screen.getByPlaceholderText('CF');
const montar = (initial) => render(<ClientForm initial={initial} onSave={vi.fn()} onCancel={vi.fn()} />);

describe('Cliente · consulta del NIT a la SAT', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
  });

  it('con el nombre vacío, lo llena con el de la SAT al salir del NIT', async () => {
    consultarReceptor.mockResolvedValue({ estado: 'ENCONTRADO', nit: '576937K', nombre: 'Juan Pérez López' });
    montar();
    fireEvent.change(campoNit(), { target: { value: '576937-K' } });
    fireEvent.blur(campoNit());

    await waitFor(() => expect(nombre()).toHaveValue('Juan Pérez López'));
    expect(consultarReceptor).toHaveBeenCalledWith('576937K');
    expect(screen.getByText('Nombre según la SAT')).toBeInTheDocument();
  });

  it('no pisa un nombre escrito a mano: ofrece usar el de la SAT', async () => {
    consultarReceptor.mockResolvedValue({ estado: 'ENCONTRADO', nit: '576937K', nombre: 'Juan Pérez López' });
    montar({ name: 'Juanito', nit: '' });
    fireEvent.change(campoNit(), { target: { value: '576937-K' } });
    fireEvent.blur(campoNit());

    const usar = await screen.findByRole('button', { name: 'Usar este nombre' });
    expect(nombre()).toHaveValue('Juanito');
    fireEvent.click(usar);
    expect(nombre()).toHaveValue('Juan Pérez López');
  });

  it('un NIT mal tecleado se avisa sin consultar', async () => {
    montar();
    fireEvent.change(campoNit(), { target: { value: '576937-0' } });
    fireEvent.blur(campoNit());

    expect(await screen.findByText('NIT o CUI inválido: revisa el dígito verificador.')).toBeInTheDocument();
    expect(consultarReceptor).not.toHaveBeenCalled();
  });

  it('salir dos veces del mismo NIT consulta una sola vez', async () => {
    consultarReceptor.mockResolvedValue({ estado: 'NO_ENCONTRADO', nit: '576937K' });
    montar();
    fireEvent.change(campoNit(), { target: { value: '576937-K' } });
    fireEvent.blur(campoNit());
    await screen.findByText('La SAT no tiene registrado ese NIT.');
    fireEvent.blur(campoNit());
    expect(consultarReceptor).toHaveBeenCalledTimes(1);
  });

  it('sin certificador no dice nada y CF no se consulta', async () => {
    consultarReceptor.mockResolvedValue({ estado: 'NO_CONFIGURADO', nit: '576937K', mensaje: 'sin certificador' });
    montar();
    fireEvent.blur(campoNit());                       // CF por defecto
    expect(consultarReceptor).not.toHaveBeenCalled();

    fireEvent.change(campoNit(), { target: { value: '576937-K' } });
    fireEvent.blur(campoNit());
    await waitFor(() => expect(consultarReceptor).toHaveBeenCalled());
    await waitFor(() => expect(document.querySelector('.nit-hint')).toBeNull());
    expect(screen.queryByText('sin certificador')).toBeNull();
  });
});
