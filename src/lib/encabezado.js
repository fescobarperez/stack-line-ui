// Stackline — Encabezado general de los reportes
//
// Todos los reportes dicen lo mismo arriba: de qué empresa son, cómo se llaman,
// con qué filtros se sacaron, cuándo y quién los sacó. En el PDF lo pone el ERP;
// para el Excel y para lo que se imprime desde el navegador, se arma aquí.
//
// Los filtros van en pares: [['Período', '01/12/2026 – 31/12/2026'], ['Rol', 'Todos']].
// Un filtro sin aplicar se manda como «Todos», para que se sepa que no recorta
// nada; uno vacío (una búsqueda sin escribir) no se muestra.
import i18n from 'i18next';
import { sessionCompany, sessionUser } from '../api/auth.js';
import { listSettings } from '../api/wave2.js';
import { nombreMes } from '../i18n/meses.js';
import { fechaHoraISO, fechaISO, rangoDelMes } from './fechas.js';
import { fechaCorta } from './lots.js';

/** Los filtros que tienen algo que decir, como texto. */
export const filtrosUtiles = (filtros) => (filtros || [])
  .filter((f) => f && String(f[1] ?? '').trim())
  .map(([nombre, valor]) => [nombre, String(valor).trim()]);

const rango = (desde, hasta) => (desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`);

/** «Últimos 14 días (12/12/2026 – 25/12/2026)»: hoy es el último de los `dias`. Con `nombre`, «Mes en curso (…)». */
export function ultimosDias(dias, nombre = '') {
  const hoy = new Date();
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias + 1);
  const titulo = nombre || (dias === 1 ? i18n.t('common.today', 'Hoy') : i18n.t('dashboard.kpis.lastDays', 'Últimos {{days}} días', { days: dias }));
  return `${titulo} (${rango(fechaISO(desde), fechaISO(hoy))})`;
}

/** Un mes «2026-12» con su nombre y sus fechas: «Diciembre 2026 (01/12/2026 – 31/12/2026)». */
export function mesEscrito(mes) {
  if (!mes) return '';
  const { from, to } = rangoDelMes(mes);
  return `${nombreMes(Number(mes.slice(5)) - 1)} ${mes.slice(0, 4)} (${rango(from, to)})`;
}

/** Un período contable con sus fechas; sin período, todos. */
export function periodoEscrito(periodo) {
  if (!periodo) return i18n.t('financials.allPeriods', 'Todos los períodos');
  return periodo.startDate && periodo.endDate ? `${periodo.name} (${rango(periodo.startDate, periodo.endDate)})` : periodo.name;
}

/** El filtro de lo escrito en el buscador. */
export const filtroBusqueda = (texto) => [i18n.t('exportar.busqueda', 'Búsqueda'), texto.trim() && `«${texto.trim()}»`];

/** La razón social de Configuración; sin ella, el nombre con que se registró la empresa. */
export const razonSocial = (ajustes) => ajustes['company.legal_name']?.trim() || sessionCompany()?.name || '';

/** Lo que la empresa guardó en Configuración, por clave. Vacío si el ERP no responde. */
export async function ajustesDeEmpresa() {
  const guardados = await listSettings({ timeoutMs: 8000 }).catch(() => []);
  return Object.fromEntries((Array.isArray(guardados) ? guardados : guardados?.content || []).map((s) => [s.settingKey, String(s.settingValue ?? '').trim()]));
}

/**
 * El encabezado completo. Los datos de la empresa se piden al ERP; si no
 * responde, el reporte sale con el nombre, que ya está en la sesión.
 */
export async function encabezadoDe({ titulo, nota = '', filtros = [] }) {
  const ajustes = await ajustesDeEmpresa();
  const nit = ajustes['company.nit'];
  const [dia, hora] = fechaHoraISO(new Date()).split(' ');
  const fecha = `${fechaCorta(dia)} ${hora.slice(0, 5)}`;
  const nombre = sessionUser()?.name;
  const color = ajustes['brand.primary_color'];
  const logo = ajustes['company.logo_url'];
  return {
    empresa: razonSocial(ajustes),
    logo: /^https?:\/\//i.test(logo || '') ? logo : '',
    contacto: [nit && `NIT ${nit}`, ajustes['company.address'], ajustes['company.phone']].filter(Boolean).join(' · '),
    titulo,
    nota,
    filtros: filtrosUtiles(filtros),
    emitido: nombre ? i18n.t('exportar.generadoPor', 'Generado el {{fecha}} por {{nombre}}', { fecha, nombre })
      : i18n.t('exportar.generado', 'Generado el {{fecha}}', { fecha }),
    color: /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#8b1e3f',
  };
}
