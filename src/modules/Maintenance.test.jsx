import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../hooks/useMasters.js', () => ({
  useBranches: () => ({ items: [], reload: vi.fn() }),
  useSuppliers: () => ({ items: [], reload: vi.fn() }),
}));
vi.mock('../api/catalog.js', () => ({
  listCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
}));
vi.mock('../api/wave2.js', async (original) => ({
  ...(await original()),
  listChargeCategories: vi.fn().mockResolvedValue([]),
  listSettings: vi.fn().mockResolvedValue([]),
  createChargeCategory: vi.fn(),
  updateChargeCategory: vi.fn(),
}));
vi.mock('../api/org.js', () => ({
  listEstablishments: vi.fn().mockResolvedValue([]), getCompany: vi.fn().mockResolvedValue(null),
  createBranch: vi.fn(), updateBranch: vi.fn(),
}));
vi.mock('../api/pos.js', async (original) => ({
  ...(await original()),
  listCashPoints: vi.fn().mockResolvedValue([]),
  createCashPoint: vi.fn(),
  updateCashPoint: vi.fn(),
}));
vi.mock('../api/templates.js', () => ({
  listTemplates: vi.fn().mockResolvedValue([]),
  getTemplate: vi.fn(),
}));
import { listCategories, createCategory, updateCategory } from '../api/catalog.js';
import MaintenanceModule from './Maintenance.jsx';

const CATEGORIAS = [
  { id: 7, name: 'Pérgolas y exteriores', icon: '🏡', color: '#43A047', parentId: null },
  { id: 12, name: 'Pergola 1 agua', icon: 'home', color: '#1E88E5', parentId: 7 },
  { id: 15, name: 'Puertas', icon: null, color: null, parentId: null },
];

async function abrirCategorias() {
  render(<MemoryRouter><MaintenanceModule pushToast={vi.fn()} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Inventario' }));
  return screen.findByText('Pergola 1 agua');
}
const fila = (texto) => screen.getByText(texto).closest('tr');

describe('Mantenimiento de categorías', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    listCategories.mockResolvedValue(CATEGORIAS);
    updateCategory.mockResolvedValue({});
    createCategory.mockResolvedValue({});
  });

  it('renombrar una subcategoría conserva su carpeta padre, ícono y color', async () => {
    await abrirCategorias();
    fireEvent.click(within(fila('Pergola 1 agua')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByDisplayValue('Pergola 1 agua'), { target: { value: 'Pérgola de 1 agua' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(updateCategory).toHaveBeenCalledWith(12,
      { name: 'Pérgola de 1 agua', icon: 'home', color: '#1E88E5', parentId: 7 }));
  });

  it('una categoría nueva se crea en la raíz con el ícono y color elegidos', async () => {
    await abrirCategorias();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar categoría' }));
    const [nombre] = screen.getAllByRole('textbox').filter((input) => input.value === '');
    fireEvent.change(nombre, { target: { value: 'Ventanas' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar ícono' }), { target: { value: 'vidrio' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Ventana' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Celeste' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(createCategory).toHaveBeenCalledWith(
      { name: 'Ventanas', icon: '🪟', color: '#039BE5', parentId: null }));
  });

  it('el buscador no distingue acentos y avisa cuando no hay coincidencias', async () => {
    await abrirCategorias();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar categoría' }));
    const buscar = screen.getByRole('searchbox', { name: 'Buscar ícono' });
    fireEvent.change(buscar, { target: { value: 'sofa' } });
    expect(await screen.findByRole('button', { name: 'Sofá' })).toBeInTheDocument();
    fireEvent.change(buscar, { target: { value: 'zzz' } });
    expect(screen.getByText('Ningún ícono coincide. Prueba otra palabra.')).toBeInTheDocument();
  });

  it('se puede quitar el ícono y el color', async () => {
    await abrirCategorias();
    fireEvent.click(within(fila('Pérgolas y exteriores')).getByRole('button', { name: 'Editar' }));
    expect(await screen.findByRole('button', { name: 'Casa con jardín' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar ícono' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Sin color' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(updateCategory).toHaveBeenCalledWith(7,
      { name: 'Pérgolas y exteriores', icon: null, color: null, parentId: null }));
  });

  it('la tabla pinta cada ícono con su color de fondo', async () => {
    await abrirCategorias();
    await waitFor(() => expect(fila('Pérgolas y exteriores').querySelector('.cat-icon svg')).not.toBeNull());
    expect(fila('Pérgolas y exteriores').querySelector('.cat-icon')).toHaveClass('con-color');
    expect(fila('Pergola 1 agua').querySelector('.cat-icon .msi')).toHaveTextContent('home');
    // Sin ícono, la tabla muestra la caja para no dejar el hueco, sin fondo.
    expect(fila('Puertas').querySelector('.cat-icon')).not.toHaveClass('con-color');
  });
});
