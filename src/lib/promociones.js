// Lo que la pantalla de Promociones guarda y lo que le falta a una para que la
// caja la aplique. El cálculo lo hace el ERP (PromotionEngineService).
import { hoyISO } from './fechas.js';

export const TODOS_LOS_DIAS = [0, 1, 2, 3, 4, 5, 6];   // 0 = lunes … 6 = domingo

/** Las que solo valen para un producto (o para los del combo), no para una categoría. */
export const soloPorProducto = (tipo) => tipo === 'precio_esp' || tipo === 'combo';

/** De una promoción guardada al formulario. Lo que su tipo no usa queda como en una nueva. */
export const aFormulario = (p) => ({
  id: p.backendId,
  name: p.name, type: p.type, status: p.status, value: p.value ?? '',
  category: p.category || '',
  product: p.type === 'combo' ? '' : p.product || '',
  productos: p.type === 'combo' ? (p.product || '').split(',').map((x) => x.trim()).filter(Boolean) : [],
  clientType: p.clientType, branches: p.branches, dias: p.dias,
  horaInicio: p.horaInicio || '', horaFin: p.horaFin || '',
  minCompra: p.minCompra || '', nxm_n: p.nxm_n ?? '2', nxm_m: p.nxm_m ?? '1',
  dateStart: p.dateStart || '', dateEnd: p.dateEnd || '', desc: p.desc || '',
});

/** Del formulario a lo que recibe el ERP: solo lo que su tipo usa. */
export function aGuardar(f) {
  const producto = f.type === 'combo' ? f.productos.join(', ') : f.product.trim();
  const nxm = f.type === 'nxm';
  return {
    name: f.name.trim(),
    promoType: f.type,
    // Programada y vencida las dice la fecha; lo que se guarda es si está pausada.
    status: f.status === 'paused' ? 'paused' : 'active',
    value: !nxm && f.value !== '' ? Number(f.value) : null,
    // El producto manda: con uno elegido, la categoría no cuenta.
    category: producto || soloPorProducto(f.type) ? null : f.category || null,
    product: producto || null,
    clientType: f.clientType,
    branches: f.branches,
    days: [...f.dias].sort((a, b) => a - b).join(','),
    horaInicio: f.horaInicio || null,
    horaFin: f.horaFin || null,
    minCompra: f.type === 'min_compra' && f.minCompra !== '' ? Number(f.minCompra) : null,
    nxmN: nxm ? Number(f.nxm_n) : null,
    nxmM: nxm ? Number(f.nxm_m) : null,
    dateStart: f.dateStart || null,
    dateEnd: f.dateEnd || null,
    description: f.desc || null,
  };
}

/**
 * Lo primero que falta corregir, o null si está completa: { paso, mensaje: [clave, texto] }.
 * Con `paso`, solo mira los campos de ese paso del formulario.
 */
export function faltaEnPromocion(f, paso) {
  const n = Number(f.nxm_n);
  const m = Number(f.nxm_m);
  const valor = Number(f.value);
  const porcentaje = f.type === 'pct_desc' || f.type === 'combo';
  const reglas = [
    [1, !f.name.trim(), ['promotions.ingresaElNombreDeLaPromocion', 'Ingresa el nombre de la promoción']],
    [1, f.type === 'nxm' && !(Number.isInteger(n) && Number.isInteger(m) && m >= 1 && n > m),
      ['promotions.nxmInvalid', 'Se tiene que llevar más de lo que se paga: en un 3x2 se llevan 3 y se pagan 2']],
    [1, porcentaje && !(valor > 0 && valor <= 100), ['promotions.pctInvalid', 'Escribe un porcentaje entre 1 y 100']],
    [1, f.type === 'min_compra' && !(Number(f.minCompra) > 0), ['promotions.minInvalid', 'Escribe desde qué monto se da el descuento']],
    [1, f.type !== 'nxm' && !porcentaje && !(valor > 0), ['promotions.amountInvalid', 'Escribe el monto en quetzales']],
    [2, f.type === 'precio_esp' && !f.product.trim(), ['promotions.productNeeded', 'Elige el producto que lleva el precio especial']],
    [2, f.type === 'combo' && f.productos.length < 2, ['promotions.comboNeeded', 'Elige al menos dos productos para el combo']],
    [2, f.type === 'nxm' && !f.product.trim() && !f.category, ['promotions.nxmScopeNeeded', 'Elige la categoría o el producto que lleva la promoción']],
    [3, Boolean(f.dateStart && f.dateEnd) && f.dateEnd < f.dateStart, ['promotions.datesInvalid', 'La promoción termina antes de empezar. Revisa las fechas']],
    [3, !f.id && Boolean(f.dateEnd) && f.dateEnd < hoyISO(), ['promotions.endPassed', 'Esa fecha de fin ya pasó: la promoción no se aplicaría']],
    [3, Boolean(f.horaInicio) !== Boolean(f.horaFin), ['promotions.hoursIncomplete', 'Pon las dos horas, o ninguna para que valga todo el día']],
    [3, Boolean(f.horaInicio && f.horaFin) && f.horaFin <= f.horaInicio, ['promotions.hoursInvalid', 'La hora de fin tiene que ser después de la de inicio']],
    [3, f.dias.length === 0, ['promotions.daysNeeded', 'Elige al menos un día de la semana']],
  ];
  const falta = reglas.find(([p, mal]) => mal && (paso == null || p === paso));
  return falta ? { paso: falta[0], mensaje: falta[2] } : null;
}
