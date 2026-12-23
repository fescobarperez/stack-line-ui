import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/authorizations.js', () => ({
  getAuthorization: vi.fn(), listPendingAuthorizations: vi.fn(), listAuthLevels: vi.fn(),
}));

import { getAuthorization } from '../api/authorizations.js';
import { usePendingAuthorizations } from '../hooks/useOperations.js';
import { agentReducer, estadoInicial, hayEsperandoAutorizacion } from './agentReducer.js';
import { CADA_MS } from './useSolicitud.js';
import MessageBubble from './MessageBubble.jsx';
import AssistantWidget from './AssistantWidget.jsx';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';

const propuesta = (id = 'a1') => ({
  type: 'card',
  card: 'write_confirm',
  data: {
    id, tool: 'cxc.registrar_cobro', title: 'Registrar cobro', status: 'pending',
    fields: [{ label: 'Cliente', value: 'Juan Pérez · NIT 123' }, { label: 'Forma de pago', value: 'Efectivo' }],
    lines: [], total: 'Q 150.00', note: null,
  },
});
const responder = (s, events) => agentReducer(s, { type: 'respuesta', response: { conversation_id: 'cnv_1', events } });
const tarjetas = (s) => s.messages.filter((m) => m.role === 'confirm');

describe('operación propuesta por TINO · estado', () => {
  it('la propuesta entra al hilo y el resultado la actualiza por id', () => {
    let s = responder(estadoInicial(), [{ type: 'text', text: 'Revise y confirme.' }, propuesta()]);
    expect(tarjetas(s)).toHaveLength(1);
    expect(s.messages.at(-1)).toMatchObject({ role: 'confirm', data: { id: 'a1', status: 'pending' } });

    s = responder(s, [
      { type: 'text', text: 'Cobro registrado (A-000015).' },
      { type: 'card', card: 'write_confirm', data: { id: 'a1', status: 'done', reference: 'A-000015', message: 'Cobro registrado (A-000015).' } },
    ]);
    expect(tarjetas(s)).toHaveLength(1);
    expect(tarjetas(s)[0].data).toMatchObject({ status: 'done', reference: 'A-000015', title: 'Registrar cobro' });
  });

  it('una propuesta nueva deja sin vigencia a la que seguía esperando', () => {
    let s = responder(estadoInicial(), [propuesta('a1')]);
    s = responder(s, [propuesta('b2')]);
    expect(tarjetas(s).map((m) => [m.data.id, m.data.status])).toEqual([['a1', 'expired'], ['b2', 'pending']]);
  });
});

describe('operación propuesta por TINO · tarjeta', () => {
  beforeEach(async () => { await i18n.changeLanguage('es'); });

  it('muestra los datos y Confirmar envía la acción con el id de la tarjeta', async () => {
    const user = userEvent.setup();
    const onAccion = vi.fn();
    render(<MessageBubble mensaje={{ id: 3, role: 'confirm', data: propuesta().data }} onAccion={onAccion} />);

    expect(screen.getByText('Juan Pérez · NIT 123')).toBeInTheDocument();
    expect(screen.getByText('Q 150.00')).toBeInTheDocument();
    expect(screen.getByText('Por confirmar')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onAccion).toHaveBeenCalledWith('escritura_confirmar', { id: 'a1' });
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onAccion).toHaveBeenLastCalledWith('escritura_cancelar', { id: 'a1' });
  });

  it('mientras corre un turno no se puede pulsar, y resuelta ya no tiene botones', () => {
    const { rerender } = render(
      <MessageBubble mensaje={{ id: 3, role: 'confirm', data: propuesta().data }} onAccion={vi.fn()} deshabilitado />,
    );
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled();

    rerender(<MessageBubble mensaje={{ id: 3, role: 'confirm', data: { ...propuesta().data, status: 'done', reference: 'A-000015' } }} onAccion={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    expect(screen.getByText('Registrado')).toBeInTheDocument();
    expect(screen.getByText('A-000015')).toBeInTheDocument();

    rerender(<MessageBubble mensaje={{ id: 3, role: 'confirm', data: { ...propuesta().data, status: 'failed', message: 'El cliente está inactivo' } }} onAccion={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('El cliente está inactivo');
  });
});

// ── Autorización ────────────────────────────────────────────────────────

const sobreElTope = (id = 'a1') => {
  const p = propuesta(id);
  return { ...p, data: { ...p.data, status: 'needs_auth', total: 'Q 2,500.00', authorization: { level: 'Supervisor', limit: 'Q 1,000.00' } } };
};
const cambio = (id, status, authorization, extra = {}) => ({
  type: 'card', card: 'write_confirm',
  data: { id, status, message: null, reference: null, ...(authorization ? { authorization } : {}), ...extra },
});

describe('operación sobre el tope de TINO · estado', () => {
  it('pedida, espera sin perder sus datos ni el tope, y una propuesta nueva no la vence', () => {
    let s = responder(estadoInicial(), [sobreElTope()]);
    expect(hayEsperandoAutorizacion(s)).toBe(false);
    s = responder(s, [cambio('a1', 'awaiting_auth', { id: 12, level: 'Supervisor', status: 'pending' })]);
    expect(tarjetas(s)[0].data).toMatchObject({
      status: 'awaiting_auth', title: 'Registrar cobro', total: 'Q 2,500.00',
      authorization: { id: 12, status: 'pending', limit: 'Q 1,000.00' },
    });
    expect(hayEsperandoAutorizacion(s)).toBe(true);

    s = responder(s, [sobreElTope('b2')]);
    s = responder(s, [propuesta('c3')]);
    expect(tarjetas(s).map((m) => [m.data.id, m.data.status])).toEqual([
      ['a1', 'awaiting_auth'], ['b2', 'expired'], ['c3', 'pending'],
    ]);
  });

  it('volver a pedir la misma trae su tarjeta al final del hilo, sin duplicarla ni vencer la propuesta abierta', () => {
    let s = responder(estadoInicial(), [sobreElTope()]);
    s = responder(s, [cambio('a1', 'awaiting_auth', { id: 12, level: 'Supervisor', status: 'pending' })]);
    s = responder(s, [propuesta('b2')]);
    const completa = sobreElTope('a1').data;
    s = responder(s, [{ type: 'card', card: 'write_confirm', data: { ...completa, status: 'awaiting_auth', authorization: { id: 12, level: 'Supervisor', status: 'approved' } } }]);
    expect(tarjetas(s).map((m) => [m.data.id, m.data.status])).toEqual([['b2', 'pending'], ['a1', 'awaiting_auth']]);
    expect(new Set(s.messages.map((m) => m.id)).size).toBe(s.messages.length);
  });

  it('un cambio de estado de una tarjeta que no está en el hilo se ignora', () => {
    const s = responder(estadoInicial(), [cambio('zz', 'expired')]);
    expect(tarjetas(s)).toHaveLength(0);
  });
});

describe('operación sobre el tope de TINO · tarjeta', () => {
  const esperando = { ...sobreElTope().data, status: 'awaiting_auth', authorization: { id: 12, level: 'Supervisor', status: 'pending', limit: 'Q 1,000.00' } };
  const pintar = (data, onAccion = vi.fn()) => {
    const r = render(<MessageBubble mensaje={{ id: 3, role: 'confirm', data }} onAccion={onAccion} />);
    return { onAccion, cambiar: (d) => r.rerender(<MessageBubble mensaje={{ id: 3, role: 'confirm', data: d }} onAccion={onAccion} />), ...r };
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    getAuthorization.mockResolvedValue({ id: 12, status: 'pending', steps: [] });
    await i18n.changeLanguage('es');
  });
  afterEach(() => { vi.useRealTimers(); });

  it('no ofrece Confirmar sino Pedir autorización, con el nivel y el tope', async () => {
    const user = userEvent.setup();
    const { onAccion } = pintar(sobreElTope().data);
    expect(screen.getByText('Necesita autorización')).toBeInTheDocument();
    expect(screen.getByText(/Supervisor.*Tope de TINO: Q 1,000\.00/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Pedir autorización/ }));
    expect(onAccion).toHaveBeenCalledWith('escritura_solicitar', { id: 'a1' });
    expect(getAuthorization).not.toHaveBeenCalled();
  });

  it('pregunta al ERP mientras espera, y aprobada habilita Registrar y deja de preguntar', async () => {
    vi.useFakeTimers();
    const { onAccion } = pintar(esperando);
    await act(async () => {});
    expect(getAuthorization).toHaveBeenCalledWith(12);
    expect(screen.getByText('Esperando autorización')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Registrar/ })).toBeDisabled();

    getAuthorization.mockResolvedValue({ id: 12, status: 'approved', steps: [{ decision: 'approved', approverName: 'Marta' }] });
    await act(async () => { await vi.advanceTimersByTimeAsync(CADA_MS); });
    expect(screen.getByText('Autorizada')).toBeInTheDocument();
    expect(screen.getByText(/Marta autorizó la solicitud #12/)).toBeInTheDocument();
    screen.getByRole('button', { name: /Registrar/ }).click();
    expect(onAccion).toHaveBeenCalledWith('escritura_confirmar', { id: 'a1' });

    const llamadas = getAuthorization.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(CADA_MS * 3); });
    expect(getAuthorization).toHaveBeenCalledTimes(llamadas);
  });

  it('rechazada dice quién y por qué, y no deja registrar', async () => {
    getAuthorization.mockResolvedValue({ id: 12, status: 'rejected', steps: [{ decision: 'rejected', approverName: 'Marta', comment: 'Falta el depósito' }] });
    pintar(esperando);
    expect(await screen.findByText('Rechazada')).toBeInTheDocument();
    expect(screen.getByText(/Marta rechazó la solicitud #12/)).toBeInTheDocument();
    expect(screen.getByText(/Falta el depósito/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Entendido' })).toBeEnabled();
  });

  it('si el ERP no responde lo dice y Registrar queda a mano: decide el agente', async () => {
    getAuthorization.mockRejectedValue(new Error('sin red'));
    pintar(esperando);
    expect(await screen.findByText(/No se pudo consultar la solicitud #12/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Registrar/ })).toBeEnabled();
  });

  it('pedirla o retirarla refresca el contador de la bandeja', async () => {
    const refrescar = vi.spyOn(usePendingAuthorizations, 'refresh').mockImplementation(() => {});
    const user = userEvent.setup();
    const { cambiar, onAccion } = pintar(sobreElTope().data);
    expect(refrescar).not.toHaveBeenCalled();
    cambiar(esperando);
    expect(refrescar).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancelar solicitud' }));
    expect(onAccion).toHaveBeenCalledWith('escritura_cancelar', { id: 'a1' });
    cambiar({ ...esperando, status: 'cancelled' });
    expect(refrescar).toHaveBeenCalledTimes(2);
    refrescar.mockRestore();
  });
});

describe('operación sobre el tope de TINO · en el widget', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    await i18n.changeLanguage('es');
  });

  it('se pide, se aprueba y se registra desde la misma tarjeta; mientras espera, empezar otra conversación avisa', async () => {
    const user = userEvent.setup();
    getAuthorization.mockResolvedValue({ id: 12, status: 'approved', steps: [{ decision: 'approved', approverName: 'Marta' }] });
    const respuestas = {
      texto: [{ type: 'text', text: 'Supera mi tope.' }, sobreElTope()],
      escritura_solicitar: [cambio('a1', 'awaiting_auth', { id: 12, level: 'Supervisor', status: 'pending' })],
      escritura_confirmar: [cambio('a1', 'done', null, { reference: 'A-000015' })],
    };
    const cliente = {
      reset: vi.fn(),
      turn: vi.fn(async (r) => ({ conversation_id: 'cnv_1', events: respuestas[r.input.action_id ?? 'texto'] })),
    };
    render(<ConfirmProvider><AssistantWidget cliente={cliente} /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    await user.type(screen.getByRole('textbox', { name: 'Mensaje para el asistente' }), 'cobra 2500 a Juan{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pedir autorización/ }));
    expect(await screen.findByText('Autorizada')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nueva conversación' }));
    expect(screen.getByText(/operaciones esperando autorización/)).toBeInTheDocument();
    await user.click(within(document.querySelector('.confirm-overlay')).getByRole('button', { name: 'Cancelar' }));
    expect(cliente.reset).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Registrar/ }));
    expect(await screen.findByText('A-000015')).toBeInTheDocument();
    expect(cliente.turn.mock.calls.map(([r]) => r.input.action_id)).toEqual([undefined, 'escritura_solicitar', 'escritura_confirmar']);
    expect(screen.queryByRole('button', { name: /Registrar/ })).toBeNull();
  });
});
