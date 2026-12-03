import { describe, it, expect } from 'vitest';
import {
  agregarPago, cuerpoDePagos, diferencia, efectivoDelPos, efectivoDelTicket, frenosDelPos, frenosDePago, nuevoPago,
  pagoDeVenta, quitarPago, vuelto,
} from './pagoDividido.js';

const pagos = (...p) => p.map(([method, amount, reference = '']) => ({ method, amount, reference }));

describe('pago dividido', () => {
  it('al dividir, la primera conserva el total y la segunda espera su monto', () => {
    const dos = agregarPago([nuevoPago()], 185);
    expect(dos).toEqual(pagos(['efectivo', '185'], ['tarjeta', '']));
    expect(diferencia(dos, 185)).toBe(0);
    expect(frenosDePago(dos, 185)).toEqual([{ key: 'paymentZero' }]);
  });
  it('la otra forma propone lo que falta', () => {
    expect(agregarPago(pagos(['efectivo', '100'], ['tarjeta', '50']), 185)[2]).toEqual({ method: 'tarjeta', amount: '35', reference: '' });
  });
  it('dice cuánto falta o sobra', () => {
    expect(frenosDePago(pagos(['efectivo', '100'], ['tarjeta', '50']), 185)).toEqual([{ key: 'paymentsShort', amount: 35 }]);
    expect(frenosDePago(pagos(['efectivo', '200'], ['tarjeta', '85']), 185)).toEqual([{ key: 'paymentsOver', amount: 100 }]);
  });
  it('al quitar hasta quedar una, esa vuelve a cubrir el total', () => {
    expect(quitarPago(pagos(['efectivo', '100'], ['tarjeta', '85']), 1)).toEqual(pagos(['efectivo', '']));
  });
  it('el cuerpo lleva montos numéricos y referencias limpias', () => {
    expect(cuerpoDePagos(pagos(['efectivo', '100'], ['tarjeta', '85', ' 4455 ']), 185)).toEqual([
      { method: 'efectivo', amount: 100, reference: null }, { method: 'tarjeta', amount: 85, reference: '4455' }]);
  });
  it('vuelto solo si alcanza', () => {
    expect(vuelto(100, '150')).toBe(50);
    expect(vuelto(100, '90')).toBeNull();
  });
});

describe('cobro del POS', () => {
  it('una sola forma sin referencia va como siempre', () => {
    expect(pagoDeVenta([nuevoPago('efectivo')], 185)).toEqual({ paymentMethod: 'Efectivo', payments: null });
    expect(pagoDeVenta([nuevoPago('tarjeta')], 185)).toEqual({ paymentMethod: 'Tarjeta', payments: null });
  });
  it('con autorización se guarda en payments', () => {
    expect(pagoDeVenta(pagos(['transferencia', '', 'TRX-9']), 185)).toEqual({
      paymentMethod: 'transferencia', payments: [{ method: 'transferencia', amount: 185, reference: 'TRX-9' }] });
  });
  it('dividido manda cada forma', () => {
    const p = pagoDeVenta(pagos(['efectivo', '100'], ['tarjeta', '85', '4455']), 185);
    expect(p.payments).toHaveLength(2);
    expect(p.payments[1]).toEqual({ method: 'tarjeta', amount: 85, reference: '4455' });
  });
  it('solo en efectivo hay que indicar lo recibido', () => {
    expect(frenosDelPos([nuevoPago('efectivo')], 185, '')).toEqual([{ key: 'insufficientCash', amount: 185 }]);
    expect(frenosDelPos([nuevoPago('efectivo')], 185, '200')).toEqual([]);
    expect(frenosDelPos([nuevoPago('tarjeta')], 185, '')).toEqual([]);
  });
  it('dividido, lo recibido es opcional pero si se indica debe alcanzar', () => {
    const p = pagos(['efectivo', '100'], ['tarjeta', '85']);
    expect(efectivoDelPos(p, 185)).toBe(100);
    expect(frenosDelPos(p, 185, '')).toEqual([]);
    expect(frenosDelPos(p, 185, '90')).toEqual([{ key: 'insufficientCash', amount: 100 }]);
  });
  it('el ticket lleva lo recibido y el vuelto del efectivo', () => {
    expect(efectivoDelTicket(pagos(['efectivo', '100'], ['tarjeta', '85']), 185, '200')).toEqual({ cashGiven: 200, change: 100 });
    expect(efectivoDelTicket(pagos(['efectivo', '100'], ['tarjeta', '85']), 185, '')).toEqual({ cashGiven: 100, change: 0 });
    expect(efectivoDelTicket([nuevoPago('tarjeta')], 185, '')).toBeNull();
  });
});
