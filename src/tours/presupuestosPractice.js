// Presupuestos se practica con el año de una empresa de ejemplo. Lo real de cada
// mes sale de lo presupuestado con sus altas y bajas, y solo hasta el mes de hoy.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ALQUILER, COSTO, ENERGIA, VENTAS, planDeEjemplo } from './contaPractice.js';
import { centavos } from './practice.js';

/** Cuánto se cumplió de lo presupuestado cada mes: [ventas, costo, lo demás]. */
const VENDIDO = [0.94, 0.97, 1.05, 1.02, 0.98, 1.08, 1.1, 0.96, 1.01, 1.04, 1.07, 1.12];
const GASTADO = [1, 1.04, 0.98, 1.06, 1.02, 0.97, 1.08, 1.03, 1, 1.05, 0.99, 1.07];

export function practicaPresupuestos({ t, logra }) {
  const cuentas = planDeEjemplo(t);
  const hoy = new Date();
  const anio = hoy.getFullYear();
  let lineas = [
    [VENTAS, 'Ingresos', true, 30000], [COSTO, 'Costo de Ventas', false, 16800],
    [ALQUILER, 'Gastos Administrativos', false, 3500], [ENERGIA, 'Gastos Administrativos', false, 850],
  ].map(([accountCode, department, isIncome, budgetedAmount]) => ({ accountCode, name: cuentas.find((c) => c.code === accountCode).name, department, isIncome, budgetedAmount }));

  /** Lo que se contabilizó ese mes en la cuenta de la línea. */
  const real = (l, m) => {
    if (m > hoy.getMonth() || !cuentas.some((c) => c.code === l.accountCode)) return 0;
    if (l.accountCode === ALQUILER) return l.budgetedAmount;   // el alquiler no cambia
    return centavos(l.budgetedAmount * (/^(4|51)/.test(l.accountCode) ? VENDIDO : GASTADO)[m]);
  };
  const presupuesto = () => {
    const filas = lineas.flatMap((l, i) => Array.from({ length: 12 }, (_, m) => ({
      id: -1 - i * 12 - m, ...l, costCenterId: null, periodMonth: m + 1, actualAmount: real(l, m),
    })));
    const suma = (k) => centavos(filas.reduce((s, f) => s + f[k], 0));
    const totalBudget = suma('budgetedAmount');
    return { id: -1, year: anio, name: t('tour.presupuestos.sampleName', 'Presupuesto de ejemplo'), status: 'active', totalBudget, executionPct: Math.round((suma('actualAmount') / totalBudget) * 1000) / 10, lines: filas };
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return ruta === '/api/budgets' ? [presupuesto()] : ruta === '/api/accounts' ? cuentas : undefined;
    if (method !== 'POST' || ruta !== '/api/budgets/-1/lines') return undefined;
    const { accountCode, name, department, isIncome, budgetedAmount } = body;
    // Dos toques seguidos no la agregan dos veces.
    let i = lineas.findIndex((l) => l.accountCode === accountCode && l.name === name && l.department === department && l.budgetedAmount === budgetedAmount);
    if (i < 0) i = lineas.push({ accountCode, name, department, isIncome: Boolean(isIncome), budgetedAmount: Number(budgetedAmount) || 0 }) - 1;
    logra('lineaAgregada');
    return presupuesto().lines[i * 12];
  };
}
