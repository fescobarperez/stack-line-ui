import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Switch from './Switch.jsx';
import { createSale } from '../api/pos.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Emite un documento contra el proyecto.
 *
 * Va aquí y no en el POS a propósito: facturar un avance es trabajo de
 * oficina, casi siempre a crédito, y no debería exigir una caja abierta.
 * El backend lo permite desde la 048 —el turno solo es obligatorio si hay
 * dinero de por medio—.
 *
 * El renglón es un servicio con el monto libre: se le factura al cliente lo
 * contratado, no los materiales que se gastaron.
 *
 * `cotizacion` ({ id, total }) propone facturar esa cotización y no todo lo
 * pendiente. `onDone` recibe el documento emitido.
 */
export default function ProjectInvoiceModal({ project, cotizacion = null, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const pending = Number(project.pendingToInvoice) || 0;
  const [form, setForm] = useState({
    amount: pending > 0 ? String(cotizacion ? Math.min(cotizacion.total, pending) : pending) : '',
    credit: true,
    concept: cotizacion ? `Cotización ${cotizacion.id}` : '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const amount = parseFloat(form.amount);
  const excess = amount > 0 && amount > pending;

  const submit = async (e) => {
    e.preventDefault();
    if (!(amount > 0)) {
      pushToast?.(t('projects.amountRequired', 'Indica un monto mayor a cero'), 'danger');
      return;
    }
    setBusy(true);
    try {
      const venta = await createSale({
        clientId: project.clientId,
        projectId: project.id,
        credit: form.credit,
        paymentMethod: form.credit ? 'credito' : 'efectivo',
        items: [{
          productId: null,
          quantity: 1,
          unitPrice: amount,
          concept: form.concept.trim()
            || `${project.code} — avance de proyecto`,
        }],
      });
      pushToast?.(t('projects.invoicedDoc', 'Documento {{doc}} emitido', { doc: venta?.docNumber || '' }), 'success');
      onDone(venta);
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{cotizacion
            ? t('projects.invoiceQuote', 'Facturar cotización {{id}}', { id: cotizacion.id })
            : t('projects.invoice', 'Facturar proyecto')}</h3>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            <div className="detail-row" style={{ marginBottom: 12 }}>
              <span className="detail-label">{t('projects.pendingToInvoice', 'Pendiente de facturar')}</span>
              <span className="mono">{Q(project.pendingToInvoice)}</span>
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">{t('projects.amount', 'Monto')} *</label>
              <input className="field-input mono" type="number" min="0" step="0.01" autoFocus
                value={form.amount} onChange={(e) => set('amount', e.target.value)} />
              {excess && (
                <span className="body-small" style={{ color: 'var(--danger)' }}>
                  {t('projects.overbill', 'Excede lo contratado; puede requerir autorización')}
                </span>
              )}
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">{t('projects.concept', 'Concepto')}</label>
              <input className="field-input" value={form.concept}
                onChange={(e) => set('concept', e.target.value)}
                placeholder={`${project.code} — avance de proyecto`} />
            </div>
            {/* A crédito por defecto: si el dinero entra ahora, el cobro se
                registra aparte y con su propio recibo. */}
            <Switch checked={form.credit} onChange={(v) => set('credit', v)}>
              {t('projects.onCredit', 'A crédito (genera cuenta por cobrar)')}
            </Switch>
          </div>
          <div className="modal-foot">
            <Button variant="ghost" type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button variant="accent" type="submit" disabled={busy}>
              {t('projects.emit', 'Emitir')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
