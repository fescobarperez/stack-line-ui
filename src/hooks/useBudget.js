// Hook de presupuestos. Transforma las líneas por mes del backend al modelo del
// UI (departamentos → líneas con arrays de 12 meses ppto/real). 100% backend.
import { useState, useEffect, useCallback, useMemo } from 'react';
import { listBudgets } from '../api/wave3.js';

/** El id de un departamento, que en el ERP es solo un texto. */
export const slug = (s) => (s || 'dpto').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

// Un budget del backend → lista de departamentos con líneas (arrays de 12 meses).
export function toDepts(budget) {
  const deptMap = new Map();
  for (const l of budget?.lines ?? []) {
    const deptName = l.department || (l.isIncome ? 'Ingresos' : 'Gastos');
    if (!deptMap.has(deptName)) {
      deptMap.set(deptName, { id: slug(deptName), nombre: deptName, esIngreso: !!l.isIncome, lineMap: new Map() });
    }
    const dept = deptMap.get(deptName);
    const key = (l.accountCode || '') + '|' + (l.name || '');
    if (!dept.lineMap.has(key)) {
      dept.lineMap.set(key, { id: l.id, cuenta: l.accountCode || '', nombre: l.name || '', ppto: Array(12).fill(0), real: Array(12).fill(0) });
    }
    const line = dept.lineMap.get(key);
    const m = (l.periodMonth || 1) - 1;
    if (m >= 0 && m < 12) {
      line.ppto[m] += Number(l.budgetedAmount || 0);
      line.real[m] += Number(l.actualAmount || 0);
    }
  }
  return [...deptMap.values()]
    .map((d) => ({ id: d.id, nombre: d.nombre, esIngreso: d.esIngreso, lineas: [...d.lineMap.values()] }))
    .sort((a, b) => (b.esIngreso === a.esIngreso ? 0 : b.esIngreso ? 1 : -1));
}

/** Cómo está un presupuesto. Los que no son borrador ni están cerrados, están vigentes. */
const ESTADO = { draft: 'borrador', closed: 'cerrado' };
const estadoDe = (b) => ESTADO[b.status] ?? 'vigente';

/** Se abre el de este año; `verAnio` cambia a otro sin volver a pedirlos. */
export function useBudget() {
  const [{ list, loading, error }, setState] = useState({ list: [], loading: true, error: null });
  const [anio, verAnio] = useState(() => new Date().getFullYear());
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const budgets = await listBudgets();
      setState({ list: Array.isArray(budgets) ? budgets : (budgets?.content ?? []), loading: false, error: null });
    } catch (err) {
      setState({ list: [], loading: false, error: err });
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const visto = useMemo(() => {
    const current = list.find((b) => b.year === anio) || list[0] || null;
    return {
      depts: current ? toDepts(current) : [],
      budgetId: current?.id ?? null,
      year: current?.year ?? anio,
      estado: current ? estadoDe(current) : null,
      periods: list.map((b) => ({ id: b.id, año: b.year, estado: estadoDe(b), pptoTotal: Number(b.totalBudget || 0), ejec: Number(b.executionPct || 0) })),
    };
  }, [list, anio]);
  return { ...visto, loading, error, reload, verAnio };
}
