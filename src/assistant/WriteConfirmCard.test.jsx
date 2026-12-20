import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';
import { agentReducer, estadoInicial } from './agentReducer.js';
import MessageBubble from './MessageBubble.jsx';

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
