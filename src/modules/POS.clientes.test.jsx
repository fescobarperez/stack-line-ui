import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// POS → Cliente de la venta: primero los registrados; si no está, un
// formulario corto, y el cliente se registra al emitir la venta.
vi.mock('../api/partners.js', () => ({ listClients: vi.fn(), createClient: vi.fn(), listSuppliers: vi.fn() }));
vi.mock('../api/fel.js', () => ({ consultarReceptor: vi.fn() }));

import { listClients, createClient } from '../api/partners.js';
import { consultarReceptor } from '../api/fel.js';
import { ClientDialog, registrarClienteNuevo } from './POS.jsx';

const CF = { id: null, name: 'Consumidor final', nit: 'CF', type: 'Consumidor final' };
const t = (_k, texto) => texto;

function montar(current = CF) {
  const onSelect = vi.fn();
  render(<ClientDialog current={current} onClose={vi.fn()} onSelect={onSelect} />);
  return onSelect;
}
const buscar = (texto) => fireEvent.change(screen.getByLabelText('Buscar cliente por nombre o NIT'), { target: { value: texto } });

describe('POS · cliente de la venta', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    listClients.mockResolvedValue({ content: [] });
    consultarReceptor.mockResolvedValue({ estado: 'NO_CONFIGURADO' });
  });

  it('primero busca en los clientes registrados y no abre el formulario', async () => {
    listClients.mockResolvedValue({ content: [{ id: 7, name: 'Ana López', nit: '9116931-3' }] });
    const onSelect = montar();
    buscar('91169313');
    fireEvent.click(await screen.findByText('Ana López'));
    expect(onSelect).toHaveBeenCalledWith({ id: 7, name: 'Ana López', nit: '9116931-3', type: 'Consumidor final', priceList: null });
    expect(listClients).toHaveBeenCalledWith({ search: '91169313', size: 8 });
    expect(screen.queryByText('Cliente nuevo')).toBeNull();
  });

  it('si el NIT no está, abre el formulario con el NIT y el nombre de la SAT', async () => {
    consultarReceptor.mockResolvedValue({ estado: 'ENCONTRADO', nit: '91169313', nombre: 'JUAN PÉREZ' });
    const onSelect = montar();
    buscar('91169313');
    expect(await screen.findByText('Cliente nuevo')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('NIT o CUI')).toHaveValue('91169313'));
    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue('JUAN PÉREZ'));
    expect(consultarReceptor).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Dirección'), { target: { value: 'Zona 10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith({
      id: null, nuevo: true, name: 'JUAN PÉREZ', nit: '91169313', address: 'Zona 10', type: 'Consumidor final',
    }));
    expect(createClient).not.toHaveBeenCalled();   // se registra al cobrar, no aquí
  });

  it('si se buscó un nombre, lo pasa al formulario y sin NIT va como CF', async () => {
    const onSelect = montar();
    buscar('Pedro Gómez');
    expect(await screen.findByText('Cliente nuevo')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Pedro Gómez');
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ nuevo: true, name: 'Pedro Gómez', nit: 'CF' })));
  });

  it('pide el nombre y rechaza un NIT mal escrito', async () => {
    const onSelect = montar();
    buscar('Pedro Gómez');
    await screen.findByText('Cliente nuevo');
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    expect(await screen.findByText('Escribe el nombre del cliente.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Pedro' } });
    fireEvent.change(screen.getByLabelText('NIT o CUI'), { target: { value: '1234567-8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('NIT o CUI inválido');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('acepta un CUI como identificación', async () => {
    const onSelect = montar();
    buscar('Pedro Gómez');
    await screen.findByText('Cliente nuevo');
    fireEvent.change(screen.getByLabelText('NIT o CUI'), { target: { value: '1234 56789 0101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ nit: '1234567890101' })));
  });

  it('si el NIT ya es de un cliente, ofrece usar ese en vez de duplicarlo', async () => {
    const onSelect = montar();
    buscar('Pedro Gómez');
    await screen.findByText('Cliente nuevo');
    listClients.mockResolvedValue({ content: [{ id: 9, name: 'Pedro G.', nit: '9116931-3' }] });
    fireEvent.change(screen.getByLabelText('NIT o CUI'), { target: { value: '91169313' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar en la venta' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Usar ese cliente' }));
    expect(onSelect).toHaveBeenCalledWith({ id: 9, name: 'Pedro G.', nit: '9116931-3', type: 'Consumidor final', priceList: null });
  });

  it('al reabrir con un cliente nuevo pendiente, vuelve con sus datos', async () => {
    montar({ id: null, nuevo: true, name: 'Pedro', nit: '91169313', address: 'Zona 1', type: 'Minorista' });
    expect(screen.getByLabelText('Nombre')).toHaveValue('Pedro');
    expect(screen.getByLabelText('Dirección')).toHaveValue('Zona 1');
  });
});

describe('POS · registrar el cliente al emitir', () => {
  it('lo crea con su tipo y sin NIT si es CF', async () => {
    createClient.mockResolvedValue({ id: 31 });
    const id = await registrarClienteNuevo({ name: ' Pedro ', nit: 'CF', address: '', type: 'Mayorista' }, t);
    expect(id).toBe(31);
    expect(createClient).toHaveBeenCalledWith({
      name: 'Pedro', nit: null, address: null, clientType: 'mayorista',
      creditLimit: 0, paymentTerms: 0, status: 'active',
    });
  });
});
