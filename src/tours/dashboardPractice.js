// La empresa que ya vendió ve sus cifras de verdad: aquí no se guarda nada. La
// que todavía no vende vería todo en cero, así que se le muestra un ejemplo.
import { fechaISO } from '../lib/fechas.js';
import { centavos, ejemplos, hace } from './practice.js';

/** Los tickets de cada día de la semana, del domingo al sábado. */
const TICKETS = [9, 14, 13, 16, 18, 24, 27];
const PROMEDIO = 86.5;

export function tableroDeEjemplo(t, dias) {
  const n = ejemplos(t);
  const hoy = new Date();
  const salesTrend = Array.from({ length: dias }, (_, i) => {
    const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (dias - 1 - i));
    const tickets = TICKETS[dia.getDay()];
    // El promedio cambia un poco cada día, para que la línea no salga recta.
    return { date: fechaISO(dia), tickets, total: centavos(tickets * (PROMEDIO + (dia.getDate() % 5) * 3)) };
  });
  const total = centavos(salesTrend.reduce((s, d) => s + d.total, 0));
  const parte = (p) => centavos(total * p);
  const resto = (...partes) => centavos(total - partes.reduce((s, p) => s + parte(p), 0));
  const producto = (sku, name, p, price) => ({ sku, name, quantity: Math.max(1, Math.round(parte(p) / price)), total: parte(p) });
  const ticket = (docNumber, minutos, paymentMethod, monto) => (
    { docNumber, saleDate: hace(minutos), branch: n.sucursal, paymentMethod, total: monto, felStatus: 'autorizado' });
  return {
    salesTrend,
    salesByCategory: [{ category: n.abarrotes, total: parte(0.62) }, { category: n.bebidas, total: resto(0.62) }],
    topProducts: [
      producto('EJ-1', n.cafe, 0.28, 65), producto('EJ-4', n.arroz, 0.2, 32), producto('EJ-3', n.jugo, 0.18, 14),
      producto('EJ-6', n.aceite, 0.12, 28), producto('EJ-2', n.agua, 0.09, 6),
    ],
    branchSales: [{ branchId: 0, name: n.sucursal, total }],
    paymentSales: [{ method: 'efectivo', total: parte(0.55) }, { method: 'tarjeta', total: parte(0.32) }, { method: 'transferencia', total: resto(0.55, 0.32) }],
    lowStock: [{ sku: 'EJ-5', name: n.frijol, stock: 4, minStock: 20 }, { sku: 'EJ-6', name: n.aceite, stock: 7, minStock: 12 }],
    recentTickets: [
      ticket('EJ-000105', 6, 'efectivo', 97), ticket('EJ-000104', 21, 'tarjeta', 162), ticket('EJ-000103', 48, 'efectivo', 44),
      ticket('EJ-000102', 75, 'transferencia', 258), ticket('EJ-000101', 96, 'efectivo', 32),
    ],
  };
}

export function practicaDashboard({ t, conEjemplos }) {
  return ({ path, method }) => {
    const [ruta, consulta] = path.split('?');
    if (method !== 'GET' || ruta !== '/api/dashboard' || !conEjemplos) return undefined;
    return tableroDeEjemplo(t, Number(new URLSearchParams(consulta).get('days')) || 14);
  };
}
