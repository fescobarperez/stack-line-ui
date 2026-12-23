import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/authorizations.js', () => ({
  listPendingAuthorizations: vi.fn(), listAuthorizationHistory: vi.fn(), resolveAuthorization: vi.fn(), listAuthLevels: vi.fn(),
}));

import { listAuthorizationHistory, listPendingAuthorizations, resolveAuthorization } from '../api/authorizations.js';
import Authorizations from './Authorizations.jsx';

const DESCUENTO = {
  id: 3, type: 'pos_discount', typeName: 'Descuento en POS', requestedByName: 'Luis', branchName: 'Zona 10', amount: 25, currency: 'GTQ',
  percent: 12.5, status: 'pending', levelName: 'Supervisor', createdAt: '2026-12-23T15:00:00Z', steps: [],
  payload: JSON.stringify({ items: 2, subtotal: 200, descManual: 25, cliente: 'Ferretería El Sol',
    lineas: [{ producto: 'Tubo PVC', cantidad: 3, precio: 50 }, { producto: 'Pegamento', cantidad: 1, precio: 50 }] }),
};
const DE_TINO = {
  id: 4, type: 'tino_operation', typeName: 'Operación de TINO sobre su tope', requestedByName: 'Ana', amount: 2500, currency: 'GTQ',
  percent: 250, status: 'pending', levelName: 'Supervisor', createdAt: '2026-12-23T15:00:00Z', reference: 'TINO-abc', steps: [],
  payload: JSON.stringify({
    origen: 'tino', herramienta: 'cxc.registrar_cobro', huella: 'f00d', titulo: 'Registrar cobro', total: 'Q 2,500.00', conversacion: 9,
    detalle: [{ label: 'Cliente', value: 'Juan Pérez · NIT 123' }, { label: 'Monto', value: 'Q 2,500.00' }, { label: 'Forma de pago', value: 'Efectivo' }],
  }),
};
const resuelta = (base, id, decision, comment, extra = {}) => ({
  ...base, id, status: decision, resolutionMode: 'tray', resolvedAt: '2026-12-23T16:00:00Z',
  steps: [{ id, approverId: 8, approverName: 'Marta Supervisora', decision, comment, createdAt: '2026-12-23T16:00:00Z' }], ...extra,
});
const APROBADA = resuelta(DE_TINO, 10, 'approved', 'Visto con caja');
const RECHAZADA = resuelta(DE_TINO, 11, 'rejected', 'Falta el comprobante');

const pagina = (content, totalSize = content.length) => ({ content, totalSize });
const conHistorial = ({ approved = pagina([]), rejected = pagina([]) } = {}) =>
  listAuthorizationHistory.mockImplementation(async ({ status }) => ({ approved, rejected }[status]));

/** El dato de una etiqueta dentro de una sección: <dt>etiqueta</dt><dd>dato</dd>. */
const dato = (seccion, etiqueta) => within(seccion).getByText(etiqueta).nextSibling.textContent;
const seccion = (titulo) => screen.getByRole('heading', { name: titulo }).parentElement;

const conNivel = (authLevelId) => sessionStorage.setItem('maya_session', JSON.stringify({ user: { id: 8, authLevelId } }));

beforeEach(async () => {
  vi.clearAllMocks();
  conNivel(6);
  await i18n.changeLanguage('es');
  listPendingAuthorizations.mockResolvedValue([DE_TINO, DESCUENTO]);
  resolveAuthorization.mockResolvedValue({});
  conHistorial();
});

describe('Autorizaciones · pendientes', () => {
  it('muestra la operación, de dónde viene, el monto y el dato que la identifica', async () => {
    render(<Authorizations pushToast={vi.fn()} />);
    expect(await screen.findByText('Registrar cobro')).toBeInTheDocument();
    expect(screen.getAllByText('Vía TINO')).toHaveLength(1);
    expect(screen.getByText('Juan Pérez · NIT 123')).toBeInTheDocument();
    expect(screen.getByText('Q 2,500.00')).toBeInTheDocument();
    expect(screen.getByText('Q 25.00')).toBeInTheDocument();
  });

  it('el detalle separa lo general de lo que se autoriza', async () => {
    const user = userEvent.setup();
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #4' }));

    const general = seccion('Información general');
    expect(dato(general, 'Solicitante')).toBe('Ana');
    expect(dato(general, 'Origen')).toBe('Conversación #9 con TINO');
    expect(dato(general, 'Por qué la requiere')).toBe('Usaría 250 % del tope de TINO');
    expect(within(general).queryByText('Cliente')).toBeNull();

    const cuerpo = seccion('Lo que se autoriza');
    expect(dato(cuerpo, 'Monto')).toBe('Q 2,500.00');
    expect(within(cuerpo).getAllByText('Q 2,500.00')).toHaveLength(1); // no se repite en el detalle
    expect(dato(cuerpo, 'Cliente')).toBe('Juan Pérez · NIT 123');
    expect(dato(cuerpo, 'Forma de pago')).toBe('Efectivo');
    expect(within(cuerpo).queryByText('Ana')).toBeNull();
    expect(screen.queryByText(/f00d|registrar_cobro/)).toBeNull(); // lo interno no se enseña
  });

  it('un descuento del POS enseña el cliente y los productos de la venta', async () => {
    const user = userEvent.setup();
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #3' }));
    expect(dato(seccion('Información general'), 'Sucursal')).toBe('Zona 10');
    const cuerpo = seccion('Lo que se autoriza');
    expect(dato(cuerpo, 'Descuento')).toBe('Q 25.00');
    expect(dato(cuerpo, 'Cliente')).toBe('Ferretería El Sol');
    expect(within(cuerpo).getByText('Tubo PVC').closest('li')).toHaveTextContent('Tubo PVC× 3Q 150.00');
  });

  it('aprobar pide confirmar con el detalle a la vista y dice quién la registra después', async () => {
    const user = userEvent.setup();
    const pushToast = vi.fn();
    listPendingAuthorizations.mockResolvedValue([DE_TINO]);
    render(<Authorizations pushToast={pushToast} />);
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    expect(screen.getByText('Efectivo')).toBeInTheDocument();
    expect(screen.getByText(/la registra Ana desde su conversación con TINO/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Motivo o comentario (opcional)'), 'Visto con caja');
    listAuthorizationHistory.mockClear();
    await user.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
    await waitFor(() => expect(resolveAuthorization).toHaveBeenCalledWith(4, { decision: 'approved', comment: 'Visto con caja' }));
    expect(pushToast).toHaveBeenCalledWith('Autorización aprobada', 'success');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(listAuthorizationHistory).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved' }));
  });

  it('rechazar exige el motivo', async () => {
    const user = userEvent.setup();
    listPendingAuthorizations.mockResolvedValue([DE_TINO]);
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar rechazo' });
    expect(confirmar).toBeDisabled();
    await user.type(screen.getByLabelText('Motivo del rechazo *'), '   ');
    expect(confirmar).toBeDisabled();
    await user.type(screen.getByLabelText('Motivo del rechazo *'), 'Sin respaldo');
    await user.click(confirmar);
    await waitFor(() => expect(resolveAuthorization).toHaveBeenCalledWith(4, { decision: 'rejected', comment: 'Sin respaldo' }));
  });

  it('si el ERP no deja resolver, el panel sigue abierto con lo escrito', async () => {
    const user = userEvent.setup();
    const pushToast = vi.fn();
    listPendingAuthorizations.mockResolvedValue([DE_TINO]);
    resolveAuthorization.mockRejectedValue(new Error('No puedes autorizar tu propia solicitud'));
    render(<Authorizations pushToast={pushToast} />);
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    await user.type(screen.getByLabelText('Motivo del rechazo *'), 'Sin respaldo');
    await user.click(screen.getByRole('button', { name: 'Confirmar rechazo' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No puedes autorizar tu propia solicitud', 'danger'));
    expect(screen.getByLabelText('Motivo del rechazo *')).toHaveValue('Sin respaldo');
  });

  it('si el monto del detalle no es el que evaluó el ERP, se ven los dos', async () => {
    const user = userEvent.setup();
    listPendingAuthorizations.mockResolvedValue([{ ...DE_TINO, amount: 9000 }]);
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #4' }));
    const cuerpo = seccion('Lo que se autoriza');
    expect(within(cuerpo).getByText('Q 9,000.00')).toBeInTheDocument();
    expect(within(cuerpo).getByText('Q 2,500.00')).toBeInTheDocument();
  });

  it('un payload ilegible no rompe la bandeja: queda el tipo y el monto', async () => {
    const user = userEvent.setup();
    listPendingAuthorizations.mockResolvedValue([{ ...DE_TINO, payload: 'no es json' }]);
    render(<Authorizations pushToast={vi.fn()} />);
    expect(await screen.findByText('Operación de TINO sobre su tope')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver detalle #4' }));
    expect(dato(seccion('Lo que se autoriza'), 'Monto')).toBe('Q 2,500.00');
  });

  it('un tipo que la pantalla no conoce enseña los datos sueltos de su payload', async () => {
    const user = userEvent.setup();
    listPendingAuthorizations.mockResolvedValue([{ ...DESCUENTO, id: 9, type: 'credit_note', typeName: 'Nota de crédito',
      payload: '{"saleNumber":"A-12","motivo":"Devolución","lineas":[1]}' }]);
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #9' }));
    const cuerpo = seccion('Lo que se autoriza');
    expect(dato(cuerpo, 'Sale number')).toBe('A-12');
    expect(dato(cuerpo, 'Motivo')).toBe('Devolución');
  });
});

describe('Autorizaciones · sin nivel para autorizar', () => {
  it('lo dice y no ofrece aprobar ni rechazar, pero deja ver el detalle', async () => {
    const user = userEvent.setup();
    conNivel(null);
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #4' }));
    expect(screen.getByRole('note')).toHaveTextContent('Tu usuario no tiene nivel para autorizar');
    expect(dato(seccion('Lo que se autoriza'), 'Cliente')).toBe('Juan Pérez · NIT 123');
    expect(screen.queryByRole('button', { name: /Aprobar|Rechazar/ })).toBeNull();
  });

  it('con nivel no sale el aviso', async () => {
    render(<Authorizations pushToast={vi.fn()} />);
    await screen.findByText('Registrar cobro');
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('Autorizaciones · resueltas', () => {
  it('aprobadas y rechazadas tienen su pestaña, con quién decidió y el motivo', async () => {
    const user = userEvent.setup();
    conHistorial({ approved: pagina([APROBADA]), rejected: pagina([RECHAZADA]) });
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(screen.getByRole('tab', { name: 'Aprobadas' }));
    expect(await screen.findByText('Visto con caja')).toBeInTheDocument();
    expect(screen.queryByText('Falta el comprobante')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Rechazadas' }));
    expect(await screen.findByText('Falta el comprobante')).toBeInTheDocument();
    expect(screen.getByText('Marta Supervisora')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver detalle #11' }));
    const panel = screen.getByRole('dialog');
    expect(within(panel).getByText('Rechazada por Marta Supervisora')).toBeInTheDocument();
    expect(within(panel).getByRole('region', { name: 'Motivo del rechazo' })).toHaveTextContent('Falta el comprobante');
    expect(within(panel).queryByRole('button', { name: 'Rechazar' })).toBeNull();
  });

  it('una aprobada en sitio sin comentario lo dice', async () => {
    const user = userEvent.setup();
    conHistorial({ approved: pagina([resuelta(DESCUENTO, 12, 'approved', null, { resolutionMode: 'pin' })]) });
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(screen.getByRole('tab', { name: 'Aprobadas' }));
    await user.click(await screen.findByRole('button', { name: 'Ver detalle #12' }));
    const motivo = screen.getByRole('region', { name: 'Motivo de la aprobación' });
    expect(motivo).toHaveTextContent('En sitio, con su credencial');
    expect(motivo).toHaveTextContent('No dejó comentario.');
  });

  it('cuenta el total del servidor y carga el resto a pedido', async () => {
    const user = userEvent.setup();
    listAuthorizationHistory.mockImplementation(async ({ status, page }) => (status === 'rejected' ? pagina([])
      : pagina([page === 0 ? APROBADA : { ...APROBADA, id: 13, requestedByName: 'Beto' }], 2)));
    render(<Authorizations pushToast={vi.fn()} />);
    await user.click(screen.getByRole('tab', { name: 'Aprobadas' }));
    expect(await screen.findByText('Se cargaron las 1 más recientes de 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(await screen.findByText('Beto')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
    expect(listAuthorizationHistory).toHaveBeenLastCalledWith({ status: 'approved', page: 1, size: 50 });
  });

  it('si el historial falla lo dice, y las pendientes siguen funcionando', async () => {
    const user = userEvent.setup();
    listAuthorizationHistory.mockRejectedValue(new Error('El ERP no responde'));
    render(<Authorizations pushToast={vi.fn()} />);
    expect(await screen.findByText('Registrar cobro')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Rechazadas' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El ERP no responde');
  });
});
