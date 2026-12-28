// La empresa que ya vendió ve sus reportes de verdad: aquí no se guarda nada.
// La que no ha vendido los vería vacíos, así que se le arman con un ejemplo en
// el que todo cuadra: cada cifra sale de las mismas ventas del detalle.
import { fechaISO } from '../lib/fechas.js';
import { tableroDeEjemplo } from './dashboardPractice.js';
import { centavos, ejemplos, ivaDe, pagina } from './practice.js';

/** Qué parte del día se lleva cada venta, para que no salgan todas iguales. */
const PESOS = [5, 8, 12, 7, 20, 9, 15];
const METODOS = ['efectivo', 'tarjeta', 'efectivo', 'transferencia', 'efectivo'];

const sumar = (filas, k) => centavos(filas.reduce((s, f) => s + f[k], 0));
const enDias = (n) => fechaISO(new Date(Date.now() + n * 86400000));

function agrupar(filas, clave) {
  const grupos = new Map();
  filas.forEach((f) => grupos.set(clave(f), [...(grupos.get(clave(f)) ?? []), f]));
  return [...grupos];
}

export function ventasDeEjemplo(t, dias) {
  const n = ejemplos(t);
  const { salesTrend: trend, topProducts, salesByCategory } = tableroDeEjemplo(t, dias);
  const ventas = trend.flatMap(({ date, tickets, total }) => {
    const pesos = Array.from({ length: tickets }, (_, i) => PESOS[i % PESOS.length]);
    const entre = pesos.reduce((s, p) => s + p, 0);
    let queda = total;
    return pesos.map((peso, i) => {
      // La última del día se lleva lo que falta: así el detalle suma lo mismo que la tendencia.
      const monto = i === tickets - 1 ? centavos(queda) : centavos((total * peso) / entre);
      queda -= monto;
      const tax = ivaDe(monto);
      return {
        date: `${date}T12:00:00`, dia: date, branch: i % 3 ? 0 : 1, docType: 'FACTURA', status: 'completed',
        clientNit: i % 4 ? null : '1234567-8', clientName: i % 4 ? null : n.tienda,
        paymentMethod: METODOS[i % METODOS.length], total: monto, tax, subtotal: centavos(monto - tax),
      };
    });
  }).map((v, i) => ({ ...v, id: -1 - i, docNumber: `EJ-${String(i + 1).padStart(6, '0')}` })).reverse();   // la última, primero
  const totalSales = sumar(ventas, 'total');
  const conCosto = (s, parte) => {
    const cost = centavos(s.total * parte);
    return { category: s.category, sales: s.total, cost, profit: centavos(s.total - cost), marginPct: centavos((1 - parte) * 100) };
  };
  return {
    totalSales, totalTickets: ventas.length, avgTicket: centavos(totalSales / ventas.length), trend, topProducts,
    byBranch: agrupar(ventas, (v) => v.branch).map(([i, suyas]) => ({ branchId: -1 - i, name: [n.sucursal, n.sucursal2][i], tickets: suyas.length, total: sumar(suyas, 'total') }))
      .sort((a, b) => b.total - a.total),
    byPayment: agrupar(ventas, (v) => v.paymentMethod).map(([method, suyas]) => ({ method, total: sumar(suyas, 'total') })),
    byCategory: salesByCategory.map((s, i) => conCosto(s, [0.74, 0.61][i])),
    salesBook: agrupar(ventas, (v) => v.dia).map(([date, suyas]) => (
      { date, tickets: suyas.length, taxable: sumar(suyas, 'subtotal'), iva: sumar(suyas, 'tax'), total: sumar(suyas, 'total') })),
    salesDetail: ventas,
  };
}

export function proyectosDeEjemplo(t) {
  const n = ejemplos(t);
  const filas = [
    [t('tour.projects.sampleKitchen', 'Remodelación de cocina'), n.comedor, 28400, 17900],
    [t('tour.projects.sampleShelves', 'Estantería del local'), n.tienda, 15890, 9550],
    [t('tour.projects.sampleCounter', 'Mostrador nuevo'), n.tienda, 6800, 5950],
    [t('tour.projects.sampleDoors', 'Puertas de bodega'), n.comedor, 4200, 4480],
  ].map(([name, clientName, contracted, executed], i) => ({
    projectId: -1 - i, code: `EJ-PRY-${i + 1}`, name, clientName, status: 'closed', contracted, executed,
    margin: contracted - executed, marginPct: centavos(((contracted - executed) * 100) / contracted), projectedMargin: contracted - executed,
  }));
  const executed = sumar(filas, 'executed');
  const contracted = sumar(filas, 'contracted');
  const parte = (label, p) => ({ label, amount: centavos(executed * p) });
  const tramos = [[t('tour.reports.sampleLoss', 'Pérdida (< 0)'), -Infinity, 0], ['0 a 0.10', 0, 10], ['0.10 a 0.25', 10, 25], ['0.25 a 0.40', 25, 40], [t('tour.reports.sampleAbove', 'Más de 0.40'), 40, Infinity]];
  return {
    orderBy: 'amount', statusFilter: 'closed', evaluated: filas.length, totalMargin: contracted - executed,
    avgMarginPct: centavos(filas.reduce((s, f) => s + f.marginPct, 0) / filas.length),
    best: filas, worst: [...filas].reverse(),
    composition: [
      parte(t('profitability.materialesConsumidos', 'Materiales consumidos'), 0.65), parte(t('profitability.manoDeObra', 'Mano de obra'), 0.25),
      parte(t('profitability.compras', 'Compras'), 0.1),
    ],
    distribution: tramos.map(([label, desde, hasta]) => ({ label, count: filas.filter((f) => f.marginPct >= desde && f.marginPct < hasta).length })),
    // Acumulado: el anticipo entra antes de gastar, y al final se cobra todo.
    cashflow: [[-80, 0.3, 0.05], [-65, 0.3, 0.3], [-48, 0.55, 0.55], [-30, 0.7, 0.8], [-12, 0.85, 1], [-3, 1, 1]]
      .map(([d, cobrado, gastado]) => ({ date: enDias(d), collected: centavos(contracted * cobrado), spent: centavos(executed * gastado) })),
  };
}

export function practicaReports({ t, conEjemplos }) {
  const n = ejemplos(t);
  const orden = (id, dias, supplierName, total, status) => ({ id, docNumber: `EJ-OC-${-id}`, orderDate: enDias(dias), supplierName, total, status });
  const ordenes = [orden(-3, -2, n.proveedor, 3450, 'pending'), orden(-2, -9, n.proveedor2, 1980, 'received'), orden(-1, -17, n.proveedor, 5260, 'received')];
  const proveedores = [
    { id: -1, name: n.proveedor, nit: '9876543-2', balance: 3450, status: 'active' },
    { id: -2, name: n.proveedor2, nit: '2468135-7', balance: 0, status: 'active' },
  ];
  return ({ path, method }) => {
    if (method !== 'GET' || !conEjemplos) return undefined;
    const [ruta, consulta] = path.split('?');
    return {
      '/api/reports/sales': () => ventasDeEjemplo(t, Number(new URLSearchParams(consulta).get('days')) || 30),
      '/api/reports/project-profitability': () => proyectosDeEjemplo(t),
      '/api/purchase-orders': () => pagina(ordenes),
      '/api/suppliers': () => pagina(proveedores),
    }[ruta]?.();
  };
}
