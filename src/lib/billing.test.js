import { describe, expect, it } from 'vitest';
import {
  estadoFel, filtrarVentas, indicadores, libroCsv, libroDeVentas, mesesConDte, unirVentasYFel,
} from './billing.js';

const SALES = [
  { id: 1, docNumber: 'FAC-1', clientName: 'Ana', paymentMethod: 'efectivo', total: 112, tax: 12, status: 'paid', branchName: 'Central', saleDate: '2026-11-28T10:00:00Z' },
  { id: 2, docNumber: 'FAC-2', clientName: null, paymentMethod: 'tarjeta', total: 56, tax: 6, status: 'paid', branchName: 'Norte', saleDate: '2026-11-28T11:00:00Z' },
  { id: 3, docNumber: 'FAC-3', clientName: 'Luis', credit: true, total: 224, tax: 24, status: 'cancelled', voidReason: 'Precio mal', saleDate: '2026-11-27T09:00:00Z' },
];
const FEL = [
  { id: 10, saleId: 1, status: 'autorizado', uuid: 'abc-uuid', number: '111', series: 'A', dteType: 'FACT', receptorName: 'Ana', receptorNit: '123', taxableAmount: 100, tax: 12, total: 112, issuedAt: '2026-11-28T10:00:00Z', certifiedAt: '2026-11-28T10:00:01Z' },
  { id: 9, saleId: 3, status: 'autorizado', number: '099', series: 'A', issuedAt: '2026-11-27T09:00:00Z' },
  { id: 11, saleId: 3, status: 'anulado', number: '100', series: 'A', issuedAt: '2026-11-27T09:00:00Z' },
];

describe('facturación unificada', () => {
  const rows = unirVentasYFel(SALES, FEL);

  it('cada venta trae su DTE (el más reciente) y su flag', () => {
    expect(rows[0].felState).toBe('certified');
    expect(rows[0].nit).toBe('123');
    expect(rows[1].felState).toBe('none');
    expect(rows[1].client).toBe('Consumidor final');
    expect(rows[1].nit).toBe('CF');
    expect(rows[2].felState).toBe('annulled');     // el 11 gana al 9
    expect(rows[2].cancelled).toBe(true);
    expect(rows[2].pay).toBe('crédito');
  });

  it('estado FEL de los nombres que usa el backend', () => {
    expect(estadoFel(null)).toBe('none');
    expect(estadoFel({ status: 'autorizado' })).toBe('certified');
    expect(estadoFel({ status: 'anulado' })).toBe('annulled');
    expect(estadoFel({ status: 'rechazado' })).toBe('other');
  });

  it('filtra por estado, FEL, pago, sucursal y búsqueda', () => {
    expect(filtrarVentas(rows, { estado: 'vigentes' }).map((r) => r.saleId)).toEqual([1, 2]);
    expect(filtrarVentas(rows, { estado: 'anuladas' }).map((r) => r.saleId)).toEqual([3]);
    expect(filtrarVentas(rows, { fel: 'sin' }).map((r) => r.saleId)).toEqual([2]);
    expect(filtrarVentas(rows, { fel: 'con' }).map((r) => r.saleId)).toEqual([1, 3]);
    expect(filtrarVentas(rows, { pago: 'tarjeta' }).map((r) => r.saleId)).toEqual([2]);
    expect(filtrarVentas(rows, { sucursal: 'Central' }).map((r) => r.saleId)).toEqual([1]);
    expect(filtrarVentas(rows, { search: 'abc-uu' }).map((r) => r.saleId)).toEqual([1]);
  });

  it('solo las vigentes suman al facturado', () => {
    const k = indicadores(rows);
    expect(k.facturado).toBe(168);
    expect(k.iva).toBe(18);
    expect(k.vigentes).toBe(2);
    expect(k.conFel).toBe(1);
    expect(k.sinFel).toBe(1);
    expect(k.anuladas).toBe(1);
    expect(k.montoAnulado).toBe(224);
  });

  it('libro de ventas: autorizados del mes, sin notas de crédito', () => {
    const docs = [...FEL, { id: 12, status: 'autorizado', dteType: 'NCRE', issuedAt: '2026-11-28T12:00:00Z' }];
    expect(libroDeVentas(docs, '2026-11').map((d) => d.id)).toEqual([9, 10]);
    expect(libroDeVentas(docs, '2026-10')).toEqual([]);
    expect(mesesConDte(docs)).toEqual(['2026-11']);
  });

  it('el CSV del libro trae encabezado, filas y totales', () => {
    const csv = libroCsv(libroDeVentas(FEL, '2026-11'));
    const lineas = csv.replace('﻿', '').split('\n');
    expect(lineas[0]).toContain('UUID');
    expect(lineas).toHaveLength(4);
    expect(lineas[3]).toContain('TOTALES');
  });
});
