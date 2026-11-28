import { describe, expect, it } from 'vitest';
import { archivoTicket, cantidad, correoValido, estilosDelTicket, nombreTipo } from './saleTicket.js';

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
});
