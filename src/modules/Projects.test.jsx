// El cobro de un proyecto usa las mismas cuentas que Cuentas por Cobrar, y su
// tabla de gastos suma lo mismo que su ejecutado.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana', perms: ['*'] }), sessionCompany: () => null }));

import { api } from '../api/client.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { PaymentModal, ProjectDrawer } from './Projects.jsx';

const PROYECTO = { id: 3, clientId: 7, pendingToCollect: 500 };
const CUENTAS = { banks: [{ id: 4, name: 'GyT · 9 (GTQ)' }], cash: [{ id: 8, code: '110101', name: 'Caja' }, { id: 9, code: '110105', name: 'Caja chica' }] };

const montar = () => {
  const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
  render(<PaymentModal project={PROYECTO} {...p} />);
  return p;
};
const elegir = async (campo, opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: campo }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
const registrar = () => {
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } });
  fireEvent.submit(screen.getByRole('spinbutton').closest('form'));
};

describe('Cobro de un proyecto', () => {
  let cuentas;
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    cuentas = CUENTAS;
    api.get.mockImplementation(async (url) => (url.startsWith('/api/payments/accounts') ? cuentas : []));
    api.post.mockImplementation(async (_u, d) => ({ id: 99, ...d }));
  });

  it('a una cuenta en dólares pide cuántos entraron', async () => {
    cuentas = { ...CUENTAS, banks: [{ id: 5, name: 'Citi · 1 (USD)', currency: 'USD' }] };
    const { onDone, pushToast } = montar();
    await screen.findByDisplayValue('110101 · Caja');
    await elegir('Método de pago', 'Transferencia');
    await elegir('Cuenta bancaria', 'Citi · 1 (USD)');
    const [monto, dolares] = screen.getAllByRole('spinbutton');
    fireEvent.change(monto, { target: { value: '780' } });
    fireEvent.submit(monto.closest('form'));
    expect(pushToast).toHaveBeenCalledWith('Escribe cuánto entró a la cuenta, en USD', 'danger');
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(dolares, { target: { value: '100' } });
    fireEvent.submit(monto.closest('form'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ amount: 780, bankAccountId: 5, bankAmount: 100 });
  });

  it('ofrece solo las cajas que da el ERP y propone la primera', async () => {
    const { onDone } = montar();
    expect(await screen.findByDisplayValue('110101 · Caja')).toBeTruthy();
    await elegir('Cuenta de caja', /Caja chica/);
    registrar();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.post.mock.calls[0]).toEqual(['/api/payments', expect.objectContaining({
      projectId: 3, clientId: 7, amount: 100, method: 'efectivo', cashAccountId: 9, bankAccountId: null,
    })]);
  });

  it('al volver a efectivo no manda el banco que quedó elegido', async () => {
    const { onDone } = montar();
    await screen.findByDisplayValue('110101 · Caja');
    await elegir('Método de pago', 'Transferencia');
    await elegir('Cuenta bancaria', /GyT/);
    await elegir('Método de pago', 'Efectivo');
    registrar();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ method: 'efectivo', cashAccountId: 8, bankAccountId: null });
  });

  it('sin cajas habilitadas lo dice', async () => {
    cuentas = { banks: [], cash: [] };
    montar();
    expect(await screen.findByText(/No hay cuentas de caja habilitadas/)).toBeTruthy();
  });
});

describe('El centro de costo de un proyecto', () => {
  const CENTROS = [{ id: 2, code: 'VTA', name: 'Ventas', active: true }, { id: 3, code: 'OLD', name: 'Bodega vieja', active: false }];
  const abrir = async (cambios = {}, centros = CENTROS) => {
    api.get.mockImplementation(async (url) => (url.startsWith('/api/cost-centers') ? centros : []));
    const p = { pushToast: vi.fn(), onChanged: vi.fn(), onClose: vi.fn() };
    render(<MemoryRouter><ConfirmProvider>
      <ProjectDrawer clients={[]} {...p} project={{ id: 3, code: 'PRY-3', name: 'Cocina', status: 'open', contracted: 0, executed: 0, costs: [], quotes: [], ...cambios }} />
    </ConfirmProvider></MemoryRouter>);
    await waitFor(() => expect(api.get.mock.calls.some(([u]) => u.startsWith('/api/cost-centers'))).toBe(true));
    return p;
  };
  beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('es'); api.put.mockResolvedValue({}); });

  it('se elige entre los activos y se guarda', async () => {
    const { onChanged } = await abrir();
    const campo = await screen.findByRole('combobox', { name: 'Centro de costo' });
    fireEvent.focus(campo);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['VTA · Ventas']);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'VTA · Ventas' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/projects/3/cost-center', { costCenterId: 2 }));
    expect(onChanged).toHaveBeenCalled();
  });

  it('cerrado se ve, aunque su centro ya no se use, pero no se cambia', async () => {
    await abrir({ status: 'closed', costCenterId: 3 });
    const campo = await screen.findByRole('combobox', { name: 'Centro de costo' });
    expect(campo).toHaveValue('OLD · Bodega vieja');
    expect(campo).toBeDisabled();
  });

  it('sin centros creados no se pregunta', async () => {
    await abrir({}, []);
    expect(screen.queryByRole('combobox', { name: 'Centro de costo' })).toBeNull();
  });
});

describe('Gastos de un proyecto', () => {
  const GASTOS = [
    { id: 11, source: 'material', refId: 159, description: 'Tabla de pino × 6', amount: 333, costDate: '2026-12-23',
      quantity: 6, returned: 0, unit: 'Unidad', branchName: 'Bodega Central' },
    { id: 12, source: 'purchase', refId: 31, description: 'Maderas del Sur · FAC-9', amount: 400, costDate: '2026-12-21' },
    { id: 13, source: 'labor', description: 'Instalación', amount: 750, costDate: '2026-12-20' },
  ];
  const COTIZACIONES = [
    { quoteId: 7, docNumber: 'COT-000007', status: 'aprobada', charges: [{ description: 'Flete', category: 'Transporte', computedAmount: 200 }] },
    { quoteId: 8, docNumber: 'COT-000008', status: 'borrador', charges: [{ description: 'Grúa', category: 'Transporte', computedAmount: 900 }] },
  ];
  const abrir = (cambios = {}) => {
    const p = { pushToast: vi.fn(), onChanged: vi.fn(), onClose: vi.fn() };
    render(
      <MemoryRouter><ConfirmProvider>
        <ProjectDrawer clients={[]} {...p}
          project={{ id: 3, code: 'PRY-3', name: 'Cocina', status: 'open', contracted: 0, executed: 1683, costs: GASTOS, quotes: COTIZACIONES, ...cambios }} />
      </ConfirmProvider></MemoryRouter>,
    );
    return p;
  };
  const tabla = () => screen.getByText('Gastos', { selector: '.tbl-title' }).closest('.datatable');
  const fila = (texto) => within(tabla()).getByText(texto).closest('tr');
  const boton = (donde, name) => within(donde).queryByRole('button', { name });

  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    api.get.mockResolvedValue([]);
    api.post.mockResolvedValue({});
    api.del.mockResolvedValue(null);
  });

  it('lista lo mismo que suma el ejecutado: sus gastos y los cargos de lo aprobado', () => {
    abrir();
    const filas = [...tabla().querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, 4).map((td) => td.textContent));
    expect(filas.map((f) => f.slice(1))).toEqual([
      ['Tabla de pino × 6', '2026-12-23', 'Q 333.00'],
      ['Maderas del Sur · FAC-9', '2026-12-21', 'Q 400.00'],
      ['Instalación', '2026-12-20', 'Q 750.00'],
      ['Flete · COT-000007', '—', 'Q 200.00'],
    ]);
    expect(['Materia prima', 'Compra', 'Mano de obra', 'Cotización'].every((o, i) => filas[i][0].endsWith(o))).toBe(true);
    expect(tabla().querySelector('tfoot').textContent).toBe('Q 1,683.00');
  });

  it('elimina lo registrado a mano y devuelve lo que salió de bodega; lo demás no se toca', () => {
    abrir();
    const conBoton = (name) => [...tabla().querySelectorAll('tbody tr')].filter((tr) => boton(tr, name)).map((tr) => tr.querySelectorAll('td')[1].textContent);
    expect(conBoton('Eliminar gasto')).toEqual(['Instalación']);
    expect(conBoton('Devolver a bodega')).toEqual(['Tabla de pino × 6']);
  });

  it('confirma antes de eliminar', async () => {
    const { pushToast, onChanged } = abrir();

    fireEvent.click(boton(fila('Instalación'), 'Eliminar gasto'));
    expect(await screen.findByText('Se elimina «Instalación» por Q 750.00. No se puede deshacer.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText(/Se elimina «Instalación»/)).toBeNull());
    expect(api.del).not.toHaveBeenCalled();

    fireEvent.click(boton(fila('Instalación'), 'Eliminar gasto'));
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(api.del.mock.calls).toEqual([['/api/projects/3/costs/13']]);
    expect(pushToast).toHaveBeenCalledWith('Gasto eliminado', 'success');
  });

  it('si el ERP no lo deja eliminar, dice por qué y no refresca', async () => {
    api.del.mockRejectedValue(new Error('El proyecto ya no está abierto'));
    const { pushToast, onChanged } = abrir();
    fireEvent.click(boton(fila('Instalación'), 'Eliminar gasto'));
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('El proyecto ya no está abierto', 'danger'));
    expect(onChanged).not.toHaveBeenCalled();
  });

  describe('devolver a bodega', () => {
    const ventana = () => screen.queryByRole('dialog', { name: 'Devolver a bodega' });
    const dato = (nombre) => within(ventana()).getByText(nombre).closest('.detail-row').lastChild.textContent;
    const cantidad = (value) => fireEvent.change(within(ventana()).getByRole('spinbutton'), { target: { value } });
    const abrirVentana = () => {
      const p = abrir();
      fireEvent.click(boton(fila('Tabla de pino × 6'), 'Devolver a bodega'));
      return p;
    };

    it('propone todo, anticipa lo que se descuenta y devuelve la cantidad pedida', async () => {
      const { pushToast, onChanged } = abrirVentana();
      expect([dato('Queda en el proyecto'), dato('Regresa a'), dato('Se descuenta del proyecto')]).toEqual(['6 Unidad', 'Bodega Central', 'Q 333.00']);
      cantidad('2.5');
      expect(dato('Se descuenta del proyecto')).toBe('Q 138.75');

      fireEvent.click(boton(ventana(), /^Devolver$/));
      await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
      expect(api.post.mock.calls).toEqual([['/api/projects/3/costs/11/return', { quantity: 2.5 }]]);
      expect(pushToast).toHaveBeenCalledWith('Material devuelto a bodega', 'success');
      expect(ventana()).toBeNull();
    });

    it('no manda más de lo que queda, ni cero', () => {
      abrirVentana();
      for (const mal of ['6.001', '0', '']) {
        cantidad(mal);
        expect(dato('Se descuenta del proyecto')).toBe('—');
        fireEvent.click(boton(ventana(), /^Devolver$/));
      }
      expect(api.post).not.toHaveBeenCalled();
    });

    it('si el ERP no lo acepta, dice por qué y deja la ventana abierta', async () => {
      api.post.mockRejectedValue(new Error('De este gasto quedan 2 por devolver y se piden 6'));
      const { pushToast, onChanged } = abrirVentana();
      fireEvent.click(boton(ventana(), /^Devolver$/));
      await waitFor(() => expect(pushToast).toHaveBeenCalledWith('De este gasto quedan 2 por devolver y se piden 6', 'danger'));
      expect(onChanged).not.toHaveBeenCalled();
      expect(boton(ventana(), /^Devolver$/).disabled).toBe(false);
    });

    it('la fila dice cuánto se devolvió', () => {
      abrir({ costs: [{ ...GASTOS[0], quantity: 1, returned: 5, amount: 55.5 }] });
      expect(within(tabla()).getByText('Devuelto a bodega: 5 de 6')).toBeTruthy();
    });
  });

  it('con el proyecto cerrado solo se consulta', () => {
    abrir({ status: 'closed' });
    expect(fila('Instalación')).toBeTruthy();
    expect(within(tabla()).queryAllByRole('button')).toEqual([]);
  });

  it('«Registrar gasto» lo guarda y refresca el proyecto', async () => {
    const { pushToast, onChanged } = abrir();
    fireEvent.click(boton(tabla(), /Registrar gasto/));
    const ventana = screen.getByRole('heading', { name: 'Registrar gasto' }).closest('.modal');
    fireEvent.change(within(ventana).getByRole('spinbutton'), { target: { value: '125.50' } });
    fireEvent.submit(ventana.querySelector('form'));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls).toEqual([['/api/projects/3/costs', { source: 'labor', amount: 125.5, description: null, costDate: null, authorizationId: null,
      paidWith: 'caja', cashAccountId: null, bankAccountId: null, bankAmount: null }]]);
    expect(pushToast).toHaveBeenCalledWith('Gasto registrado', 'success');
  });

  it('dice de dónde salió el dinero: de un banco en dólares pide cuántos', async () => {
    api.get.mockImplementation(async (url) => (url === '/api/projects/expense-accounts'
      ? { ...CUENTAS, banks: [{ id: 5, name: 'Citi · 1 (USD)', currency: 'USD' }] } : []));
    const { pushToast, onChanged } = abrir();
    fireEvent.click(boton(tabla(), /Registrar gasto/));
    const ventana = screen.getByRole('heading', { name: 'Registrar gasto' }).closest('.modal');
    const enviar = () => fireEvent.submit(ventana.querySelector('form'));
    expect(await within(ventana).findByDisplayValue('110101 · Caja')).toBeInTheDocument();
    expect(within(ventana).getByText(/Si es de tu planilla/)).toBeInTheDocument();
    fireEvent.change(within(ventana).getByRole('spinbutton'), { target: { value: '780' } });
    await elegir('¿De dónde salió el dinero?', 'De un banco');
    enviar();
    expect(pushToast).toHaveBeenCalledWith('Elige de qué cuenta bancaria salió el dinero', 'danger');
    await elegir('Cuenta bancaria', 'Citi · 1 (USD)');
    enviar();
    expect(pushToast).toHaveBeenCalledWith('Escribe cuánto salió de la cuenta, en USD', 'danger');
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(ventana).getAllByRole('spinbutton')[1], { target: { value: '100' } });
    enviar();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ paidWith: 'banco', bankAccountId: 5, bankAmount: 100, cashAccountId: null });
  });

  it('lo que ya está en contabilidad no manda cuentas, y borrar lo asentado avisa', async () => {
    const { onChanged } = abrir({ costs: [{ ...GASTOS.at(-1), paidWith: 'caja' }] });
    fireEvent.click(boton(fila('Instalación'), 'Eliminar gasto'));
    expect(await screen.findByText(/se deshace su partida en Contabilidad/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(boton(tabla(), /Registrar gasto/));
    const ventana = screen.getByRole('heading', { name: 'Registrar gasto' }).closest('.modal');
    await elegir('¿De dónde salió el dinero?', 'Ya está en contabilidad');
    expect(within(ventana).getByText(/no hace otra partida/)).toBeInTheDocument();
    fireEvent.change(within(ventana).getByRole('spinbutton'), { target: { value: '50' } });
    fireEvent.submit(ventana.querySelector('form'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ paidWith: 'registrado', cashAccountId: null, bankAccountId: null });
  });

  it('«Consumir materia prima» ofrece solo la que está en bodega', async () => {
    const materia = (id, name, tracksStock) => ({ id, sku: `M-${id}`, name, unit: 'Unidad', itemType: 'raw_material', tracksStock, avgCost: 55.5 });
    api.get.mockImplementation(async (url) => (url.startsWith('/api/products') ? [materia(98, 'Tabla de pino', true), materia(2, 'Pérgola', false)] : []));
    abrir();
    fireEvent.click(boton(tabla(), /Consumir materia prima/));
    fireEvent.focus(screen.getByRole('combobox', { name: 'Producto' }));
    expect(await screen.findByRole('option', { name: /Tabla de pino/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Pérgola/ })).toBeNull();
  });
});

describe('Los botones de un proyecto', () => {
  const abrir = (cambios) => {
    api.get.mockResolvedValue([]);
    const p = { pushToast: vi.fn(), onChanged: vi.fn(), onClose: vi.fn() };
    render(<MemoryRouter><ConfirmProvider>
      <ProjectDrawer clients={[]} {...p} project={{ id: 3, code: 'PRY-3', name: 'Cocina', contracted: 1000, executed: 0, pendingToInvoice: 400, costs: [], quotes: [], ...cambios }} />
    </ConfirmProvider></MemoryRouter>);
    return p;
  };
  const pie = () => document.querySelector('.drawer-foot');
  const botones = () => [...pie().querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.lastChild.textContent);
  const menu = () => {
    fireEvent.click(within(pie()).getByRole('button', { name: 'Más opciones' }));
    return screen.getAllByRole('menuitem').map((b) => b.lastChild.textContent);
  };
  const estados = () => [...api.post.mock.calls, ...api.put.mock.calls, ...api.patch.mock.calls].filter(([u]) => u.includes('/status'));
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    [api.post, api.put, api.patch].forEach((f) => f.mockResolvedValue({}));
  });

  it('con algo por facturar resalta «Facturar» en todo el panel', () => {
    abrir({ status: 'open' });
    expect(botones()).toEqual(['Cerrar', 'Más opciones', 'Nueva cotización', 'Facturar']);
    expect([...document.querySelectorAll('.drawer .btn.accent')].map((b) => b.lastChild.textContent)).toEqual(['Facturar']);
    expect(menu()).toEqual(['Duplicar', 'Terminar proyecto', 'Cancelar proyecto']);
  });

  it('ya facturado, lo que sigue es terminarlo', () => {
    abrir({ status: 'open', pendingToInvoice: 0 });
    expect(botones()).toEqual(['Cerrar', 'Más opciones', 'Nueva cotización', 'Terminar proyecto']);
    expect(menu()).toEqual(['Duplicar', 'Cancelar proyecto']);
  });

  it('en borrador resalta aprobarlo; cerrado, no resalta nada y duplicar queda a la vista', () => {
    abrir({ status: 'draft' });
    expect(botones()).toEqual(['Cerrar', 'Más opciones', 'Nueva cotización', 'Aprobar proyecto']);
    expect(menu()).toEqual(['Duplicar', 'Cancelar proyecto']);
    cleanup();
    abrir({ status: 'closed' });
    expect(botones()).toEqual(['Cerrar', 'Duplicar', 'Nueva cotización']);
    expect(pie().querySelector('.accent')).toBeNull();
  });

  it.each([['Cancelar proyecto', 'cancelled'], ['Terminar proyecto', 'closed']])('«%s» pregunta antes', async (accion, estado) => {
    const { onChanged } = abrir({ status: 'open' });
    const pedir = async () => {
      menu();
      fireEvent.click(screen.getByRole('menuitem', { name: accion }));
      return screen.findByRole('alertdialog');
    };
    fireEvent.click(within(await pedir()).getByRole('button', { name: 'Regresar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(estados()).toHaveLength(0);
    fireEvent.click(within(await pedir()).getByRole('button', { name: accion }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(JSON.stringify(estados())).toContain(estado);
  });
});
