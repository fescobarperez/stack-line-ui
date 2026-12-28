// Promociones: editar una, lo que se pide antes de guardar y en qué pestaña queda.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
import { api } from '../api/client.js';
import { fechaISO } from '../lib/fechas.js';
import Promotions from './Promotions.jsx';

const enDias = (n) => fechaISO(new Date(Date.now() + n * 86400000));
const promo = (id, name, mas) => ({
  id, name, promoType: 'pct_desc', status: 'active', value: 10, category: null, product: null, clientType: 'Todos', branches: 'Todas', days: '0,1,2,3,4,5,6',
  horaInicio: null, horaFin: null, minCompra: null, nxmN: null, nxmM: null, dateStart: enDias(-5), dateEnd: enDias(20), description: null,
  uses: 0, savings: 0, tickets: 0, usesMonth: 0, usesPrevMonth: 0, ...mas,
});
const pushToast = vi.fn();
let promos;

beforeEach(() => {
  vi.clearAllMocks();
  promos = [
    promo(1, 'Fin de semana', { days: '5,6', category: 'Hogar', horaInicio: '08:00', horaFin: '12:00' }),
    promo(2, 'Año nuevo', { status: 'scheduled', dateStart: enDias(4) }),
    promo(3, 'Navidad', { status: 'expired', dateEnd: enDias(-1), uses: 3, savings: 30 }),
    promo(4, 'Tres por dos', { promoType: 'nxm', value: null, nxmN: 3, nxmM: 2, product: 'Mesa' }),
  ];
  api.get.mockImplementation(async (ruta) => {
    if (ruta.startsWith('/api/promotions')) return promos;
    if (ruta.startsWith('/api/categories')) return [{ id: 4, name: 'Hogar', parentId: null }];
    if (ruta.startsWith('/api/products')) {
      return { content: [{ id: 10, name: 'Mesa', itemType: 'sellable' }, { id: 11, name: 'Mesa de noche', itemType: 'sellable' }, { id: 12, name: 'Mesa en bruto', itemType: 'raw_material' }] };
    }
    return [];
  });
  api.put.mockImplementation(async (_, cuerpo) => cuerpo);
  api.post.mockImplementation(async (_, cuerpo) => cuerpo);
});

const abrir = async () => { render(<Promotions pushToast={pushToast} />); await screen.findByText('Fin de semana'); };
const pestana = (nombre) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const boton = (nombre) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const modal = () => within(document.querySelector('.modal'));
const avisos = () => pushToast.mock.calls.map(([texto, tono]) => [texto, tono]);
const editar = async (nombre) => {
  fireEvent.click(await screen.findByText(nombre));
  fireEvent.click(within(document.querySelector('.drawer')).getByRole('button', { name: 'Editar' }));
};
const buscar = async (etiqueta, texto, opcion) => {
  const campo = modal().getByRole('combobox', { name: etiqueta });
  fireEvent.focus(campo);
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};

describe('Promociones', () => {
  it('las programadas y las vencidas salen en su pestaña, y la vencida no cuenta como activa', async () => {
    await abrir();
    expect(screen.getByRole('button', { name: 'Activas y pausadas (2)' })).toBeInTheDocument();
    expect(screen.queryByText('Navidad')).toBeNull();
    pestana('Programadas (1)');
    expect(screen.getByText('Año nuevo')).toBeInTheDocument();
    pestana('Historial (1)');
    expect(screen.getByText('Navidad').closest('tr')).toHaveTextContent('Expirada');
    pestana('Efectividad');
    expect(screen.getByText('Desde siempre')).toBeInTheDocument();
  });

  it('«Editar» trae lo guardado y guarda solo lo que se cambió', async () => {
    await abrir();
    await editar('Fin de semana');
    expect(modal().getByText('Editar promoción')).toBeInTheDocument();
    fireEvent.change(modal().getByDisplayValue('10'), { target: { value: '15' } });
    boton('Siguiente');
    expect(modal().getByRole('combobox', { name: 'Categoría' })).toHaveValue('Hogar');
    boton('Siguiente');
    expect(['Lun', 'Vie', 'Sáb', 'Dom'].map((d) => modal().getByRole('button', { name: d }).getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'true']);
    boton('Guardar cambios');
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const { id, uses, savings, tickets, usesMonth, usesPrevMonth, ...guardada } = promos[0];
    expect(api.put).toHaveBeenCalledWith('/api/promotions/1', { ...guardada, value: 15 });
    expect(api.post).not.toHaveBeenCalled();
    await waitFor(() => expect(avisos()).toEqual([['Promoción "Fin de semana" actualizada', 'success']]));
    // Lo editado no se queda en el formulario de una nueva.
    boton('Nueva promoción');
    expect(modal().getByPlaceholderText(/Descuento fin de semana/)).toHaveValue('');
  });

  it('cancelar una edición no guarda ni deja sus datos en la siguiente', async () => {
    await abrir();
    await editar('Tres por dos');
    expect(['3', '2'].map((v) => modal().getByDisplayValue(v).closest('.field').textContent)).toEqual(['Lleva (unidades)', 'Paga (unidades)']);
    boton('Cancelar');
    boton('Nueva promoción');
    expect(modal().getByRole('heading', { name: 'Nueva promoción' })).toBeInTheDocument();
    expect(modal().getByText('Porcentaje de descuento (%)')).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('a una programada se le puede pausar, y lo demás queda igual', async () => {
    await abrir();
    pestana('Programadas (1)');
    fireEvent.click(screen.getByText('Año nuevo'));
    boton('Pausar');
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/promotions/2', expect.objectContaining({ name: 'Año nuevo', status: 'paused', value: 10, dateStart: enDias(4), nxmN: null })));
    expect(avisos()).toEqual([['Promoción pausada', 'success']]);
  });

  it('en cada paso dice qué falta y no deja seguir', async () => {
    await abrir();
    boton('Nueva promoción');
    boton('Siguiente');
    expect(avisos().at(-1)).toEqual(['Ingresa el nombre de la promoción', 'danger']);
    fireEvent.change(modal().getByPlaceholderText(/Descuento fin de semana/), { target: { value: 'Tres por dos' } });
    fireEvent.click(modal().getByRole('button', { name: /NxM/ }));
    fireEvent.change(modal().getByDisplayValue('2'), { target: { value: '1' } });
    boton('Siguiente');
    expect(avisos().at(-1)[0]).toMatch(/^Se tiene que llevar más/);
    fireEvent.change(modal().getAllByDisplayValue('1')[0], { target: { value: '3' } });
    boton('Siguiente');
    boton('Siguiente');
    expect(avisos().at(-1)[0]).toMatch(/^Elige la categoría o el producto/);
    await buscar('Producto específico (opcional)', 'mesa', 'Mesa de noche');
    boton('Siguiente');
    for (const d of ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']) fireEvent.click(modal().getByRole('button', { name: d }));
    boton('Crear promoción');
    expect(avisos().at(-1)[0]).toBe('Elige al menos un día de la semana');
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(modal().getByRole('button', { name: 'Dom' }));
    boton('Crear promoción');
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/promotions', expect.objectContaining({ promoType: 'nxm', product: 'Mesa de noche', category: null, nxmN: 3, nxmM: 1, value: null, days: '6' })));
  });

  it('elegir un producto quita la categoría, y al revés; la materia prima no se ofrece', async () => {
    await abrir();
    await editar('Fin de semana');
    boton('Siguiente');
    const campo = modal().getByRole('combobox', { name: 'Producto específico (opcional)' });
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: 'mesa' } });
    await screen.findByRole('option', { name: 'Mesa de noche' });
    expect(screen.queryByRole('option', { name: 'Mesa en bruto' })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Mesa' }));
    expect(modal().getByRole('combobox', { name: 'Categoría' })).toHaveValue('');
    await buscar('Categoría', 'hog', 'Hogar');
    expect(modal().getByRole('combobox', { name: 'Producto específico (opcional)' })).toHaveValue('');
  });

  it('el combo junta varios productos y se quitan de uno en uno', async () => {
    await abrir();
    boton('Nueva promoción');
    fireEvent.change(modal().getByPlaceholderText(/Descuento fin de semana/), { target: { value: 'Sala' } });
    fireEvent.click(modal().getByRole('button', { name: /Combo/ }));
    fireEvent.change(modal().getByPlaceholderText('Ej. 15'), { target: { value: '15' } });
    boton('Siguiente');
    expect(modal().queryByRole('combobox', { name: 'Categoría' })).toBeNull();
    await buscar('Productos del combo', 'mesa', 'Mesa');
    boton('Siguiente');
    expect(avisos().at(-1)[0]).toBe('Elige al menos dos productos para el combo');
    await buscar('Productos del combo', 'mesa', 'Mesa de noche');
    boton('Quitar Mesa');
    await buscar('Productos del combo', 'mesa', 'Mesa');
    boton('Siguiente');
    boton('Crear promoción');
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/promotions', expect.objectContaining({ promoType: 'combo', product: 'Mesa de noche, Mesa', value: 15 })));
  });

  it('la que aún no empieza se queda a la vista en «Programadas»', async () => {
    await abrir();
    api.post.mockImplementation(async (_, cuerpo) => {
      promos = [...promos, promo(9, cuerpo.name, { status: 'scheduled', dateStart: enDias(2) })];
      return promos.at(-1);
    });
    boton('Nueva promoción');
    fireEvent.change(modal().getByPlaceholderText(/Descuento fin de semana/), { target: { value: 'Reyes' } });
    fireEvent.change(modal().getByPlaceholderText('Ej. 10'), { target: { value: '5' } });
    boton('Siguiente');
    boton('Siguiente');
    boton('Crear promoción');
    await screen.findByRole('button', { name: 'Programadas (2)' });
    expect(screen.getByText('Reyes').closest('tr')).toHaveTextContent('Programada');
  });
});
