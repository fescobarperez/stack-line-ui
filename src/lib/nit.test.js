import { describe, expect, it } from 'vitest';
import { cuiValido, digitoVerificador, esConsumidorFinal, identificacionValida, nitValido, normalizarNit, pareceNit, pareceNumero } from './nit.js';

// Mismos casos que NitGuatemalaTest del backend: los dos deben coincidir.
describe('NIT guatemalteco', () => {
  it('acepta NITs con el verificador correcto', () => {
    expect(nitValido('44653948')).toBe(true);
    expect(nitValido('576937-K')).toBe(true);
    expect(nitValido('576937k')).toBe(true);
    expect(nitValido('1234567-9')).toBe(true);
    expect(nitValido(' 4465 394-8 ')).toBe(true);
  });

  it('rechaza un verificador que no cuadra o algo sin forma de NIT', () => {
    expect(nitValido('1234567-8')).toBe(false);
    expect(nitValido('44653947')).toBe(false);
    expect(nitValido('CF')).toBe(false);
    expect(nitValido('')).toBe(false);
    expect(nitValido(null)).toBe(false);
    expect(nitValido('Juan Pérez')).toBe(false);
  });

  it('el verificador 10 se escribe K', () => {
    expect(digitoVerificador('576937')).toBe('K');
    expect(digitoVerificador('4465394')).toBe('8');
  });

  it('normaliza el consumidor final y los separadores', () => {
    expect(esConsumidorFinal('c/f')).toBe(true);
    expect(esConsumidorFinal('C.F.')).toBe(true);
    expect(normalizarNit(' 4465394-8 ')).toBe('44653948');
  });

  it('un nombre nunca parece NIT', () => {
    expect(pareceNit('Juan')).toBe(false);
    expect(pareceNit('576937-K')).toBe(true);
    expect(pareceNit('5769')).toBe(false);
  });

  it('reconoce un CUI de 13 dígitos con su propio verificador', () => {
    expect(cuiValido('1234567890101')).toBe(true);
    expect(cuiValido('1234 56789 0101')).toBe(true);
    expect(cuiValido('1234567880101')).toBe(false);   // verificador
    expect(cuiValido('1234567892301')).toBe(false);   // departamento 23
    expect(cuiValido('1234567890100')).toBe(false);   // municipio 00
    expect(identificacionValida('1234567890101')).toBe(true);
    expect(identificacionValida('C/F')).toBe(true);
    expect(identificacionValida('1234567-8')).toBe(false);
  });

  it('distingue un número de un nombre', () => {
    expect(pareceNumero('9116931-3')).toBe(true);
    expect(pareceNumero('576937k')).toBe(true);
    expect(pareceNumero('Juan 2')).toBe(false);
    expect(pareceNumero('Ana')).toBe(false);
  });
});
