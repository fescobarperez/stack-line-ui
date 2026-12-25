// Hook de reportería de ventas. 100% datos reales del backend (sin fallback a mock).
import { useState, useEffect, useCallback } from 'react';
import { getSalesReport } from '../api/reports.js';
import { porMetodoDePago } from '../lib/pagos.js';
import { porcentajes } from '../lib/indicadores.js';

const EMPTY = {
  totalSales: 0, totalTickets: 0, avgTicket: 0,
  trend: [], byBranch: [], byPayment: [], topProducts: [], byCategory: [], salesBook: [], salesDetail: [],
};

// Un renglón de texto libre no trae costo: sin él no se sabe cuánto se ganó, y un 0 lo haría pasar por ganancia.
const siHay = (v) => (v == null ? null : Number(v));

function fromApi(d) {
  const branchPct = porcentajes((d.byBranch ?? []).map((b) => b.total));
  return {
    totalSales: Number(d.totalSales || 0),
    totalTickets: Number(d.totalTickets || 0),
    avgTicket: Number(d.avgTicket || 0),
    trend: (d.trend ?? []).map((p) => ({ d: p.date, total: Number(p.total || 0), tickets: Number(p.tickets || 0) })),
    byBranch: (d.byBranch ?? []).map((b, i) => ({ id: b.branchId, name: b.name, tickets: Number(b.tickets || 0), total: Number(b.total || 0), pct: branchPct[i] })),
    byPayment: porMetodoDePago(d.byPayment),
    topProducts: (d.topProducts ?? []).map((p) => ({ sku: p.sku, name: p.name, qty: Number(p.quantity || 0), total: Number(p.total || 0), trend: '' })),
    byCategory: (d.byCategory ?? []).map((c) => ({ cat: c.category, sales: Number(c.sales || 0), cost: siHay(c.cost), profit: siHay(c.profit), marginPct: siHay(c.marginPct) })),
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
