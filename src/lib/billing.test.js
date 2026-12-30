import { describe, expect, it } from 'vitest';
import {
  avisoFel, certificadosEl, diaDte, estadoFel, felDeTicket, filtrarVentas, indicadores, bloqueLibro, libroDeVentas, mesesConDte, unirVentasYFel,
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
    expect(rows[2].pay).toBe('credito');
  });

  it('estado FEL de los nombres que usa el backend', () => {
    expect(estadoFel(null)).toBe('none');
    expect(estadoFel({ status: 'autorizado' })).toBe('certified');
    expect(estadoFel({ status: 'anulado' })).toBe('annulled');
    expect(estadoFel({ status: 'pendiente' })).toBe('pending');
    expect(estadoFel({ status: 'rechazado' })).toBe('rejected');
    expect(estadoFel({ status: 'descartado' })).toBe('discarded');
    expect(estadoFel({ status: 'lo-que-venga' })).toBe('other');
  });

  it('filtra por estado, FEL, pago, sucursal y búsqueda', () => {
    expect(filtrarVentas(rows, { estado: 'vigentes' }).map((r) => r.saleId)).toEqual([1, 2]);
    expect(filtrarVentas(rows, { estado: 'anuladas' }).map((r) => r.saleId)).toEqual([3]);
    expect(filtrarVentas(rows, { fel: 'sin' }).map((r) => r.saleId)).toEqual([2]);
    expect(filtrarVentas(rows, { fel: 'con' }).map((r) => r.saleId)).toEqual([1, 3]);
    expect(filtrarVentas(rows, { pago: 'tarjeta' }).map((r) => r.saleId)).toEqual([2]);
    expect(filtrarVentas(rows, { pago: 'credito' }).map((r) => r.saleId)).toEqual([3]);
    // El POS guarda «Efectivo» y otros «efectivo»: es la misma forma de pago.
    expect(unirVentasYFel([{ id: 4, paymentMethod: 'Efectivo' }, { id: 5, paymentMethod: 'efectivo' }]).map((r) => r.pay)).toEqual(['efectivo', 'efectivo']);
    expect(filtrarVentas(rows, { sucursal: 'Central' }).map((r) => r.saleId)).toEqual([1]);
    expect(filtrarVentas(rows, { search: 'abc-uu' }).map((r) => r.saleId)).toEqual([1]);
  });

  it('certificada se llama como la SAT, y se encuentra también por el correlativo', () => {
    const l = unirVentasYFel([{ ...SALES[0], fiscalNumber: '17629DA1-798639410' }, SALES[1]], []);
    expect(l.map((r) => [r.id, r.interno])).toEqual([['17629DA1-798639410', 'FAC-1'], ['FAC-2', null]]);
    for (const search of ['798639410', '17629da1', 'fac-1']) expect(filtrarVentas(l, { search }).map((r) => r.saleId), search).toEqual([1]);
  });

  it('las que la SAT no ha autorizado no pasan por certificadas ni por «sin FEL»', () => {
    const l = unirVentasYFel(SALES.slice(0, 2), [{ id: 20, saleId: 1, status: 'pendiente' }, { id: 21, saleId: 2, status: 'rechazado' }]);
    expect(filtrarVentas(l, { fel: 'por' }).map((r) => r.saleId)).toEqual([1, 2]);
    expect(filtrarVentas(l, { fel: 'con' })).toEqual([]);
    expect(filtrarVentas(l, { fel: 'sin' })).toEqual([]);
    expect(indicadores(l)).toMatchObject({ conFel: 0, sinFel: 0, porCertificar: 2, rechazadas: 1 });
    expect(libroDeVentas([{ id: 20, status: 'pendiente', issuedAt: '2026-11-28T10:00:00Z' }])).toEqual([]);
  });

  it('una factura simulada se distingue cuando la empresa ya certifica', () => {
    const docs = [{ id: 1, saleId: 1, status: 'autorizado', mode: 'simulado' }, { id: 2, saleId: 2, status: 'autorizado', mode: 'pruebas' }];
    expect(unirVentasYFel(SALES.slice(0, 2), docs, 'pruebas').map((r) => r.simulada)).toEqual([true, false]);
    expect(unirVentasYFel(SALES.slice(0, 2), docs, 'simulado').map((r) => r.simulada)).toEqual([false, false]);
  });

  it('enviar no es certificar: se dice cómo quedó', () => {
    const t = (_, d) => d;
    expect(avisoFel({ status: 'autorizado' }, t)).toMatchObject({ tono: 'success', listo: true });
    expect(avisoFel({}, t).tono).toBe('success');   // un ERP anterior no lo dice
    expect(avisoFel({ status: 'pendiente' }, t)).toMatchObject({ tono: '', listo: true });
    expect(avisoFel({ status: 'rechazado', lastError: 'NIT inactivo.' }, t)).toEqual({ tono: 'danger', listo: false, texto: 'La SAT no la aceptó: NIT inactivo.' });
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

  it('libro de ventas: autorizados del mes', () => {
    const docs = [...FEL, { id: 12, status: 'autorizado', dteType: 'NCRE', issuedAt: '2026-11-28T12:00:00Z' }];
    expect(libroDeVentas(docs, '2026-11').map((d) => d.id)).toEqual([9, 10, 12]);
    expect(libroDeVentas(docs, '2026-10')).toEqual([]);
    expect(mesesConDte(docs)).toEqual(['2026-11']);
  });

  it('lo emitido de noche cuenta en el día y el mes de aquí, no en los de UTC', () => {
    // 30 de noviembre a las 20:00 de aquí: en Guatemala ya es diciembre en UTC.
    const noche = new Date(2026, 10, 30, 20, 0, 0).toISOString();
    const manana = new Date(2026, 11, 1, 9, 0, 0).toISOString();
    const docs = [
      { id: 1, status: 'autorizado', issuedAt: noche, certifiedAt: noche, total: 10 },
      { id: 2, status: 'autorizado', issuedAt: manana, certifiedAt: manana, total: 20 },
      { id: 3, status: 'autorizado', certifiedAt: null },
    ];
    expect(diaDte(docs[0])).toBe('2026-11-30');
    expect(libroDeVentas(docs, '2026-11').map((d) => d.id)).toEqual([1]);
    expect(libroDeVentas(docs, '2026-12').map((d) => d.id)).toEqual([2]);
    expect(mesesConDte(docs)).toEqual(['2026-12', '2026-11']);
    expect(bloqueLibro(libroDeVentas(docs, '2026-11'), (_k, d) => d).filas[0].slice(0, 3)).toEqual([1, '2026-11-30', 'FACT']);
    expect(certificadosEl(docs, '2026-11-30')).toBe(1);
    expect(certificadosEl(docs, '2026-12-01')).toBe(1);
    expect(diaDte(docs[2])).toBe('');
  });

  it('el libro exportado trae encabezado, filas y totales', () => {
    const { cabeceras, filas, totales } = bloqueLibro(libroDeVentas(FEL, '2026-11'), (_k, d) => d);
    expect(cabeceras).toContain('UUID');
    expect(filas).toHaveLength(2);
    for (const f of [...filas, totales]) expect(f).toHaveLength(cabeceras.length);
    expect(totales).toContain('TOTALES');
  });
});

describe('felDeTicket', () => {
  it('traduce el estado del último DTE del ticket', () => {
    expect(felDeTicket('autorizado').felState).toBe('certified');
    expect(felDeTicket('anulado').felState).toBe('annulled');
    expect(felDeTicket('error')).toEqual({ fel: { status: 'error' }, felState: 'other' });
  });

  it('sin DTE es «none»; si el ERP no lo dice, null', () => {
    expect(felDeTicket('none')).toEqual({ fel: null, felState: 'none' });
    expect(felDeTicket(undefined)).toBeNull();
  });

  it('una nota de crédito resta y no cuenta como venta', () => {
    const conNota = unirVentasYFel([...SALES,
      { id: 4, docNumber: 'NCR-1', docType: 'NCRE', clientName: 'Ana', paymentMethod: 'efectivo', total: 56, tax: 6, status: 'paid', saleDate: '2026-11-29T10:00:00Z' },
    ], FEL);
    expect(conNota[3]).toMatchObject({ nota: true, total: -56, tax: -6 });
    expect(indicadores(conNota)).toMatchObject({ facturado: 112, iva: 12, vigentes: 2, notas: 1, documentos: 3, total: 4 });
  });

  it('el libro de ventas resta las notas de crédito, también al exportarlo', () => {
    const nota = { id: 12, status: 'autorizado', dteType: 'NCRE', series: 'A', number: '112', taxableAmount: 50, exemptAmount: 0, tax: 6, total: 56, issuedAt: '2026-11-29T10:00:00Z' };
    const libro = libroDeVentas([FEL[0], nota], '2026-11');
    expect(libro.map((d) => d.total)).toEqual([112, -56]);
    const { filas, totales } = bloqueLibro(libro, (_k, d) => d);
    expect(filas[1].slice(8)).toEqual([-50, 0, -6, -56]);
    expect(totales.slice(7)).toEqual(['TOTALES', 50, 0, 6, 56]);
  });
});
