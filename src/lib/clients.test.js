import { describe, it, expect } from 'vitest';
import { datosDeCliente, enlaceWhatsApp, fichaDeCliente, fichaDeProspecto, usoDelCredito } from './clients.js';

const t = (_, d, o = {}) => d.replace(/\{\{(\w+)\}\}/g, (_m, k) => o[k]);

describe('ficha del cliente', () => {
  it('guarda las notas, el estado y el nacimiento que se ven en la ficha', () => {
    const ficha = fichaDeCliente({ name: 'Ana', nit: null, notes: null, status: 'blocked', creditLimit: 500, birthDate: '1990-05-17' });
    expect(ficha).toMatchObject({ nit: 'CF', notes: '', creditLimit: '500', status: 'blocked' });
    expect(datosDeCliente({ ...ficha, name: ' Ana ', notes: 'Llamar por la tarde', phone: ' ' })).toEqual({
      name: 'Ana', nit: 'CF', clientType: 'CF', address: null, phone: null, email: null,
      creditLimit: 500, paymentTerms: 0, status: 'blocked', notes: 'Llamar por la tarde', birthDate: '1990-05-17', priceListId: 0,
    });
  });

  it('conserva su lista de precios, y sin elegir ninguna manda 0, que la quita', () => {
    const ficha = fichaDeCliente({ name: 'Ana', priceList: { id: 4, name: 'Mayorista', applies: true } });
    expect(datosDeCliente(ficha).priceListId).toBe(4);
    expect(datosDeCliente({ ...ficha, priceListId: '' }).priceListId).toBe(0);
  });

  it('borrar las notas manda vacío, no nulo', () => {
    expect(datosDeCliente(fichaDeCliente({ name: 'Ana' }))).toMatchObject({ notes: '', birthDate: '' });
  });

  it('un prospecto de empresa se registra con la razón social y deja el contacto en las notas', () => {
    const l = { name: 'Juan Pérez', companyName: 'Hotel Las Flores', phone: '5555-1234', email: null, interest: 'Stackline', message: 'Quiero ver precios' };
    expect(fichaDeProspecto(l, t)).toMatchObject({
      name: 'Hotel Las Flores', phone: '5555-1234', email: '',
      notes: 'Contacto: Juan Pérez\nInterés: Stackline\nQuiero ver precios',
    });
    expect(fichaDeProspecto({ name: 'Ana' }, t)).toMatchObject({ name: 'Ana', notes: '' });
  });

  it('calcula cuánto del límite usaría una venta; sin límite no hay porcentaje', () => {
    expect(usoDelCredito({ creditLimit: 1000, balance: 700 }, 500)).toBe(120);
    expect(usoDelCredito({ creditLimit: 3, balance: 0 }, 1)).toBe(33.333);
    expect(usoDelCredito({ creditLimit: 0, balance: 700 }, 500)).toBeNull();
    expect(usoDelCredito(null, 500)).toBeNull();
  });

  it('arma el enlace de WhatsApp con el código de Guatemala si falta', () => {
    expect(enlaceWhatsApp('5555-1234')).toBe('https://wa.me/50255551234');
    expect(enlaceWhatsApp('+502 5555 1234')).toBe('https://wa.me/50255551234');
    expect(enlaceWhatsApp('123')).toBeNull();
    expect(enlaceWhatsApp(null)).toBeNull();
  });
});
