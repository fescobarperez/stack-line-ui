import { describe, expect, it } from 'vitest';
import { archivoTicket, cantidad, correoValido, nombreTipo, paraPantalla } from './saleTicket.js';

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
    // Certificada, el de la SAT; los de una simulada son inventados.
    const fel = { series: '17629DA1', number: '798639410', mode: 'pruebas' };
    expect(archivoTicket({ docNumber: 'FAC-000123', fel })).toBe('Ticket-17629DA1-798639410.pdf');
    expect(archivoTicket({ docNumber: 'FAC-000123', fel: { ...fel, mode: 'simulado' } })).toBe('Ticket-FAC-000123.pdf');
    expect(archivoTicket({ docNumber: 'FAC-000123', fel: { mode: 'pruebas', status: 'pendiente' } })).toBe('Ticket-FAC-000123.pdf');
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

  it('en pantalla lleva la letra que ya cargó la aplicación, y si no hay queda igual', () => {
    const html = '<!DOCTYPE html><html><head><style>td{}</style></head><body>$& Q 5</body></html>';
    const letra = '<link rel="stylesheet" href="https://letras.test/css2?family=Roboto&amp;family=IBM+Plex+Mono">';
    const con = new DOMParser().parseFromString(`<head><link rel="stylesheet" href="/otra.css">${letra}</head>`, 'text/html');
    expect(paraPantalla(html, con)).toBe(html.replace('</head>', () => `${letra}</head>`));
    expect(paraPantalla(html, new DOMParser().parseFromString('', 'text/html'))).toBe(html);
  });
});
