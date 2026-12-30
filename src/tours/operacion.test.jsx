import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Billing from '../modules/Billing.jsx';
import CashRegister from '../modules/CashRegister.jsx';
import Dashboard from '../modules/Dashboard.jsx';
import Returns from '../modules/Returns.jsx';
import {
  anotado, anterior, completo, empezar as empezarEn, escrituras, esperar, hasta, lecturas, limpiar, paso, preparar, siguiente, tarjeta,
} from '../test/recorridos.jsx';

/**
 * Los recorridos de Dashboard, Facturación, Devoluciones y Caja, cada uno sobre
 * su pantalla de verdad. El motor se prueba en useTour.test.jsx.
 */
const PANTALLAS = { dashboard: Dashboard, billing: Billing, returns: Returns, cash: CashRegister };
const TABLERO = {
  salesTrend: [{ date: '2026-12-26', total: 90, tickets: 2 }, { date: '2026-12-27', total: 112, tickets: 1 }],
  topProducts: [{ sku: 'P-7', name: 'Puerta real', quantity: 1, total: 112 }], lowStock: [],
  recentTickets: [{ docNumber: 'FAC-000001', saleDate: '2026-12-27T10:00:00Z', paymentMethod: 'efectivo', total: 112, felStatus: 'none' }],
};
let tablero;
let modulos;
const empezar = (id) => empezarEn(id, PANTALLAS[id], modulos);

describe('Recorridos de Operación', () => {
  beforeEach(async () => {
    tablero = TABLERO;
    modulos = ['pos', 'fel'];
    await preparar((ruta) => (ruta === '/api/dashboard' ? tablero : undefined));
  });
  afterEach(limpiar);

  it.each(['dashboard', 'billing', 'returns', 'cash'])('%s: con solo «Siguiente» se llega al final y al servidor solo va que ya lo vio', async (id) => {
    if (id === 'dashboard') tablero = { ...TABLERO, lowStock: [{ sku: 'P-1', name: 'Marco', stock: 1, minStock: 5 }] };
    await completo(id, PANTALLAS[id], modulos);
  });

  describe('Dashboard', () => {
    it('enseña con las cifras de la empresa, sin decir que son de práctica, y se salta lo que no tiene', async () => {
      await empezar('dashboard');
      expect(await hasta('dashboard')).toEqual(['cifras', 'periodo', 'tendencia', 'productos', 'tickets', 'exportar']);
      expect(screen.getByText('Puerta real')).toBeInTheDocument();
      expect(screen.queryByText(/práctica|de ejemplo/)).not.toBeInTheDocument();
    });

    it('la empresa que aún no vende lo ve con cifras de ejemplo, y se van al omitirlo', async () => {
      tablero = {};
      await empezar('dashboard');
      await paso('Tu día de un vistazo');
      expect(screen.getByText('Cifras de ejemplo')).toBeInTheDocument();
      expect(await screen.findByText('Café molido')).toBeInTheDocument();
      expect(lecturas('/api/dashboard')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Omitir' }));
      await waitFor(() => expect(screen.queryByText('Café molido')).not.toBeInTheDocument());
      expect(lecturas('/api/dashboard')).toHaveLength(2);
    });

    it('lo que solo se mira no se puede tocar', async () => {
      await empezar('dashboard');
      await paso('Tu día de un vistazo');
      expect(document.querySelectorAll('.tour-shield')).toHaveLength(5);
      siguiente();
      await paso('Elige el período');
      expect(document.querySelectorAll('.tour-shield')).toHaveLength(4);
    });
  });

  describe('Facturación', () => {
    it('se anula tocando la pantalla, y ninguna venta de verdad se llega a pedir', async () => {
      await empezar('billing');
      await hasta('billing', 'abrir');
      expect(lecturas('/api/sales')).toHaveLength(1);   // la de antes de empezar
      fireEvent.click(screen.getByText('EJ-103'));
      await paso('Vuelve a dar el ticket');
      expect(await screen.findByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('Jugo de naranja'));
      siguiente();
      await paso('Su factura ante la SAT');
      siguiente();
      await paso('Anula si hubo un error');
      fireEvent.click(screen.getByRole('button', { name: 'Anular venta' }));
      await paso('Escribe por qué');
      fireEvent.change(document.querySelector('#void-reason'), { target: { value: 'Se cobró dos veces' } });
      await esperar(300);
      siguiente();
      await paso('Confirma la anulación');
      fireEvent.click(document.querySelector('[data-tour="billing-confirm"]'));
      await paso('El libro de ventas, ya hecho');
      expect(screen.queryByText('1003')).not.toBeInTheDocument();   // el DTE anulado salió del libro
      expect(screen.getByText('EJEMPLO-1004')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Anterior' })).not.toBeInTheDocument();
      expect(escrituras()).toEqual([]);
    });

    it('sin el módulo FEL no habla de la SAT ni del libro', async () => {
      modulos = ['pos'];
      await empezar('billing');
      expect(await hasta('billing')).toEqual(['resumen', 'buscar', 'abrir', 'ticket', 'anular', 'motivo', 'confirmar']);
      await paso('¡Listo, ya conoces Facturación!');
    });

    it('si el filtro dejó la lista vacía, el siguiente paso la vuelve a llenar', async () => {
      await empezar('billing');
      await hasta('billing', 'buscar');
      fireEvent.change(screen.getByPlaceholderText(/Documento, cliente/), { target: { value: 'zzz' } });
      expect(screen.queryByText('EJ-103')).not.toBeInTheDocument();
      siguiente();
      await paso('Abre una venta');
      expect(await screen.findByText('EJ-103')).toBeInTheDocument();
    });

    it('omitirlo a medias cierra la venta de ejemplo y anota en qué paso', async () => {
      await empezar('billing');
      await hasta('billing', 'ticket');
      fireEvent.click(within(tarjeta()).getByRole('button', { name: 'Omitir' }));
      await waitFor(() => expect(tarjeta()).toBeNull());
      expect(escrituras()).toEqual([anotado('billing', 'skipped', 'ticket')]);
      expect(screen.queryByText('EJ-103')).not.toBeInTheDocument();
    });
  });

  describe('Devoluciones', () => {
    it('la nota se hace tocando la pantalla: la lista del buscador se puede usar', async () => {
      await empezar('returns');
      await hasta('returns', 'nueva');
      fireEvent.click(document.querySelector('[data-tour="returns-new"]'));
      await paso('Busca la venta');
      fireEvent.focus(screen.getByRole('combobox', { name: 'Venta que se devuelve' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: /EJ-104/ }));
      await paso('¿Qué pasó?');
      fireEvent.click(screen.getByRole('radio', { name: 'Anulación total' }));
      siguiente();
      await paso('¿Cuánto regresa?');
      expect(document.querySelector('.tour-ask')).toBeNull();   // la anulación ya trae el monto
      siguiente();
      await paso('Anota el motivo');
      fireEvent.change(document.querySelector('#nc-motivo'), { target: { value: 'Pidió otra marca' } });
      await waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
      siguiente();
      await paso('Cómo se lo devuelves');
      siguiente();
      await paso('Emite la nota');
      fireEvent.click(document.querySelector('[data-tour="returns-issue"]'));
      await paso('Aquí queda registrada');
      expect(await screen.findByText('EJ-NC-2')).toBeInTheDocument();
      expect(screen.getByText('−Q 162.00')).toBeInTheDocument();
      expect(escrituras()).toEqual([]);
    });

    it('«Anterior» desde la venta cierra el diálogo y lo vuelve a pedir', async () => {
      await empezar('returns');
      await hasta('returns', 'venta');
      anterior();
      await paso('Empieza una devolución');
      expect(screen.queryByRole('dialog', { name: 'Nueva nota de crédito' })).not.toBeInTheDocument();
      expect(await screen.findByText('Toca «Nueva nota de crédito»')).toBeInTheDocument();
    });

    it('al ver el detalle de una nota el recorrido espera a que lo cierre', async () => {
      await empezar('returns');
      await hasta('returns', 'lista');
      fireEvent.click(await screen.findByText('EJ-NC-1'));
      await waitFor(() => expect(tarjeta()).toBeNull());
      fireEvent.click(document.querySelector('.drawer-overlay'));
      await paso('Aquí queda registrada');
    });
  });

  describe('Caja y Cortes', () => {
    it('con la apertura a medias la ayuda no la borra: pide terminarla', async () => {
      const pushToast = await empezar('cash');
      fireEvent.click(await within(await paso('Cómo van tus cajas')).findByRole('button', { name: 'Omitir' }));
      await waitFor(() => expect(tarjeta()).toBeNull());
      fireEvent.click(document.querySelector('[data-tour="cash-open"]'));
      fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
      expect(pushToast).toHaveBeenCalledWith('Termina o cierra lo que tienes abierto antes de ver el recorrido.');
      expect(document.querySelector('.tour')).toBeNull();
      expect(document.querySelector('[data-tour="cash-fund"]')).not.toBeNull();
    });

    it('el turno se abre con el fondo que puso y el corte dice cuánto faltó', async () => {
      await empezar('cash');
      await hasta('cash', 'abrir');
      fireEvent.click(document.querySelector('[data-tour="cash-open"]'));
      await paso('Elige la caja y el fondo');
      fireEvent.focus(screen.getByRole('combobox', { name: 'Caja' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: /C1 — Práctica/ }));
      fireEvent.change(document.querySelector('[data-tour="cash-fund"] input[type="number"]'), { target: { value: '300' } });
      await waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
      siguiente();
      await paso('Empieza el turno');
      fireEvent.click(document.querySelector('[data-tour="cash-start"]'));
      await paso('Tu turno, en vivo');
      expect(screen.queryByRole('button', { name: 'Anterior' })).not.toBeInTheDocument();   // el turno ya se abrió
      // Al tocarlo sale el detalle, y el recorrido espera.
      fireEvent.click(document.querySelector('[data-tour="cash-shift"]'));
      expect(await screen.findByText('EJ-105')).toBeInTheDocument();
      expect(screen.getByText('Q 625.00')).toBeInTheDocument();   // 300 de fondo + 325 en efectivo
      await waitFor(() => expect(tarjeta()).toBeNull());
      fireEvent.click(document.querySelector('.drawer-overlay'));
      await paso('Tu turno, en vivo');
      siguiente();
      await paso('Cierra al terminar');
      fireEvent.click(document.querySelector('[data-tour="cash-close"]'));
      await paso('Cuenta el efectivo');
      fireEvent.change(screen.getByLabelText(/Efectivo contado/), { target: { value: '615' } });
      expect(screen.getByText(/Faltante/)).toBeInTheDocument();
      siguiente();
      await paso('Guarda el corte');
      fireEvent.click(document.querySelector('[data-tour="cash-confirm"]'));
      await paso('Todos tus cortes');
      expect(await screen.findByText('Q -10.00')).toBeInTheDocument();
      expect(escrituras()).toEqual([]);
    });
  });
});
