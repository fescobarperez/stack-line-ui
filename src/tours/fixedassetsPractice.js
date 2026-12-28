// Activos fijos se practica con los de una empresa de ejemplo. Los id van en
// negativo: ninguno puede ser el de un registro de verdad.
import { TASAS, depreciacion } from '../lib/activos.js';
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { nombreMes } from '../i18n/meses.js';
import { ejemplos } from './practice.js';

/** A media quincena de hace tantos meses. */
const compradoHace = (meses) => { const d = new Date(); return fechaISO(new Date(d.getFullYear(), d.getMonth() - meses, 15)); };

export function practicaFixedassets({ t, logra }) {
  const n = ejemplos(t);
  const sucursales = [n.sucursal, n.sucursal2].map((name, i) => ({ id: -1 - i, name, status: 'active' }));
  let activos = [
    [t('tour.fixedassets.sampleTruck', 'Camión de reparto'), 'vehiculos', 120000, 26, 'active', null],
    [t('tour.fixedassets.sampleComputer', 'Computadora de caja'), 'computo', 8500, 14, 'active', null],
    [t('tour.fixedassets.sampleShelves', 'Estantería'), 'mobiliario', 15600, 8, 'active', null],
    [t('tour.fixedassets.samplePrinter', 'Impresora anterior'), 'computo', 3200, 40, 'baja', t('tour.fixedassets.sampleReason', 'Baja: Obsolescencia')],
  ].map(([name, category, purchaseCost, meses, status, notes], i) => ({
    id: -1 - i, assetCode: `EJ-AF-0${i + 1}`, name, category, purchaseCost, acquiredDate: compradoHace(meses), serial: null, branchId: i % 2 ? -2 : -1, status, notes,
    depreciationRate: TASAS[category].rate, usefulLifeYears: TASAS[category].years,
    // Los meses anteriores ya se registraron: falta el que corre.
    accumulatedDepreciation: Math.min(purchaseCost, Math.round((purchaseCost * TASAS[category].rate) / 0.12) / 100 * meses),
  }));
  let registrados = [];   // los activos con la cuota de este mes

  const cuota = (a) => depreciacion({ purchase: Number(a.purchaseCost), acquired: a.acquiredDate, rate: a.depreciationRate, acumulada: a.accumulatedDepreciation }, hoyISO()).deprMensual;
  const delMes = (periodo) => {
    const esteMes = periodo === hoyISO().slice(0, 7);
    const assets = esteMes ? activos.filter((a) => a.status !== 'baja').map((a) => {
      const ya = registrados.find((r) => r.id === a.id);
      return { assetId: a.id, assetCode: a.assetCode, name: a.name, category: a.category, amount: ya?.monto ?? cuota(a), registered: Boolean(ya) };
    }).filter((l) => l.amount > 0) : [];
    const suma = (hecho) => Math.round(assets.filter((l) => l.registered === hecho).reduce((s, l) => s + l.amount, 0) * 100) / 100;
    const pending = suma(false);
    const description = `${t('tour.fixedassets.sampleEntry', 'Depreciación de')} ${nombreMes(Number(periodo.slice(5)) - 1)} ${periodo.slice(0, 4)}`;
    return {
      period: periodo, assets, pending, registered: suma(true), problem: null, earlierPending: [],
      entry: pending ? [
        { accountCode: '520104', accountName: t('tour.fixedassets.sampleExpense', 'Depreciaciones'), description, debit: pending, credit: 0 },
        { accountCode: '120201', accountName: t('tour.fixedassets.sampleAccumulated', 'Depreciación acumulada de activos'), description, debit: 0, credit: pending },
      ] : [],
    };
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (ruta === '/api/fixed-assets') {
      if (method === 'GET') return activos;
      if (method !== 'POST') return undefined;
      // El mismo otra vez es un segundo toque.
      const ya = activos.find((a) => a.name === body.name && Number(a.purchaseCost) === Number(body.purchaseCost) && a.acquiredDate === body.acquiredDate);
      if (!ya) activos = [...activos, { ...body, id: -1 - activos.length, assetCode: body.assetCode || `EJ-AF-0${activos.length + 1}`, accumulatedDepreciation: 0 }];
      logra('activoCreado');
      return ya ?? activos.at(-1);
    }
    if (ruta === '/api/fixed-assets/depreciation') {
      if (method === 'GET') return delMes(path.split('period=')[1]);
      if (method !== 'POST') return undefined;
      for (const l of delMes(body.period).assets.filter((x) => !x.registered)) {
        registrados = [...registrados, { id: l.assetId, monto: l.amount }];
        activos = activos.map((a) => (a.id === l.assetId ? { ...a, accumulatedDepreciation: a.accumulatedDepreciation + l.amount } : a));
      }
      return delMes(body.period);
    }
    const [, cual] = ruta.match(/^\/api\/fixed-assets\/(-\d+)$/) ?? [];
    if (cual && method === 'PUT') {
      activos = activos.map((a) => (a.id === Number(cual) ? { ...a, ...body, assetCode: body.assetCode || a.assetCode } : a));
      return activos.find((a) => a.id === Number(cual));
    }
    if (method !== 'GET') return undefined;
    if (ruta === '/api/branches') return sucursales;
    // Las cuentas solo se usan al configurar la baja, que aquí no se toca.
    if (ruta === '/api/accounts') return [];
    return undefined;
  };
}
