import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import HistorialParcial from '../components/HistorialParcial.jsx';
import { useHistorial } from './useHistorial.js';

const servidor = (n) => vi.fn(async ({ page, size }) => ({
  content: Array.from({ length: Math.max(0, Math.min(size, n - page * size)) }, (_, i) => ({ id: n - page * size - i })),
  totalSize: n,
}));

function Pantalla({ pedir }) {
  const { items, total, loading, cargarMas } = useHistorial(pedir, { tramo: 200 });
  return (
    <>
      <output>{items.length}</output>
      <HistorialParcial mostrados={items.length} total={total} loading={loading} onMas={cargarMas} />
    </>
  );
}

describe('useHistorial + HistorialParcial', () => {
  it('con más historia que el tramo, avisa y trae la anterior hasta completarla', async () => {
    const user = userEvent.setup();
    render(<Pantalla pedir={servidor(350)} />);
    expect(await screen.findByText(/Se muestran los 200 más recientes de 350/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await waitFor(() => expect(screen.getByText('350')).toBeInTheDocument());
    expect(screen.queryByText(/Se muestran/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('si ya está todo, no pinta ningún aviso', async () => {
    render(<Pantalla pedir={servidor(104)} />);
    expect(await screen.findByText('104')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
