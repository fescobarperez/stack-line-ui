import { describe, expect, it } from 'vitest';
import { estadoDe } from './estados.js';
import es from '../i18n/locales/es/translation.json';
import en from '../i18n/locales/en/translation.json';

const traduce = (idioma) => (clave) => clave.split('.').reduce((o, p) => o?.[p], idioma);
const enEspanol = traduce(es);
const enIngles = traduce(en);

// Los valores que el ERP guarda de verdad en cada documento.
const DEL_ERP = {
  partida: ['draft', 'posted', 'void'],
  ordenCompra: ['pending', 'partial', 'received', 'cancelled'],
  conciliacion: ['open', 'reconciled'],
  venta: ['paid', 'cancelled'],
  dte: ['autorizado', 'anulado'],
  calidadImportacion: ['complete', 'incomplete', 'partial', 'failed'],
  propuestaImportacion: ['preview', 'approved', 'applied', 'rejected'],
};

describe('estadoDe', () => {
  it('ningún estado del ERP llega a la pantalla como código, en ningún idioma', () => {
    for (const [documento, codigos] of Object.entries(DEL_ERP)) {
      for (const codigo of codigos) {
        for (const t of [enEspanol, enIngles]) {
          const { tone, label } = estadoDe(documento, codigo, t);
          expect(label, `${documento}.${codigo}`).toBeTruthy();
          expect(label, `${documento}.${codigo}`).not.toBe(codigo);
          expect(tone, `${documento}.${codigo}`).toBeTruthy();
        }
      }
    }
  });

  it('una partida anulada se distingue de una registrada', () => {
    expect(estadoDe('partida', 'posted', enEspanol)).toEqual({ tone: 'success', label: 'Registrada' });
    expect(estadoDe('partida', 'void', enEspanol)).toEqual({ tone: 'danger', label: 'Anulada' });
  });

  it('un código nuevo se muestra legible y sin estado no rompe', () => {
    expect(estadoDe('ordenCompra', 'en_transito', enEspanol)).toEqual({ tone: undefined, label: 'En transito' });
    expect(estadoDe('ordenCompra', null, enEspanol)).toEqual({ label: '—' });
  });
});
