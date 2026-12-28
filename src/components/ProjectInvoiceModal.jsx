import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import AuthorizationDialog from './AuthorizationDialog.jsx';
import Button from './Button.jsx';
import Switch from './Switch.jsx';
import { getClient } from '../api/partners.js';
import { createSale, listCashRegisters } from '../api/pos.js';
import { sessionUser } from '../api/auth.js';
import useAuthorization from '../hooks/useAuthorization.js';
import { usoDelCredito } from '../lib/clients.js';
import { hoyISO } from '../lib/fechas.js';
import { PAYMENT_METHODS } from '../lib/pagoDividido.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Emite un documento contra el proyecto.
 *
 * Va aquí y no en el POS a propósito: facturar un avance es trabajo de
 * oficina, casi siempre a crédito, y no debería exigir una caja abierta. Solo
 * de contado hace falta el turno de quien la emite: el dinero entra a su caja.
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
    method: 'efectivo',
    concept: cotizacion ? `Cotización ${cotizacion.id}` : '',
  });
  const [busy, setBusy] = useState(false);
  const { require: requireAuth, prompt, conservar, olvidar } = useAuthorization();
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // El turno de quien factura, abierto hoy: undefined mientras se busca, null si no hay.
  const [turno, setTurno] = useState(undefined);
  useEffect(() => {
    if (form.credit) return undefined;
    let vigente = true;
    const yo = sessionUser()?.id;
    listCashRegisters('open')
      .then((filas) => { if (vigente) setTurno((filas || []).find((r) => r.status === 'open' && r.userId === yo && r.businessDate === hoyISO()) ?? null); })
      .catch((err) => { if (vigente) { setTurno(null); pushToast?.(err.message, 'danger'); } });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.credit]);

  const amount = parseFloat(form.amount);
  const excess = amount > 0 && amount > pending;

  // Facturar por encima de lo contratado también se autoriza, y se mide como en
  // el ERP: lo ya facturado más esta factura.
  const autorizarContrato = async () => {
    const contratado = Number(project.contracted) || 0;
    if (contratado <= 0) return { granted: true, id: null };
    const facturado = Number(project.invoiced) || 0;
    return requireAuth({
      type: 'project_overbill', amount, currency: project.currency,
      percent: Number((((facturado + amount) / contratado) * 100).toFixed(3)),
      payload: {
        projectId: project.id, code: project.code, name: project.name,
        concepto: form.concept.trim(), contracted: contratado, invoiced: facturado,
      },
      reference: project.code,
    });
  };

  // El ERP detiene la factura que pasa del límite de crédito: se pide la
  // autorización antes de emitir. Con qué porcentaje hace falta lo decide el motor.
  const autorizarCredito = async () => {
    if (!form.credit || !project.clientId) return { granted: true, id: null };
    const cliente = await getClient(project.clientId);
    const uso = usoDelCredito(cliente, amount);
    if (uso == null) return { granted: true, id: null };
    return requireAuth({
      type: 'credit_limit', amount, percent: uso,
      payload: {
        clienteId: cliente.id, cliente: cliente.name, limite: Number(cliente.creditLimit), saldo: Number(cliente.balance) || 0,
        concepto: `${project.code} · ${project.name}`,
      },
      reference: project.code,
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!(amount > 0)) {
      pushToast?.(t('projects.amountRequired', 'Indica un monto mayor a cero'), 'danger');
      return;
    }
    setBusy(true);
    try {
      const contrato = await autorizarContrato();
      if (!contrato.granted) {
        if (contrato.pending) {
          pushToast?.(t('projects.overbillPending', 'Excede lo contratado. Se envió a autorización de {{level}}.', { level: contrato.level }), '');
        }
        return;
      }
      conservar(contrato);
      const credito = await autorizarCredito();
      if (!credito.granted) {
        if (credito.pending) {
          pushToast?.(t('projects.creditPending', 'Supera el límite de crédito del cliente. Se envió a autorización de {{level}}.', { level: credito.level }), '');
        }
        return;
      }
      conservar(credito);
      const venta = await createSale({
        authorizationId: contrato.id,
        creditAuthorizationId: credito.id,
        clientId: project.clientId,
        projectId: project.id,
        credit: form.credit,
        paymentMethod: form.credit ? 'credito' : form.method,
        ...(form.credit ? {} : { cashRegisterId: turno.id, branchId: turno.branchId }),
        items: [{
          productId: null,
          quantity: 1,
          unitPrice: amount,
          concept: form.concept.trim()
            || `${project.code} — avance de proyecto`,
        }],
      });
      pushToast?.(t('projects.invoicedDoc', 'Documento {{doc}} emitido', { doc: venta?.docNumber || '' }), 'success');
      olvidar();
      onDone(venta);
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally { setBusy(false); }
  };

  return (
    <>
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal project-invoice" onClick={(e) => e.stopPropagation()}>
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
            {!form.credit && turno && (
              <div className="field cash-invoice">
                <label className="field-label">{t('projects.payForm', 'Forma de pago')}</label>
                <Autocomplete value={form.method} onChange={(id) => set('method', String(id))} allowClear={false}
                  options={PAYMENT_METHODS.map((m) => ({ id: m.id, name: etiquetaMetodoPago(m.id, t) }))}
                  emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('projects.payForm', 'Forma de pago')} />
                <div className="cfg-hint">{t('projects.cashShift', 'Entra a tu turno abierto en {{caja}}.', { caja: turno.cashPointName || turno.branchName || `#${turno.id}` })}</div>
              </div>
            )}
            {!form.credit && turno === null && (
              <div className="cfg-hint cash-invoice" role="alert">
                {t('projects.noShift', 'Para facturar de contado abre primero tu turno en Caja y Cortes. Si el dinero todavía no entra, déjala a crédito.')}
              </div>
            )}
          </div>
          <div className="modal-foot">
            <Button variant="ghost" type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button variant="accent" type="submit" disabled={busy || (!form.credit && !turno)}>
              {t('projects.emit', 'Emitir')}
            </Button>
          </div>
        </form>
      </div>
    </div>
    <AuthorizationDialog prompt={prompt} />
    </>
  );
}
