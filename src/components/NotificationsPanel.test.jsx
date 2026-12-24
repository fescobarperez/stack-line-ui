// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/index.js';

const getNotifications = vi.fn();
vi.mock('../api/notifications.js', () => ({ getNotifications: (...a) => getNotifications(...a) }));

import { NotificationsPanel, useNotifications } from './NotificationsPanel.jsx';

const AVISO = { id: 'fel_pending-2026-12-23-4', type: 'fel_pending', title: 't', body: 'b', route: 'billing', createdAt: null, params: { count: 4 } };
const OTRO = { id: 'quote_new-8', type: 'quote_new', title: 't', body: 'b', route: 'quotes', createdAt: new Date().toISOString(), params: { doc: 'COT-8', name: 'Luis', amount: 10 } };

const todo = () => true;
function Prueba({ route = 'dashboard', canOpen = todo }) {
  const n = useNotifications(canOpen, route);
  return (
    <MemoryRouter>
      <NotificationsPanel {...n} onMarkRead={n.markRead} onMarkAllRead={n.markAllRead} onClearArrived={n.clearArrived} />
      <Donde />
    </MemoryRouter>
  );
}
function Donde() { return <output>{useLocation().pathname}</output>; }
const esperar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('campana', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.clear();
    await i18n.changeLanguage('es');
    getNotifications.mockReset().mockResolvedValue([AVISO]);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('se actualiza sola cada minuto y al cambiar de pantalla', async () => {
    const { rerender } = render(<Prueba />);
    await esperar();
    expect(getNotifications).toHaveBeenCalledTimes(1);
    expect(screen.getByTitle('Notificaciones').textContent).toContain('1');

    getNotifications.mockResolvedValue([AVISO, OTRO]);
    await esperar(60_000);
    expect(getNotifications).toHaveBeenCalledTimes(2);
    expect(screen.getByTitle('Notificaciones').textContent).toContain('2');

    rerender(<Prueba route="quotes" />);
    await esperar();
    expect(getNotifications).toHaveBeenCalledTimes(3);
  });

  it('si una consulta falla conserva los avisos que había', async () => {
    render(<Prueba />);
    await esperar();
    getNotifications.mockRejectedValue(new Error('sin conexión'));
    await esperar(60_000);
    expect(screen.getByTitle('Notificaciones').textContent).toContain('1');
  });

  it('muestra el texto en el idioma elegido y no inventa la hora de un estado', async () => {
    await i18n.changeLanguage('en');
    render(<Prueba />);
    await esperar();
    fireEvent.click(screen.getByTitle('Notifications'));
    const fila = screen.getByText('4 sales without a certified FEL').closest('[style*="cursor"]');
    expect(fila.textContent).toContain('Certify them in Billing');
    expect(fila.textContent).not.toMatch(/\d\d:\d\d/);
  });

  it('al abrir uno queda leído, y uno nuevo vuelve a contar', async () => {
    render(<Prueba />);
    await esperar();
    fireEvent.click(screen.getByTitle('Notificaciones'));
    fireEvent.click(screen.getByText('4 ventas sin FEL certificada'));
    expect(screen.getByTitle('Notificaciones').textContent).not.toContain('1');
    getNotifications.mockResolvedValue([{ ...AVISO, id: 'fel_pending-2026-12-23-5', params: { count: 5 } }]);
    await esperar(60_000);
    expect(screen.getByTitle('Notificaciones').textContent).toContain('1');
  });

  it('no muestra los de pantallas que no puede abrir', async () => {
    getNotifications.mockResolvedValue([AVISO, OTRO]);
    render(<Prueba canOpen={(id) => id === 'quotes'} />);
    await esperar();
    fireEvent.click(screen.getByTitle('Notificaciones'));
    expect(screen.queryByText('4 ventas sin FEL certificada')).toBeNull();
    expect(screen.getByText('Prospecto nuevo: Luis')).toBeTruthy();
  });
});

describe('alerta de uno nuevo', () => {
  const MAS = { ...OTRO, id: 'quote_new-9', params: { doc: 'COT-9', name: 'Ana', amount: 10 } };
  const alerta = () => document.querySelector('.notif-alert');
  /** Entra con un aviso que ya estaba y, al minuto, llegan los demás. */
  const llegan = async (...nuevos) => {
    render(<Prueba />);
    await esperar();
    expect(alerta()).toBeNull();
    getNotifications.mockResolvedValue([AVISO, ...nuevos]);
    await esperar(60_000);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    await i18n.changeLanguage('es');
    getNotifications.mockReset().mockResolvedValue([AVISO]);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('sale cuando llega y se va sola, sin marcarlo leído', async () => {
    await llegan(OTRO);
    expect(alerta().textContent).toContain('Prospecto nuevo: Luis');
    expect(alerta().closest('[role="status"]')).toBeTruthy();
    await esperar(5_900);
    expect(alerta()).toBeTruthy();
    await esperar(100);
    await esperar(200);
    expect(alerta()).toBeNull();
    expect(screen.getByTitle('Notificaciones').textContent).toContain('2');
    await esperar(60_000);
    expect(alerta()).toBeNull();
  });

  it('al tocarla abre su pantalla y queda leído', async () => {
    await llegan(OTRO);
    fireEvent.click(screen.getByText('Prospecto nuevo: Luis'));
    expect(document.querySelector('output').textContent).toBe('/quotes');
    expect(alerta()).toBeNull();
    expect(screen.getByTitle('Notificaciones').textContent).toContain('1');
  });

  it('si llegan varios es una sola, y abre la lista', async () => {
    await llegan(OTRO, MAS);
    expect(document.querySelectorAll('.notif-alert')).toHaveLength(1);
    expect(alerta().textContent).toContain('2 avisos nuevos');
    fireEvent.click(screen.getByText('2 avisos nuevos'));
    expect(alerta()).toBeNull();
    expect(document.querySelector('.notif-panel')).toBeTruthy();
    expect(document.querySelector('output').textContent).toBe('/');
  });

  it('espera mientras la miran', async () => {
    await llegan(OTRO);
    fireEvent.mouseEnter(alerta());
    await esperar(20_000);
    expect(alerta()).toBeTruthy();
    fireEvent.mouseLeave(alerta());
    await esperar(5_900);
    expect(alerta()).toBeTruthy();
    await esperar(100);
    await esperar(200);
    expect(alerta()).toBeNull();
  });

  it('con la pestaña de fondo espera a que vuelvan y junta lo que llegó', async () => {
    const oculta = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await llegan(OTRO);
    getNotifications.mockResolvedValue([AVISO, OTRO, MAS]);
    await esperar(60_000);
    expect(alerta().textContent).toContain('2 avisos nuevos');
    oculta.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await esperar(6_000);
    await esperar(200);
    expect(alerta()).toBeNull();
  });

  it('no sale con la lista abierta, ni al cerrarla después', async () => {
    render(<Prueba />);
    await esperar();
    fireEvent.click(screen.getByTitle('Notificaciones'));
    getNotifications.mockResolvedValue([AVISO, OTRO]);
    await esperar(60_000);
    expect(alerta()).toBeNull();
    fireEvent.click(screen.getByTitle('Notificaciones'));
    expect(alerta()).toBeNull();
  });

  it('se cierra con la X y no sale la de una pantalla que no puede abrir', async () => {
    await llegan(OTRO);
    fireEvent.click(screen.getByLabelText('Cerrar'));
    expect(alerta()).toBeNull();
    cleanup();
    getNotifications.mockResolvedValue([AVISO]);
    render(<Prueba canOpen={(id) => id === 'billing'} />);
    await esperar();
    getNotifications.mockResolvedValue([AVISO, OTRO]);
    await esperar(60_000);
    expect(alerta()).toBeNull();
  });
});
