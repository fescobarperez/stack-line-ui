import { describe, expect, it } from 'vitest';
import { mapPromo } from '../hooks/useMarketing.js';
import { aFormulario, aGuardar, faltaEnPromocion } from './promociones.js';

const forma = (mas) => ({
  id: 5, name: 'Prueba', type: 'pct_desc', value: '10', status: 'active', category: '', product: '', productos: [], clientType: 'Todos', branches: 'Todas',
  dias: [0, 1, 2, 3, 4, 5, 6], horaInicio: '', horaFin: '', minCompra: '', nxm_n: '2', nxm_m: '1', dateStart: '2026-12-01', dateEnd: '2026-12-31', desc: '', ...mas,
});

describe('lo que se guarda de una promoción', () => {
  it('ir y volver no cambia nada, sea del tipo que sea', () => {
    const base = { name: 'Una', status: 'active', clientType: 'Mayorista', branches: 'Norte', days: '4,5', horaInicio: '08:00', horaFin: '12:00',
      dateStart: '2026-12-01', dateEnd: '2026-12-31', description: 'nota', category: null, product: null, value: null, minCompra: null, nxmN: null, nxmM: null };
    for (const mas of [
      { promoType: 'pct_desc', value: 10, category: 'Hogar' }, { promoType: 'monto_fijo', value: 25, product: 'Mesa' },
      { promoType: 'nxm', nxmN: 3, nxmM: 2, category: 'Hogar' }, { promoType: 'precio_esp', value: 32, product: 'Mesa' },
      { promoType: 'combo', value: 15, product: 'Mesa, Silla' }, { promoType: 'min_compra', value: 50, minCompra: 500 },
    ]) {
      const guardada = { ...base, ...mas };
      expect(aGuardar(aFormulario(mapPromo({ id: 1, ...guardada })))).toEqual(guardada);
    }
  });

  it('manda solo lo que el tipo usa: el mínimo o el 2x1 de otro intento no se quedan', () => {
    expect(aGuardar(forma({ minCompra: '500' }))).toMatchObject({ value: 10, minCompra: null, nxmN: null, nxmM: null });
    expect(aGuardar(forma({ type: 'nxm', category: 'Hogar' }))).toMatchObject({ value: null, nxmN: 2, nxmM: 1, category: 'Hogar' });
    expect(aGuardar(forma({ type: 'precio_esp', category: 'Hogar', product: ' Mesa ' }))).toMatchObject({ category: null, product: 'Mesa' });
    expect(aGuardar(forma({ category: 'Hogar', product: 'Mesa' }))).toMatchObject({ category: null, product: 'Mesa' });
    expect(aGuardar(forma({ dias: [6, 0] })).days).toBe('0,6');
  });

  it('programada y vencida se guardan activas: lo demás lo dice la fecha', () => {
    expect(['active', 'scheduled', 'expired', 'paused'].map((status) => aGuardar(forma({ status })).status)).toEqual(['active', 'active', 'active', 'paused']);
  });
});

describe('lo que le falta a una promoción', () => {
  const falta = (mas, paso) => faltaEnPromocion(forma(mas), paso)?.mensaje[0].split('.')[1] ?? null;

  it('una completa no tiene nada pendiente', () => {
    for (const mas of [{}, { type: 'nxm', nxm_n: '3', nxm_m: '2', category: 'Hogar', value: '' }, { type: 'combo', productos: ['Mesa', 'Silla'] },
      { type: 'precio_esp', product: 'Mesa' }, { type: 'min_compra', minCompra: '500' }, { horaInicio: '08:00', horaFin: '12:00' }, { dateStart: '', dateEnd: '' }]) expect(falta(mas)).toBeNull();
  });

  it('dice qué corregir y en qué paso', () => {
    expect(falta({ name: ' ' })).toBe('ingresaElNombreDeLaPromocion');
    for (const [n, m] of [['2', '2'], ['2', '3'], ['3', '0'], ['', '1'], ['2.5', '1']]) expect(falta({ type: 'nxm', nxm_n: n, nxm_m: m, category: 'Hogar' })).toBe('nxmInvalid');
    expect(falta({ value: '120' })).toBe('pctInvalid');
    expect(falta({ type: 'monto_fijo', value: '' })).toBe('amountInvalid');
    expect(falta({ type: 'min_compra' })).toBe('minInvalid');
    expect(falta({ type: 'precio_esp', category: 'Hogar' })).toBe('productNeeded');
    expect(falta({ type: 'combo', productos: ['Mesa'] })).toBe('comboNeeded');
    expect(faltaEnPromocion(forma({ type: 'nxm' }))).toMatchObject({ paso: 2, mensaje: ['promotions.nxmScopeNeeded', expect.any(String)] });
    expect(falta({ dateEnd: '2026-11-30' })).toBe('datesInvalid');
    expect(falta({ horaInicio: '08:00' })).toBe('hoursIncomplete');
    expect(falta({ horaInicio: '12:00', horaFin: '08:00' })).toBe('hoursInvalid');
    expect(faltaEnPromocion(forma({ dias: [] }))).toMatchObject({ paso: 3, mensaje: ['promotions.daysNeeded', expect.any(String)] });
  });

  it('una nueva no puede haber terminado ya; a una vencida sí se le puede cambiar el nombre', () => {
    const vencida = { dateStart: '2020-01-01', dateEnd: '2020-01-31' };
    expect(falta({ ...vencida, id: undefined })).toBe('endPassed');
    expect(falta(vencida)).toBeNull();
  });

  it('en cada paso solo mira lo de ese paso', () => {
    expect(falta({ name: '', dias: [] }, 2)).toBeNull();
    expect(falta({ name: '', dias: [] }, 3)).toBe('daysNeeded');
  });
});
