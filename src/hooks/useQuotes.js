// Hooks de cotizaciones a cliente y RFQ a proveedor. 100% backend (sin mock).
import i18n from 'i18next';
import { useState, useEffect, useCallback } from 'react';
import { fechaHoraISO } from '../lib/fechas.js';
import { parseConfig } from '../lib/templates.js';
import { listQuotes } from '../api/wave2.js';
import { todasLasPaginas } from '../api/pages.js';

/** «Por confirmar» se guarda en español; se muestra en el idioma activo. */
const porConfirmar = (v) => (!v || v === 'Por confirmar' ? i18n.t('quotes.toConfirm', 'Por confirmar') : v);

function mapItems(items) {
  return (items ?? []).map((i, idx) => ({
    id: i.id ?? idx + 1,
    productId: i.productId ?? null,
    name: i.productName || '',
    qty: Number(i.quantity || 0),
    uom: i.uom || '',
    unitPrice: Number(i.unitPrice || 0),
    discount: Number(i.discount || 0),
    // Medida pedida, la del catálogo al cotizar y si difieren («medida especial»).
    dimensions: i.dimensions ?? null,
    baseDimensions: i.baseDimensions ?? null,
    dimensionUnit: i.dimensionUnit || 'm',
    customSize: Boolean(i.customSize),
    showToClient: i.showToClient !== false,
    sizePricing: i.sizePricing || null,
    // Línea calculada con plantilla: su nombre es la descripción completa
    // («Pérgola 3 × 4.5 m · Techo: Shingle») y guarda con qué se calculó.
    description: i.description || null,
    templateId: i.templateId ?? null,
    templateConfig: parseConfig(i.templateConfig),
  })).map((l) => (l.templateId && l.description ? { ...l, name: l.description } : l));
}

/** «2 × 1.5 × 0.6 m», o '' si la línea no tiene medidas. */
export function formatDimensions(d, unit = 'm') {
  if (!d) return '';
  const partes = [d.height, d.width, d.depth].filter((v) => v != null).map((v) => Number(v).toString());
  return partes.length ? `${partes.join(' × ')} ${unit}` : '';
}

function mapHistory(history) {
  return (history ?? []).map((h) => ({
    ts: h.timestamp ? fechaHoraISO(h.timestamp).slice(0, 16) : '',
    user: h.actor || i18n.t('audit.sistema', 'Sistema'),
    action: h.action,
  }));
}

// Cotización a cliente → shape del componente.
export function mapQuote(q) {
  return {
    backendId: q.id,
    projectId: q.projectId ?? null,
    clientId: q.clientId ?? null,
    id: q.docNumber,
    date: q.quoteDate,
    validUntil: q.validUntil,
    client: { name: q.clientName || '', nit: q.clientNit || '', email: q.clientEmail || '', contact: q.clientContact || '' },
    createdBy: q.createdBy || '',
    status: q.status,
    // Del asistente: «agente» habilita la pestaña de solicitudes del cliente.
    origin: q.origin || null,
    takenBy: q.takenBy || null,
    priceDisplay: q.priceDisplay || 'detailed',
    deliveryAddress: q.deliveryAddress || '',
    // Canal de la conversación que la originó: «whatsapp» habilita el reenvío por ahí.
    channel: q.channel || null,
    conversationRef: q.conversationRef || null,
    // Versión enviada al cliente y su decisión (motivo opcional al rechazar).
    sentVersion: Number(q.sentVersion || 0),
    clientReasonCode: q.clientReasonCode || null,
    clientReasonNote: q.clientReasonNote || null,
    taxRate: q.taxRate == null ? null : Number(q.taxRate),
    // Los precios llevan el IVA dentro: las líneas suman el total.
    pricesIncludeTax: q.pricesIncludeTax === true,
    profitCalcType: q.profitCalcType || 'fixed',
    profitValue: Number(q.profitValue || 0),
    profitAmount: Number(q.profitAmount || 0),
    subtotal: Number(q.subtotal || 0),
    tax: Number(q.tax || 0),
    total: Number(q.total || 0),
    notes: q.notes || '',
    convertedAt: q.convertedAt || null,
    items: mapItems(q.items),
    history: mapHistory(q.history),
  };
}

// RFQ a proveedor → shape del componente.
export function mapRfq(q) {
  return {
    backendId: q.id,
    projectId: q.projectId ?? null,
    id: q.docNumber,
    date: q.quoteDate,
    deadline: q.deadline,
    supplier: { name: q.supplierName || '', nit: q.supplierNit || '', email: q.supplierEmail || '', contact: q.supplierContact || '' },
    createdBy: q.createdBy || '',
    status: q.status,
    leadTime: porConfirmar(q.leadTime),
    paymentTerms: porConfirmar(q.paymentTerms),
    notes: q.notes || '',
    convertedAt: q.convertedAt || null,
    items: mapItems(q.items),
    history: mapHistory(q.history),
  };
}

function makeQuoteHook(partyType, mapper) {
  return function useQuoteList() {
    const [state, setState] = useState({ items: [], loading: true, error: null });
    const reload = useCallback(async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        setState({ items: (await todasLasPaginas(listQuotes, { partyType })).map(mapper), loading: false, error: null });
      } catch (err) {
        setState({ items: [], loading: false, error: err });
      }
    }, []);
    useEffect(() => { reload(); }, [reload]);
    return { ...state, reload };
  };
}

export const useClientQuotes = makeQuoteHook('client', mapQuote);
export const useSupplierRfqs = makeQuoteHook('supplier', mapRfq);
