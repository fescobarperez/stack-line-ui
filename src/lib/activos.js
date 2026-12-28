// Lo que un activo fijo pierde de valor, en línea recta: costo × tasa anual / 12.
//
// Lo ya depreciado es lo que está registrado en contabilidad, no un cálculo por
// las fechas: es lo que usa la partida cuando se le da de baja. La cuota se
// redondea igual que en el ERP (DepreciationService) para que cuadre con ella.

/** Tasas máximas y vida útil por categoría (Decreto 26-92, Art. 19). */
export const TASAS = {
  edificios: { rate: 0.05, years: 20 },
  maquinaria: { rate: 0.20, years: 5 },
  vehiculos: { rate: 0.20, years: 5 },
  mobiliario: { rate: 0.20, years: 5 },
  computo: { rate: 0.3333, years: 3 },
  herramientas: { rate: 0.25, years: 4 },
  otros: { rate: 0.10, years: 10 },
};

const centavos = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Meses de una fecha AAAA-MM-DD a otra, sin pasar por Date: en Guatemala el día 1 caería en el mes anterior. */
export function mesesEntre(desde, hasta) {
  if (!desde || !hasta) return 0;
  const numero = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
  return numero(hasta) - numero(desde);
}

/**
 * @param activo { purchase, acquired, rate, acumulada, cat }
 * @param hoy    AAAA-MM-DD
 */
export function depreciacion({ purchase, acquired, rate: propia, acumulada = 0, cat }, hoy) {
  const rate = propia ?? TASAS[cat]?.rate ?? TASAS.otros.rate;
  const deprAcum = Math.min(purchase, acumulada);
  const valorLibros = centavos(purchase - deprAcum);
  const completa = centavos((purchase * rate) / 12);
  const monthsOwned = Math.max(0, mesesEntre(acquired, hoy));
  // Le toca desde el mes de la compra, incluido el que corre.
  const leToca = acquired && mesesEntre(acquired, hoy) >= 0 ? Math.min(purchase, completa * (monthsOwned + 1)) : 0;
  return {
    rate, deprAcum, valorLibros, monthsOwned,
    deprAnual: purchase * rate,
    deprMensual: Math.min(completa, valorLibros),
    porRegistrar: Math.max(0, centavos(leToca - deprAcum)),
    pctDepAcum: purchase > 0 ? deprAcum / purchase : 0,
    yearsLeft: valorLibros > 0 && rate > 0 ? valorLibros / (purchase * rate) : 0,
    fullyDepr: valorLibros <= 0,
  };
}

/** Los últimos meses, del que corre hacia atrás: AAAA-MM. */
export function ultimosMeses(hoy, cuantos = 24) {
  const base = Number(hoy.slice(0, 4)) * 12 + Number(hoy.slice(5, 7)) - 1;
  return Array.from({ length: cuantos }, (_, i) => `${Math.floor((base - i) / 12)}-${String(((base - i) % 12) + 1).padStart(2, '0')}`);
}
