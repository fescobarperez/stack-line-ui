import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';

vi.mock('../api/wave2.js', () => ({ listSettings: vi.fn() }));
import { listSettings } from '../api/wave2.js';
import { encabezadoDe, mesEscrito, periodoEscrito, ultimosDias } from './encabezado.js';
import { reporteHTML } from './imprimir.js';

describe('encabezado de los reportes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 0, 35) });
    sessionStorage.setItem('maya_session', JSON.stringify({ company: { name: 'Hijos & Cía' }, user: { name: 'Ana' } }));
  });
  afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); });

  it('dice la empresa con sus datos, los filtros, cuándo y quién', async () => {
    listSettings.mockResolvedValue([{ settingKey: 'company.nit', settingValue: '1-9' }, { settingKey: 'company.address', settingValue: 'Zona 1' },
      { settingKey: 'company.phone', settingValue: '' }, { settingKey: 'brand.primary_color', settingValue: 'red;}' }, { settingKey: 'company.logo_url', settingValue: 'javascript:alert(1)' }]);
    expect(await encabezadoDe({ titulo: 'Mayor', filtros: [['Período', 'Hoy'], ['Búsqueda', '']] })).toEqual({
      empresa: 'Hijos & Cía', logo: '', contacto: 'NIT 1-9 · Zona 1', titulo: 'Mayor', nota: '', filtros: [['Período', 'Hoy']],
      emitido: 'Generado el 25/12/2026 00:35 por Ana', color: '#8b1e3f' });
  });

  it('si el ERP no da los ajustes, sale con lo de la sesión', async () => {
    listSettings.mockRejectedValue(new Error('sin red'));
    const e = await encabezadoDe({ titulo: 'Mayor' });
    expect([e.empresa, e.contacto]).toEqual(['Hijos & Cía', '']);
  });

  it('los rangos llevan sus fechas, y cruzan de año', () => {
    expect(ultimosDias(1)).toBe('Hoy (25/12/2026)');
    expect(ultimosDias(14)).toBe('Últimos 14 días (12/12/2026 – 25/12/2026)');
    expect(ultimosDias(25, 'Mes en curso')).toBe('Mes en curso (01/12/2026 – 25/12/2026)');
    vi.setSystemTime(new Date(2027, 0, 3));
    expect(ultimosDias(7)).toBe('Últimos 7 días (28/12/2026 – 03/01/2027)');
    expect(periodoEscrito({ name: 'Enero 2027', startDate: '2027-01-01', endDate: '2027-01-31' })).toBe('Enero 2027 (01/01/2027 – 31/01/2027)');
    expect(periodoEscrito(undefined)).toBe('Todos los períodos');
    expect(mesEscrito('2028-02')).toBe('Febrero 2028 (01/02/2028 – 29/02/2028)');
    expect(mesEscrito(null)).toBe('');
  });

  it('lo que se imprime lleva el mismo encabezado, todo escapado', async () => {
    listSettings.mockResolvedValue([{ settingKey: 'company.logo_url', settingValue: 'https://x.gt/logo.png?a="1' }]);
    const e = await encabezadoDe({ titulo: 'Rol <b>', filtros: [['Búsqueda', '«<img>»']] });
    const html = reporteHTML(e, [{ titulo: 'T', cabeceras: ['A', 'B'], filas: [['<script>', 1], ['x', 2]], fuertes: [1], totales: ['Total', 3] }], 'Firma');
    expect(html).toContain('Hijos &amp; Cía');
    expect(html).toContain('<img src="https://x.gt/logo.png?a=&quot;1" alt="">');
    expect(html).toContain('<h1>Rol &lt;b&gt;</h1>');
    expect(html).toContain('<span>Búsqueda</span>«&lt;img&gt;»');
    expect(html).toContain('<td>&lt;script&gt;</td>');
    expect(html).toContain('<tr class="fuerte"><td>x</td>');
    expect(html).toContain('<tr class="total"><td>Total</td><td class="num">3</td></tr>');
    expect(html).toContain('size:letter;');
  });
});
