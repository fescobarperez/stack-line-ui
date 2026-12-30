// Hooks de notas de crédito (devoluciones). 100% backend (sin mock).
import { useState, useEffect, useCallback } from 'react';
import { getReturnableSale, listCreditNotes, searchReturnableSales } from '../api/wave2.js';
import { todasLasPaginas } from '../api/pages.js';

// Backend Response → shape del componente Returns.
export function mapNote(n) {
  return {
    backendId: n.id,
    id: n.docNumber,
    // El documento emitido. Las notas de antes no lo tienen: no movieron
    // saldos, existencias ni partidas.
    documentId: n.documentId ?? null,
    ticketId: n.ticketRef || '',
    clientName: n.clientName || '',
    clientNit: n.clientNit || '',
    date: n.returnDate || '',
    type: n.noteType || 'devolucion',
    reason: n.reason || '',
    refundMethod: n.refundMethod || '',
    amount: Number(n.total || 0),
    tax: n.tax == null ? null : Number(n.tax),
    adjustment: Number(n.adjustment || 0),
    cancelled: n.status === 'cancelled',
    felStatus: n.felStatus || 'pendiente',
    felUuid: n.felUuid || null,
    felError: n.felError || null,
    cashier: n.cashier || '',
    branch: n.branchName || '',
    items: (n.items ?? []).map((i) => ({
      name: i.productName || '',
      unit: i.unit || '',
      qty: Number(i.quantity || 0),
      unitPrice: Number(i.unitPrice || 0),
      total: Number(i.lineTotal ?? (i.quantity || 0) * (i.unitPrice || 0)),
    })),
  };
}

/** Notas que cuentan: ni las anuladas ni las de antes, que no movieron nada. */
export const cuentan = (notes) => notes.filter((n) => !n.cancelled && n.documentId != null);

function rows(page) {
  return Array.isArray(page) ? page : (page?.content ?? []);
}

export function useCreditNotes() {
  const [state, setState] = useState({ items: [], loading: true, error: null });
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      setState({ items: (await todasLasPaginas(listCreditNotes)).map(mapNote), loading: false, error: null });
    } catch (err) {
      setState({ items: [], loading: false, error: err });
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

/**
 * Elegir la venta de una nota: las que coinciden con lo que se escribe (número,
 * cliente o NIT; las más recientes si no se escribe) y el detalle de la elegida.
 */
export function useReturnableSale() {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState([]);
  const [option, setOption] = useState(null);
  const [state, setState] = useState({ sale: null, loading: false, error: null });

  useEffect(() => {
    let vivo = true;
    const timer = setTimeout(() => {
      searchReturnableSales(query.trim())
        .then((r) => { if (vivo) setFound(rows(r)); })
        .catch(() => { if (vivo) setFound([]); });
    }, query ? 250 : 0);
    return () => { vivo = false; clearTimeout(timer); };
  }, [query]);

  const saleId = option?.saleId ?? null;
  useEffect(() => {
    if (saleId == null) { setState({ sale: null, loading: false, error: null }); return undefined; }
    let vivo = true;
    setState({ sale: null, loading: true, error: null });
    getReturnableSale(saleId)
      .then((sale) => { if (vivo) setState({ sale, loading: false, error: null }); })
      .catch((err) => { if (vivo) setState({ sale: null, loading: false, error: err.message }); });
    return () => { vivo = false; };
  }, [saleId]);

  // La elegida se conserva aunque deje de coincidir con lo escrito.
  const options = option && !found.some((x) => x.saleId === option.saleId) ? [option, ...found] : found;
  const choose = (id) => setOption(id == null || id === '' ? null : options.find((x) => String(x.saleId) === String(id)) || null);

  return { ...state, options, setQuery, choose, chosenId: saleId };
}
