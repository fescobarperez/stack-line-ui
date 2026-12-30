import { describe, expect, it } from 'vitest';
import {
  cantidadInicial, centavos, frenoDeCantidad, importe, leerCantidad, leerVeces, leerVecesPegadas, mensajeDeCantidad, redondear,
} from './cantidades.js';

const t = (_, texto, datos) => texto.replace(/\{\{(\w+)\}\}/g, (_m, k) => datos[k]);

describe('«Se vende de a»', () => {
  // Los mismos casos de SellStepTest (ERP).
  it.each([[1, 1], [3, 1], [100, 1], [0.5, 0.5], [12.5, 0.5], [0.25, 0.25], [1.75, 0.25], [12.375, 0.125], [0.001, 0.001],
    [24, 12], [0.3, 0.1], [1.1, 0.1], [999999.999, 0.001]])('%s de a %s se vende', (cantidad, paso) => {
    expect(frenoDeCantidad(cantidad, paso)).toBeNull();
  });
  it.each([
    [0.5, 1, 'Martillo se vende por unidad entera'],
    [1.5, 1, 'Martillo se vende por unidad entera'],
    [0.3, 0.5, 'Martillo se vende de 0.5 en 0.5'],
    [12.6, 0.25, 'Martillo se vende de 0.25 en 0.25'],
    [6, 12, 'Martillo se vende de 12 en 12'],
    [0, 1, 'La cantidad de Martillo debe ser mayor que cero'],
    [-2, 1, 'La cantidad de Martillo debe ser mayor que cero'],
    [1.0005, 0.5, 'La cantidad de Martillo admite hasta 3 decimales'],
  ])('%s de a %s no se vende', (cantidad, paso, mensaje) => {
    expect(mensajeDeCantidad(frenoDeCantidad(cantidad, paso), 'Martillo', t)).toBe(mensaje);
  });

  it('al tocar un producto entra uno, o lo menos que se vende', () => {
    expect([1, 0.5, 0.25, 12, 0.3].map(cantidadInicial)).toEqual([1, 1, 1, 12, 0.3]);
  });
});

describe('leer y redondear', () => {
  it('entiende decimales y miles', () => {
    expect(['100', '12.5', '12,5', '.5', '1,250', '1,250.75', '0,250', ' 3 '].map(leerCantidad)).toEqual([100, 12.5, 12.5, 0.5, 1250, 1250.75, 0.25, 3]);
    expect(['', 'abc', '1.2.3', '-1', '1e5', null].map(leerCantidad)).toEqual([null, null, null, null, null, null]);
  });
  it('sumar decimales no deja residuos', () => {
    expect(redondear(0.1 + 0.2)).toBe(0.3);
    expect(redondear(1.005 + 0.25)).toBe(1.255);
  });
  it('el renglón se cobra al centavo como en el ERP', () => {
    expect(importe(3.33, 12.5)).toBe(41.63); // 41.625
    expect(importe(1.01, 0.5)).toBe(0.51); // 0.505
    expect(importe(0.07, 0.333)).toBe(0.02); // 0.02331
    expect(importe(8.35, 1.1)).toBe(9.19); // 9.185
    expect(importe(85, 3)).toBe(255);
    expect(centavos(126.63 * 0.1)).toBe(12.66);
    expect(centavos(1.005)).toBe(1.01);
  });
});

describe('«100 ×»', () => {
  it.each([
    ['100* tornillo', 100, 'tornillo'], ['100*', 100, ''], ['100*7401234567890', 100, '7401234567890'],
    ['100x7401234567890', 100, '7401234567890'], ['100 x 7401234567890', 100, '7401234567890'],
    ['100x tornillo', 100, 'tornillo'], ['100 X tornillo', 100, 'tornillo'], ['100x FER-000120', 100, 'FER-000120'],
    ['0.5*martillo', 0.5, 'martillo'], ['3×FER-000120', 3, 'FER-000120'], ['12.5x cable', 12.5, 'cable'],
    ['100* 1/2 tornillo', 100, '1/2 tornillo'], ['2* 2x4 pino', 2, '2x4 pino'],
  ])('%s', (escrito, veces, texto) => {
    expect(leerVeces(escrito)).toEqual({ veces, texto });
  });
  // La medida se escribe letra por letra: tampoco puede confundirse a medio camino.
  it.each(['2x4', '2x4 pino', '2 x 4 pino', '2 x ', '2x', '1/2 x 3 perno', '8x1 tornillo', '7401234567890', 'FER-000120',
    'tubo pvc 1/2', '7401234567890*', '100x', '100xFER-01', '2xl guante'])('%s no lleva cantidad', (escrito) => {
    expect(leerVeces(escrito)).toEqual({ veces: null, texto: escrito });
  });
  it('pegada al código solo se prueba si como medida no hubo nada', () => {
    expect(leerVecesPegadas('100xFER-01')).toEqual({ veces: 100, texto: 'FER-01' });
    expect(leerVecesPegadas('100 x 4521')).toEqual({ veces: 100, texto: '4521' });
    expect(leerVecesPegadas('tornillo')).toBeNull();
  });
});
