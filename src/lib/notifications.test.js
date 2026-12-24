import { describe, it, expect } from 'vitest';
import { createInstance } from 'i18next';
import es from '../i18n/locales/es/translation.json';
import en from '../i18n/locales/en/translation.json';
import {
  AVISOS, TIPOS, avisoActivo, avisosPorPantalla, cambiarAviso, cuandoFue, notificationModule, podarLeidos, recienLlegados, textoAviso, tipoDe, visibleNotifications,
} from './notifications.js';

const i18n = createInstance();
i18n.init({ resources: { es: { translation: es }, en: { translation: en } }, lng: 'es', fallbackLng: 'es', interpolation: { escapeValue: false } });
const T = { es: i18n.getFixedT('es'), en: i18n.getFixedT('en') };

describe('notificationModule', () => {
  it('toma el módulo de la ruta, sin parámetros ni barra inicial', () => {
    expect(notificationModule('inventory?tab=alertas')).toBe('inventory');
    expect(notificationModule('/cxc')).toBe('cxc');
    expect(notificationModule('purchases/12')).toBe('purchases');
  });
  it('sin ruta no hay módulo', () => {
    expect(notificationModule('')).toBeNull();
    expect(notificationModule(null)).toBeNull();
    expect(notificationModule(undefined)).toBeNull();
  });
});

describe('recienLlegados', () => {
  const de = (type, resto, params) => ({ id: `${type}-${resto}`, type, params });
  const ventas = (dia, count) => de('fel_pending', `${dia}-${count}`, { count });
  const muchos = (type, count) => de(type, `many-2026-12-23-${count}`, { count, many: true });
  const cotizacion = (id) => de('quote_new', id, {});
  const llegan = (antes, ahora) => recienLlegados(antes, ahora).map((n) => n.id);

  it('solo los que no estaban', () => {
    expect(llegan([cotizacion(1)], [cotizacion(1), cotizacion(2)])).toEqual(['quote_new-2']);
    // Se atendió una y entró otra en el mismo minuto: también llegó.
    expect(llegan([cotizacion(1)], [cotizacion(2)])).toEqual(['quote_new-2']);
    expect(llegan([cotizacion(1)], [])).toEqual([]);
  });
  it('una cantidad cuenta si subió, no si bajó', () => {
    expect(llegan([ventas('2026-12-23', 4)], [ventas('2026-12-23', 5)])).toHaveLength(1);
    expect(llegan([], [ventas('2026-12-23', 1)])).toHaveLength(1);
    expect(llegan([ventas('2026-12-23', 4)], [ventas('2026-12-23', 3)])).toEqual([]);
  });
  it('a medianoche no vuelve a llegar lo mismo', () => {
    const caja = (dia) => de('cash_open', `3-${dia}`, {});
    expect(llegan([ventas('2026-12-23', 4), caja('2026-12-23')], [ventas('2026-12-24', 4), caja('2026-12-24')])).toEqual([]);
  });
  it('al pasar de varios a un resumen, y de vuelta, solo cuenta si hay más', () => {
    const cinco = [1, 2, 3, 4, 5].map(cotizacion);
    expect(llegan(cinco, [muchos('quote_new', 6)])).toEqual(['quote_new-many-2026-12-23-6']);
    expect(llegan([muchos('quote_new', 6)], cinco)).toEqual([]);
    // El resumen de proyectos no lleva el tipo de cada uno.
    expect(llegan([muchos('project_cost', 6)], [1, 2, 3, 4, 5].map((id) => de('project_near', id, {})))).toEqual([]);
  });
  it('un proyecto que pasa de cerca a excedido vuelve a avisar', () => {
    expect(llegan([de('project_near', 1, {})], [de('project_over', 1, {})])).toEqual(['project_over-1']);
  });
  it('cada resumen que manda el ERP tiene a sus sueltos en el mismo grupo', () => {
    Object.values(TIPOS).filter((x) => x.group).forEach((x) => expect(TIPOS[x.group].many, x.group).toBeTruthy());
  });
});

describe('visibleNotifications', () => {
  const avisos = [
    { id: 'inv-expired', route: 'inventory?tab=alertas' },
    { id: 'cxc-1', route: 'cxc' },
    { id: 'po-1', route: 'purchases' },
    { id: 'suelto' },
  ];

  it('deja solo los avisos de pantallas que el usuario puede abrir', () => {
    const cajero = (id) => id === 'cxc';
    expect(visibleNotifications(avisos, cajero).map((n) => n.id)).toEqual(['cxc-1', 'suelto']);
  });
  it('con todos los permisos no quita nada', () => {
    expect(visibleNotifications(avisos, () => true)).toHaveLength(4);
  });
  it('sin regla no filtra, y una respuesta rara da lista vacía', () => {
    expect(visibleNotifications(avisos)).toHaveLength(4);
    expect(visibleNotifications(null, () => true)).toEqual([]);
  });
});

describe('textoAviso', () => {
  const en2 = (n) => [textoAviso(n, T.es, 'es'), textoAviso(n, T.en, 'en')];

  it('arma título y detalle en el idioma de quien mira', () => {
    const n = { type: 'payable_due', title: 'x', body: 'y', params: { doc: 'F-1', name: 'Maderas', amount: 1234.5, date: '2026-12-30' } };
    expect(en2(n)).toEqual([
      { title: 'Pago por vencer: Maderas', body: 'F-1 · Q 1,234.50 · vence el 30/12/2026' },
      { title: 'Payment due soon: Maderas', body: 'F-1 · Q 1,234.50 · due 12/30/2026' },
    ]);
  });
  it('usa singular o plural según la cantidad', () => {
    expect(textoAviso({ type: 'fel_pending', params: { count: 1 } }, T.es).title).toBe('1 venta sin FEL certificada');
    expect(textoAviso({ type: 'fel_pending', params: { count: 4 } }, T.en, 'en').title).toBe('4 sales without a certified FEL');
  });
  it('muchos iguales llegan en uno solo', () => {
    const [a, b] = en2({ type: 'quote_new', params: { count: 8, many: true } });
    expect(a.title).toBe('8 prospectos nuevos por atender');
    expect(b).toEqual({ title: '8 new prospects to attend', body: 'See the details on its screen' });
  });
  it('omite lo que no viene y dice cuando una orden no tiene proveedor', () => {
    expect(textoAviso({ type: 'po_pending', params: { doc: 'OC-1' } }, T.es)).toEqual({ title: 'OC pendiente: OC-1', body: 'Sin proveedor' });
    expect(textoAviso({ type: 'quote_new', params: { doc: 'COT-8', name: 'Luis', amount: 0 } }, T.es).body).toBe('COT-8');
    expect(textoAviso({ type: 'auth_rejected', params: { kind: 'Descuento', name: 'Ana' } }, T.es).body).toBe('Por Ana');
  });
  it('meses, porcentajes y departamentos salen en el idioma de quien mira', () => {
    const mes = en2({ type: 'bank_unreconciled', params: { place: 'BI', month: '2026-11', date: '2026-10-31' } });
    expect(mes[0]).toEqual({ title: 'Sin conciliar noviembre de 2026: BI', body: 'Última conciliación: 31/10/2026' });
    expect(mes[1].title).toBe('November 2026 not reconciled: BI');
    expect(textoAviso({ type: 'bank_unreconciled', params: { place: 'BI', month: '2026-11' } }, T.es).body).toBe('Nunca se ha conciliado');
    const gasto = en2({ type: 'budget_over', params: { place: 'Marketing y Ventas', pct: 104, year: 2026, amount: 1040, total: 1000 } });
    expect(gasto[0]).toEqual({ title: 'Marketing y Ventas: 104 % del presupuesto 2026', body: 'Q 1,040.00 de Q 1,000.00' });
    expect(gasto[1].title).toBe('Marketing and sales: 104% of the 2026 budget');
  });
  it('un paquete por vencer dice el expediente, no el paciente', () => {
    const [a, b] = en2({ type: 'package_expiring', params: { place: 'Fisioterapia', doc: 'EXP-7', count: 1, date: '2026-12-27' } });
    expect(a).toEqual({ title: 'Paquete por vencer: Fisioterapia', body: 'Expediente EXP-7 · queda 1 sesión · vence el 27/12/2026' });
    expect(b.body).toBe('Record EXP-7 · 1 session left · due 12/27/2026');
  });
  it('un tipo desconocido o sin datos sueltos se muestra como vino', () => {
    expect(textoAviso({ type: 'nuevo', title: 'Hola', body: 'Mundo', params: {} }, T.en)).toEqual({ title: 'Hola', body: 'Mundo' });
    expect(textoAviso({ type: 'cxc', title: 'Cobro', body: 'Saldo' }, T.en)).toEqual({ title: 'Cobro', body: 'Saldo' });
    expect(tipoDe({ type: 'nuevo' }).icon).toBe('bell');
  });
  it('todos los textos existen en los dos idiomas, sin datos por llenar', () => {
    const params = { count: 2, name: 'Ana', kind: 'K', place: 'P', doc: 'D', amount: 1, total: 2, pct: 85, year: 2026, month: '2026-11', comment: 'c', date: '2026-12-30', at: '2026-12-30T15:00:00Z' };
    for (const [type, tipo] of Object.entries(TIPOS)) {
      for (const many of [false, true]) {
        if (many ? !tipo.many : !tipo.title) continue;
        const [a, b] = en2({ type, title: 'crudo', params: { ...params, many } });
        expect(`${a.title} ${a.body} ${b.title} ${b.body}`, type).not.toMatch(/\{\{|notifications\.|crudo|Invalid/);
        expect(a.title, type).not.toBe(b.title);
      }
    }
  });
});

describe('cuandoFue', () => {
  const ahora = new Date(2026, 11, 23, 20, 0);
  it('hoy solo la hora, ayer lo dice, y antes con la fecha', () => {
    expect(cuandoFue(new Date(2026, 11, 23, 15, 34), T.es, 'es', ahora)).toMatch(/^(15|03):34/);
    expect(cuandoFue(new Date(2026, 11, 22, 15, 34), T.es, 'es', ahora)).toMatch(/^ayer /);
    expect(cuandoFue(new Date(2026, 11, 22, 15, 34), T.en, 'en', ahora)).toMatch(/^yesterday /);
    expect(cuandoFue(new Date(2026, 11, 1, 15, 34), T.es, 'es', ahora)).toMatch(/^01\/12\/2026 /);
  });
  it('sin momento no inventa una hora', () => {
    expect(cuandoFue(null, T.es)).toBe('');
    expect(cuandoFue('no es fecha', T.es)).toBe('');
  });
});

describe('podarLeidos', () => {
  it('guarda los vigentes y los recientes, y olvida los viejos', () => {
    const ahora = new Date('2026-12-23T12:00:00Z');
    const leidos = { 'po-1': '2026-01-01T00:00:00Z', 'fel_pending-2026-01-02-3': '2026-01-02T00:00:00Z', 'cash_open-3': '2026-12-20T00:00:00Z' };
    expect(Object.keys(podarLeidos(leidos, ['po-1'], ahora))).toEqual(['po-1', 'cash_open-3']);
    expect(podarLeidos(null, [], ahora)).toEqual({});
  });
});

describe('qué avisa cada empresa', () => {
  it('sin nada guardado todos están encendidos', () => {
    expect(AVISOS.every((a) => avisoActivo('', a.id) && avisoActivo(undefined, a.id))).toBe(true);
  });
  it('apagar y volver a encender deja la lista como estaba', () => {
    const uno = cambiarAviso('', 'quote_new', false);
    const dos = cambiarAviso(uno, 'cash_open', false);
    expect(dos).toBe('quote_new,cash_open');
    expect(cambiarAviso(dos, 'cash_open', false)).toBe('quote_new,cash_open');
    expect(avisoActivo(dos, 'quote_new')).toBe(false);
    expect(cambiarAviso(cambiarAviso(dos, 'quote_new', true), 'cash_open', true)).toBe('');
  });
  it('solo muestra las pantallas del plan, una vez cada una', () => {
    const grupos = avisosPorPantalla((id) => ['authorizations', 'cash', 'inventory'].includes(id));
    expect(grupos.map((g) => [g.screen, g.items.length])).toEqual([['authorizations', 2], ['cash', 2], ['inventory', 1]]);
    // Facturación está en todos los planes; certificar FEL, no.
    expect(avisosPorPantalla((id) => id === 'billing')).toEqual([]);
    expect(avisosPorPantalla((id) => id === 'fel').map((g) => g.screen)).toEqual(['billing']);
  });
});
