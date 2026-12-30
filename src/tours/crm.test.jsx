import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Clients from '../modules/Clients.jsx';
import CxC from '../modules/CxC.jsx';
import CxP from '../modules/CxP.jsx';
import Loyalty from '../modules/Loyalty.jsx';
import {
  anterior, completo, empezar as empezarEn, escrituras, hasta, lecturas, limpiar, paso, preparar, siguiente, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección CRM, cada uno sobre su pantalla de verdad. */
const PANTALLAS = { clients: Clients, loyalty: Loyalty, cxc: CxC, cxp: CxP };
const empezar = (id) => empezarEn(id, PANTALLAS[id]);
const yaCumplio = () => waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
const marca = (id) => document.querySelector(`[data-tour="${id}"]`);
const escribir = (id, value) => fireEvent.change(marca(id).querySelector('input'), { target: { value } });
/** Elige una opción de la lista que tiene el campo marcado. */
const elegir = async (id, opcion) => {
  fireEvent.focus(within(marca(id)).getByRole('combobox'));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
  fireEvent.click(screen.queryByRole('option', { name: opcion }) ?? document.body);
};

/** Las reglas de puntos de la empresa. */
const bono = { active: false, multiplier: 1 };
const REGLAS = {
  pointsPerQ10: 2, pointValue: 0.05, expiryMonths: 0, earnOnCredit: false,
  tiers: [{ code: 'unico', name: 'Único', minPoints: 0, multiplier: 1 }], bonuses: { weekend: bono, birthday: bono, firstOfMonth: bono },
};

describe('Recorridos de CRM', () => {
  beforeEach(() => preparar((ruta) => (ruta === '/api/loyalty/program' ? REGLAS : undefined)));
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    expect(await completo(id, PANTALLAS[id])).toEqual([]);
  });

  describe('Clientes', () => {
    it('se registra uno con su crédito y se convierte un prospecto tocando la pantalla', async () => {
      await empezar('clients');
      await hasta('clients', 'nuevo');
      tocar('cli-new');
      await paso('¿Quién es?');
      escribir('cli-name', 'Panadería San Juan');
      const nit = screen.getByPlaceholderText('CF');
      fireEvent.change(nit, { target: { value: '1234567-9' } });
      fireEvent.blur(nit);
      await yaCumplio();
      siguiente();
      await paso('¿Le vas a fiar?');
      escribir('cli-credit', '1500');
      expect(document.querySelector('.tour-ask')).not.toBeNull();   // falta el plazo
      escribir('cli-terms', '15');
      await yaCumplio();
      siguiente();
      await paso('¿Le vendes más barato?');
      fireEvent.focus(screen.getByRole('combobox', { name: 'Lista de precios' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: 'Mayorista' }));
      await yaCumplio();
      siguiente();
      await paso('Guárdalo');
      fireEvent.submit(marca('cli-save').closest('form'));
      await paso('Ábrelo');
      fireEvent.click(await screen.findByText('Panadería San Juan'));
      await paso('Todo lo de ese cliente');
      expect(marca('cli-card')).toHaveTextContent('Q 1,500.00');
      expect(marca('cli-card')).toHaveTextContent('Plazo: 15 días');
      expect(marca('cli-card')).toHaveTextContent('Lista de precios' + 'Mayorista');
      siguiente();
      await paso('Quién te debe');
      expect(marca('cli-owing')).toHaveTextContent('Ferretería La Llave');
      expect(marca('cli-owing')).toHaveTextContent('92%');
      expect(marca('cli-owing')).not.toHaveTextContent('Panadería San Juan');
      siguiente();
      await paso('Quién quiere comprarte');
      fireEvent.click(await screen.findByText('Ana Morales'));
      await paso('Conviértelo en cliente');
      tocar('cli-convert');
      await paso('Sus datos ya vienen puestos');
      expect(marca('cli-name').querySelector('input').value).toBe('Restaurante El Patio');
      expect(marca('cli-form').querySelector('textarea').value).toContain('Contacto: Ana Morales');
      fireEvent.submit(marca('cli-save').closest('form'));
      await paso('¡Listo, ya conoces a tus clientes!');
      expect(escrituras().map((e) => e.ruta)).toEqual(['/api/me/tours/clients']);
      expect(lecturas('/api/fel/receptor')).toEqual([]);   // cada consulta a la SAT la cobra el certificador
    });

    it('sin nombre no se puede seguir, y «Anterior» cierra lo que se había abierto', async () => {
      await empezar('clients');
      await hasta('clients', 'credito');
      anterior();
      await paso('¿Quién es?');
      escribir('cli-name', '');
      await waitFor(() => expect(document.querySelector('.tour-ask')).not.toBeNull());
      anterior();
      await paso('Registra un cliente');
      expect(document.querySelector('.modal-backdrop')).toBeNull();
    });
  });

  describe('Fidelización', () => {
    it('se inscribe a quien no era miembro y se le corrige el saldo', async () => {
      await empezar('loyalty');
      await hasta('loyalty', 'cliente');
      fireEvent.focus(within(marca('loy-client')).getByRole('combobox'));
      await screen.findByRole('option', { name: /Comedor La Esquina/ });
      expect(screen.queryByRole('option', { name: /Tienda El Sol/ })).toBeNull();   // ya es miembro
      await elegir('loy-client', /Comedor La Esquina/);
      await yaCumplio();
      siguiente();
      await paso('Inscríbelo');
      tocar('loy-enroll');
      await paso('Abre a un miembro');
      fireEvent.click(await screen.findByText('Comedor La Esquina'));
      await paso('Sus puntos');
      expect(marca('loy-card')).toHaveTextContent('0 pts');
      siguiente();
      await paso('Corrige su saldo');
      tocar('loy-adjust');
      await paso('¿Cuántos y por qué?');
      escribir('loy-points', '-20');
      expect(document.querySelector('.tour-ask')).not.toBeNull();   // no puede quedar bajo cero
      escribir('loy-points', '30');
      await yaCumplio();
      siguiente();
      await paso('Aplícalo');
      tocar('loy-apply');
      await paso('Todo queda anotado');
      expect(marca('loy-moves').querySelector('tbody tr')).toHaveTextContent(/Comedor La Esquina.*\+30/);
      expect(escrituras()).toEqual([]);
    });

    it('con las reglas a medio cambiar no empieza', async () => {
      const pushToast = await empezar('loyalty');
      fireEvent.click(await screen.findByRole('button', { name: 'Omitir' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Configuración' }));
      fireEvent.change(await screen.findByLabelText('Puntos por cada Q10 gastados'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
      expect(pushToast).toHaveBeenCalledWith('Termina o cierra lo que tienes abierto antes de ver el recorrido.');
      expect(screen.getByLabelText('Puntos por cada Q10 gastados').value).toBe('3');
    });
  });

  describe('Cuentas por Cobrar', () => {
    it('un cobro parcial por transferencia baja el saldo, y su recibo se imprime sin avisarle al servidor', async () => {
      await empezar('cxc');
      await hasta('cxc', 'cobrar');
      const fila = (doc) => screen.getByText(doc).closest('tr');
      fireEvent.click(within(fila('EJ-187')).getByRole('button', { name: 'Cobrar' }));
      await paso('¿Cuánto te pagó?');
      escribir('cxc-amount', '480');
      await yaCumplio();
      siguiente();
      await paso('¿Cómo te pagó?');
      await elegir('cxc-method', 'Transferencia');
      expect(await screen.findByText('Cuenta bancaria *')).toBeInTheDocument();
      siguiente();
      await paso('Regístralo');
      tocar('cxc-save');
      await paso('Lo que falta');
      await waitFor(() => expect(fila('EJ-187')).toHaveTextContent('Q 1,000.00'));   // 1,480 menos 480
      siguiente();
      await paso('Dale su recibo');
      const recibo = marca('cxc-payments').querySelector('tbody tr');
      expect(recibo).toHaveTextContent(/EJ-REC-3.*Q 480.00/);
      const papel = { document: { write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(papel);
      fireEvent.click(within(recibo).getByRole('button', { name: 'Imprimir recibo' }));
      await waitFor(() => expect(papel.document.close).toHaveBeenCalled());
      expect(escrituras()).toEqual([]);
    });
  });

  describe('Cuentas por Pagar', () => {
    it('elegir la orden llena proveedor y total, y el pago dice de qué factura es', async () => {
      await empezar('cxp');
      await hasta('cxp', 'proveedor');
      fireEvent.focus(screen.getByRole('combobox', { name: 'Orden de compra (si aplica)' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: /EJ-OC-1/ }));
      fireEvent.click(screen.queryByRole('option', { name: /EJ-OC-1/ }) ?? document.body);
      escribir('cxp-number', 'A-55');
      await yaCumplio();
      siguiente();
      await paso('¿Cuánto es y cuándo vence?');
      expect(document.getElementById('factura-total').value).toBe('1680.00');   // 1,500 más IVA
      siguiente();
      await paso('Regístrala');
      tocar('cxp-save');
      await paso('Paga una');
      const mia = (await screen.findByText('A-55')).closest('tr');
      expect(mia).toHaveTextContent('Distribuidora Maya');
      fireEvent.click(within(mia).getByRole('button', { name: 'Pagar' }));
      await paso('¿Cuánto y de dónde sale?');
      escribir('cxp-payment', '99999');
      await waitFor(() => expect(document.querySelector('.tour-ask')).not.toBeNull());   // más de lo que se debe
      escribir('cxp-payment', '680');
      await yaCumplio();
      siguiente();
      await paso('Registra el pago');
      tocar('cxp-pay');
      await paso('Lo que ya pagaste');
      expect(marca('cxp-payments').querySelector('tbody tr')).toHaveTextContent(/Distribuidora Maya.*A-55.*Q 680.00/);
      expect(escrituras()).toEqual([]);
    });
  });
});
