// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '../i18n/index.js';
import { AvisosActivos, AvisosPlazos } from './NotificationSettings.jsx';

let guardado;
function Prueba({ enPlan = () => true }) {
  const [c, setC] = useState({ notifDisabled: 'quote_new', notifPayableDays: '7' });
  guardado = c;
  const set = (k, v) => setC((p) => ({ ...p, [k]: v }));
  return <><AvisosActivos value={c.notifDisabled} onChange={(v) => set('notifDisabled', v)} enPlan={enPlan} /><AvisosPlazos config={c} set={set} enPlan={enPlan} /></>;
}

describe('Configuración → Notificaciones', () => {
  beforeEach(() => i18n.changeLanguage('es'));
  afterEach(cleanup);

  it('muestra apagado lo que la empresa apagó y guarda los cambios', () => {
    render(<Prueba />);
    const cotizaciones = within(screen.getByRole('group', { name: 'Cotizaciones' }));
    const nuevo = cotizaciones.getByRole('switch', { name: 'Prospecto nuevo' });
    expect(nuevo.checked).toBe(false);
    fireEvent.click(nuevo);
    fireEvent.click(cotizaciones.getByRole('switch', { name: 'El cliente pidió un cambio' }));
    expect(guardado.notifDisabled).toBe('quote_change');
  });
  it('los días solo aceptan números y el monto, decimales', () => {
    render(<Prueba />);
    fireEvent.change(screen.getByLabelText('Factura de proveedor por vencer (días)'), { target: { value: '1a5' } });
    fireEvent.change(screen.getByLabelText('Diferencia mínima de caja (Q)'), { target: { value: 'Q25.50' } });
    expect([guardado.notifPayableDays, guardado.notifCashMin]).toEqual(['15', '25.50']);
  });
  it('sin el módulo en el plan no ofrece sus avisos ni sus días', () => {
    render(<Prueba enPlan={(id) => id === 'authorizations' || id === 'cash'} />);
    expect(screen.queryByRole('group', { name: 'Agenda' })).toBeNull();
    expect(screen.queryByLabelText('Cotización por vencer (días)')).toBeNull();
    expect(screen.getByRole('group', { name: 'Autorizaciones' })).toBeTruthy();
  });
});
