// Stackline — Estados que el ERP manda como código
//
// En la base el estado viaja en código (`posted`, `received`), que sirve para
// comparar pero no es lo que debe leer una persona. Aquí está el texto y el
// color de cada uno, para que la misma partida u orden diga lo mismo en todas
// las pantallas. Un código nuevo no rompe la vista: se muestra legible y sin color.
import { legible } from './pagos.js';

/** documento → código → [tono de StatusBadge, [clave i18n, texto]] */
const ESTADOS = {
  partida: {
    posted:   ['success', ['accounting.status.posted', 'Registrada']],
    draft:    ['warning', ['common.draft', 'Borrador']],
    reversed: ['neutral', ['accounting.status.reversed', 'Revertida']],
    void:     ['danger',  ['accounting.status.void', 'Anulada']],
  },
  ordenCompra: {
    draft:     ['neutral', ['common.draft', 'Borrador']],
    pending:   ['warning', ['common.pending', 'Pendiente']],
    partial:   ['info',    ['purchases.partial', 'Parcial']],
    received:  ['success', ['purchases.receivedStatus', 'Recibida']],
    cancelled: ['neutral', ['purchases.cancelada', 'Cancelada']],
  },
  conciliacion: {
    open:       ['warning', ['bankrec.status.open', 'Con diferencia']],
    reconciled: ['success', ['bankrec.status.reconciled', 'Conciliada']],
  },
  venta: {
    paid:      ['success', ['billing.status.paid', 'Pagada']],
    pending:   ['warning', ['common.pending', 'Pendiente']],
    cancelled: ['danger',  ['billing.status.void', 'Anulada']],
  },
  dte: {
    autorizado: ['success', ['billing.fel.authorized', 'Autorizado']],
    anulado:    ['danger',  ['billing.fel.voided', 'Anulado']],
    pendiente:  ['warning', ['billing.fel.statePending', 'En proceso']],
    rechazado:  ['danger',  ['billing.fel.stateRejected', 'Rechazado']],
    descartado: ['neutral', ['billing.fel.discarded', 'No se emitió']],
  },
  calidadImportacion: {
    complete:   ['success', ['catalogImport.quality.complete', 'Completa']],
    partial:    ['warning', ['catalogImport.quality.partial', 'Parcial']],
    incomplete: ['warning', ['catalogImport.quality.incomplete', 'Incompleta']],
    failed:     ['danger',  ['catalogImport.quality.failed', 'Fallida']],
  },
  propuestaImportacion: {
    preview:  ['info',    ['catalogImport.batch.preview', 'Por revisar']],
    approved: ['success', ['catalogImport.batch.approved', 'Aprobada']],
    applied:  ['success', ['catalogImport.batch.applied', 'Aplicada']],
    rejected: ['danger',  ['catalogImport.batch.rejected', 'Rechazada']],
  },
};

/**
 * El texto y el color de un estado.
 * @param {keyof typeof ESTADOS} documento
 * @param {string} codigo  el valor tal como viene del ERP
 * @param {function} t     `t` de i18next
 * @returns {{ tone?: string, label: string }}
 */
export function estadoDe(documento, codigo, t) {
  if (!codigo) return { label: '—' };
  const [tone, texto] = ESTADOS[documento][codigo] ?? [];
  return { tone, label: texto ? t(...texto) : legible(codigo) };
}
