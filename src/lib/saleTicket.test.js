import { describe, expect, it } from 'vitest';
import { archivoTicket, cantidad, correoValido, desglosePagos, estilosDelTicket, huboEfectivo, nombreTipo } from './saleTicket.js';

describe('ticket de venta', () => {
  it('nombra el documento como el backend', () => {
    expect(nombreTipo('FACT')).toBe('FACTURA');
    expect(nombreTipo('ncre')).toBe('NOTA DE CRÉDITO');
    expect(nombreTipo(null)).toBe('VENTA');
  });

  it('el archivo lleva el número del documento, sin caracteres raros', () => {
    expect(archivoTicket({ docNumber: 'FAC-000123' })).toBe('Ticket-FAC-000123.pdf');
    expect(archivoTicket({ docNumber: 'A/1 2' })).toBe('Ticket-A_1_2.pdf');
    expect(archivoTicket({ saleId: 7 })).toBe('Ticket-venta-7.pdf');
  });

  it('cantidades sin ceros de relleno', () => {
    expect(cantidad('2.000')).toBe('2');
    expect(cantidad(1.5)).toBe('1.5');
  });

  it('valida el correo antes de enviar', () => {
    expect(correoValido('juan@correo.com')).toBe(true);
    expect(correoValido(' juan@correo.com ')).toBe(true);
    expect(correoValido('juan@correo')).toBe(false);
    expect(correoValido('')).toBe(false);
  });

  it('toma solo las reglas del ticket y salta las hojas que no se pueden leer', () => {
    const doc = { styleSheets: [
      { cssRules: [{ selectorText: '.ticket .row', cssText: '.ticket .row { display: flex; }' }, { selectorText: '.btn', cssText: '.btn {}' }] },
      { get cssRules() { throw new Error('otro origen'); } },
    ] };
    expect(estilosDelTicket(doc)).toBe('.ticket .row { display: flex; }');
  });

  it('detalla el pago dividido y una sola forma solo con referencia', () => {
    const mixto = { paymentMethod: 'mixto', payments: [{ method: 'efectivo', amount: 100 }, { method: 'tarjeta', amount: 85, reference: '4455' }] };
    expect(desglosePagos(mixto)).toHaveLength(2);
    expect(desglosePagos({ paymentMethod: 'tarjeta', payments: [{ method: 'tarjeta', amount: 185 }] })).toEqual([]);
    expect(desglosePagos({ paymentMethod: 'tarjeta', payments: [{ method: 'tarjeta', amount: 185, reference: 'A1' }] })).toHaveLength(1);
    expect(desglosePagos({ ...mixto, credit: true })).toEqual([]);
    expect(desglosePagos({ paymentMethod: 'Efectivo' })).toEqual([]);
  });

  it('sabe si hubo efectivo, con o sin formas de pago guardadas', () => {
    expect(huboEfectivo({ paymentMethod: 'Efectivo' })).toBe(true);
    expect(huboEfectivo({ paymentMethod: 'mixto', payments: [{ method: 'efectivo' }, { method: 'tarjeta' }] })).toBe(true);
    expect(huboEfectivo({ paymentMethod: 'tarjeta', payments: [{ method: 'tarjeta' }] })).toBe(false);
    expect(huboEfectivo({ paymentMethod: 'efectivo', credit: true })).toBe(false);
  });
});
