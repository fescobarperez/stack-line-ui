// Hook de reportería de ventas. 100% datos reales del backend (sin fallback a mock).
import { useState, useEffect, useCallback } from 'react';
import { getSalesReport } from '../api/reports.js';
import { normalizaMetodoPago } from '../lib/pagos.js';
import { porcentajes } from '../lib/indicadores.js';

/**
 * El backend agrupa por el valor crudo de `payment_method`, asi que 'efectivo'
 * y 'Efectivo' llegan como dos filas distintas y se pintarian dos veces con la
 * misma etiqueta. Se unifican por el codigo normalizado y se ordena de mayor a
 * menor, que es como se lee una lista de barras.
 */
function unificaPagos(filas) {
  const suma = new Map();
  for (const p of filas) {
    const metodo = normalizaMetodoPago(p.method);
    suma.set(metodo, (suma.get(metodo) || 0) + Number(p.total || 0));
  }
  return [...suma.entries()]
    .map(([method, total]) => ({ method, total }))
    .sort((a, b) => b.total - a.total);
}

const EMPTY = {
  totalSales: 0, totalTickets: 0, avgTicket: 0,
  trend: [], byBranch: [], byPayment: [], topProducts: [], byCategory: [], salesBook: [], salesDetail: [],
};

function fromApi(d) {
  const branchPct = porcentajes((d.byBranch ?? []).map((b) => b.total));
  const pagos = unificaPagos(d.byPayment ?? []);
  const payPct = porcentajes(pagos.map((p) => p.total));
  return {
    totalSales: Number(d.totalSales || 0),
    totalTickets: Number(d.totalTickets || 0),
    avgTicket: Number(d.avgTicket || 0),
    trend: (d.trend ?? []).map((p) => ({ d: p.date, total: Number(p.total || 0), tickets: Number(p.tickets || 0) })),
    byBranch: (d.byBranch ?? []).map((b, i) => ({ id: b.branchId, name: b.name, tickets: Number(b.tickets || 0), total: Number(b.total || 0), pct: branchPct[i] })),
    byPayment: pagos.map((p, i) => ({ method: p.method, total: p.total, pct: payPct[i] })),
    topProducts: (d.topProducts ?? []).map((p) => ({ sku: p.sku, name: p.name, qty: Number(p.quantity || 0), total: Number(p.total || 0), trend: '' })),
    byCategory: (d.byCategory ?? []).map((c) => ({ cat: c.category, sales: Number(c.sales || 0), cost: Number(c.cost || 0), profit: Number(c.profit || 0), marginPct: Number(c.marginPct || 0) })),
    salesBook: (d.salesBook ?? []).map((r) => ({ d: r.date, tickets: Number(r.tickets || 0), taxable: Number(r.taxable || 0), iva: Number(r.iva || 0), total: Number(r.total || 0) })),
    salesDetail: (d.salesDetail ?? []).map((v) => ({
      id: v.id, doc: v.docNumber || String(v.id), docType: v.docType || '',
      date: v.date, nit: v.clientNit || '', client: v.clientName || '',
      subtotal: Number(v.subtotal || 0), iva: Number(v.tax || 0), total: Number(v.total || 0),
      method: v.paymentMethod || '', status: v.status || '',
    })),
  };
}

export function useReports(days = 30) {
  const [state, setState] = useState({ data: EMPTY, loading: true, error: null });

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      setState({ data: fromApi(await getSalesReport(days)), loading: false, error: null });
    } catch (err) {
      setState({ data: EMPTY, loading: false, error: err });
    }
  }, [days]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
