import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import es from './locales/es/translation.json';

// Toda llamada t('clave', 'Texto') debe tener su clave en es (y por
// translations.test.js, también en en): si falta, la pantalla en inglés
// muestra el texto en español.
function archivos(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return archivos(p);
    return /\.jsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}
const get = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
// Las claves con conteo se guardan como clave_one / clave_other.
const existe = (k) => typeof get(es, k) === 'string' || typeof get(es, `${k}_other`) === 'string';

const fuentes = archivos(join(__dirname, '..')).map((f) => [f, readFileSync(f, 'utf8')]);
const espacios = new Set(Object.keys(es));

describe('claves de i18n', () => {
  it('cada t() usado en el código existe en las traducciones', () => {
    const faltan = [];
    for (const [f, codigo] of fuentes) {
      for (const [, k] of codigo.matchAll(/(?<![\w$])(?:i18n\.)?t\(\s*'([\w.-]+)'/g)) {
        if (!existe(k)) faltan.push(`${k} (${f})`);
      }
    }
    expect(faltan).toEqual([]);
  });

  it('cada par [clave, texto] que se traduce al pintar existe en las traducciones', () => {
    const faltan = [];
    for (const [f, codigo] of fuentes) {
      for (const [, k] of codigo.matchAll(/\[\s*'([a-zA-Z]\w*(?:\.[\w-]+)+)',\s*'/g)) {
        if (espacios.has(k.split('.')[0]) && !existe(k)) faltan.push(`${k} (${f})`);
      }
    }
    expect(faltan).toEqual([]);
  });
});
