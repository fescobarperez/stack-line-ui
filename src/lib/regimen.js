// Régimen fiscal de la empresa (ajuste tax.regime), como lo guarda Configuración.
import i18n from 'i18next';

const REGIMENES = [
  ['General', 'config.taxes.regimeGeneral', 'Régimen General (IVA 12%)'],
  ['PequenioContribuyente', 'config.taxes.regimeSmall', 'Pequeño Contribuyente (5% sobre ventas)'],
  ['Exento', 'config.taxes.regimeExempt', 'Exento de IVA'],
];

export const opcionesDeRegimen = () => REGIMENES.map(([id, clave, texto]) => ({ id, name: i18n.t(clave, texto) }));

/** Su nombre; vacío si la empresa no ha elegido uno. */
export const nombreDelRegimen = (id) => opcionesDeRegimen().find((r) => r.id === id)?.name ?? (id || '');
