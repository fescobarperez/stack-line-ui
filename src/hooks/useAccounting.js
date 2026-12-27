// Hooks de contabilidad y FEL. 100% datos reales del backend (sin fallback a mock).
import { useState, useEffect, useCallback } from 'react';
import {
  listAccounts, listJournalEntries, listPeriods,
  getBalanceSheet, getIncomeStatement,
  getLedgerTrialBalance, getAccountLedger,
} from '../api/accounting.js';
import { useConsulta } from './useConsulta.js';
import { useHistorial } from './useHistorial.js';

function rows(page) {
  return Array.isArray(page) ? page : (page?.content ?? []);
}

function makeHook(fetcher) {
  return function useList() {
    const [state, setState] = useState({ items: [], loading: true, error: null });
    const reload = useCallback(async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        setState({ items: rows(await fetcher()), loading: false, error: null });
      } catch (err) {
        setState({ items: [], loading: false, error: err });
      }
    }, []);
    useEffect(() => { reload(); }, [reload]);
    return { ...state, reload };
  };
}

export const useAccounts = makeHook(listAccounts);
// El backend devuelve entryDate/entryType; la pantalla lee date/type. Sin este
// mapeo la fecha salía como "undefi" (fmtDate sobre undefined).
function mapEntry(e) {
  return {
    ...e,
    date: e.entryDate ?? e.date ?? null,
    type: e.entryType ?? e.type ?? 'manual',
    // El backend manda accountName; la pantalla lee `name`. Mismo desajuste
    // que entryDate: sin esto el nombre de la cuenta salía vacío.
    lines: (e.lines ?? []).map((l) => ({ ...l, name: l.accountName ?? l.name ?? null })),
  };
}
export const useJournalEntries = () => useHistorial(listJournalEntries, { mapa: mapEntry });

// Períodos contables con recarga, para la pantalla que los cierra y abre.
export const usePeriodList = makeHook(listPeriods);

// Períodos contables (para selectores).
export function usePeriods() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    listPeriods()
      .then((r) => setItems(rows(r)))
      .catch(() => setItems([]));
  }, []);
  return items;
}

// Estados financieros del período (balance general + estado de resultados) del backend.
const SIN_ESTADOS = { balanceSheet: null, incomeStatement: null };
export function useFinancialStatements(periodId) {
  const { data, ...estado } = useConsulta(useCallback(async () => {
    const [balanceSheet, incomeStatement] = await Promise.all([getBalanceSheet(periodId), getIncomeStatement(periodId)]);
    return { balanceSheet, incomeStatement };
  }, [periodId]), SIN_ESTADOS);
  return { ...data, ...estado };
}

// Balance de comprobación (con apertura) del backend.
export function useLedgerTrialBalance(periodId) {
  return useConsulta(useCallback(() => getLedgerTrialBalance(periodId), [periodId]));
}

// Mayor (movimientos con saldo corrido) de una cuenta, del backend. Sin cuenta no hay nada que pedir.
export function useAccountLedger(accountId, periodId) {
  return useConsulta(useCallback(async () => (accountId == null ? null : getAccountLedger(accountId, periodId)), [accountId, periodId]));
}
