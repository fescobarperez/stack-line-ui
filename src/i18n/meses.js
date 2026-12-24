// Nombres de los meses en el idioma activo. `mes` va de 0 a 11, como en Date.
import i18n from 'i18next';

const LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Idioma de las fechas con nombre de mes: en inglés se conserva el orden día-mes. */
export const idiomaFechas = () => (i18n.language?.startsWith('en') ? 'en-GB' : 'es-GT');

export const nombreMes = (mes) => (LARGOS[mes] ? i18n.t(`dates.months.${mes + 1}`, LARGOS[mes]) : '');
export const nombreMesCorto = (mes) => (CORTOS[mes] ? i18n.t(`dates.monthsShort.${mes + 1}`, CORTOS[mes]) : '');

/** Los doce nombres cortos, para encabezados de tabla. */
export const mesesCortos = () => CORTOS.map((_, mes) => nombreMesCorto(mes));
