// Stackline — Proyectos
//
// Proyecto central: seguimiento de rentabilidad, materiales y cotizaciones ancladas.
//
//   Contratado    lo vendido, congelado al convertir la cotización
//   Ejecutado     costo real ya incurrido
//   Comprometido  pedido y aún sin facturar (capa 3)
//   Cobrado       adelantos y pagos recibidos (capa 5)
//
// El margen proyectado descuenta lo comprometido: con una sola cifra de gasto
// el sobrecosto se ve cuando ya ocurrió.
import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import Switch from '../components/Switch.jsx';
import Button from '../components/Button.jsx';
import ActionMenu from '../components/ActionMenu.jsx';
import InlineCreate from '../components/InlineCreate.jsx';
import DataTable from '../components/DataTable.jsx';
import StatCard from '../components/StatCard.jsx';
import { useProjects, useAging } from '../hooks/useOperations.js';
import { getProject, createProject, duplicateProject, addProjectCost, deleteProjectCost, listExpenseAccounts, setProjectCostCenter, setProjectStatus } from '../api/projects.js';
import { createPayment, listPaymentAccounts } from '../api/receivables.js';
import { printReceipt } from '../lib/receipt.js';
import { consumeMaterial } from '../api/projects.js';
import ProjectMaterialsPanel from '../components/ProjectMaterialsPanel.jsx';
import VariationCard from '../components/VariationCard.jsx';
import ProjectInvoiceModal from '../components/ProjectInvoiceModal.jsx';
import ReturnMaterialModal from '../components/ReturnMaterialModal.jsx';
import DatePicker from '../components/DatePicker.jsx';
import CostCenterPicker from '../components/CostCenterPicker.jsx';
import { CostCompositionChart, CashflowChart, gastosDe } from '../components/ProjectInsightCharts.jsx';
import QuoteBuilderModal from '../components/QuoteBuilderModal.jsx';
import { useProducts } from '../hooks/useCatalog.js';
import Autocomplete from '../components/Autocomplete.jsx';
import BankAmountField from '../components/BankAmountField.jsx';
import { getProjectMaterials } from '../api/projectMaterials.js';
import { useBranches, useClients } from '../hooks/useMasters.js';
import { createClient } from '../api/partners.js';
import useAuthorization from '../hooks/useAuthorization.js';
import AuthorizationDialog from '../components/AuthorizationDialog.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { monedaAparte } from '../lib/movimientosBanco.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = (n) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });
// El margen lo calcula el backend y aquí solo se lee. Antes se recalculaba
// sumando materialsCost al ejecutado, y eso contaba dos veces el material que
// ya estaba dentro del ejecutado: la lista mostraba −200 donde el backend
// decía +600 sobre el mismo proyecto.
const projectCost = (project) => Number(project.executed || 0);
const projectMargin = (project) => Number(project.margin || 0);

// Debe coincidir con BANK_METHODS de PaymentService.
const NEEDS_BANK = new Set(['transferencia', 'deposito']);
// Métodos que entran a una cuenta de caja (no a un banco). El cheque se trata
// como caja: está en la gaveta hasta que se deposite.
const CASH_METHODS = new Set(['efectivo', 'cheque']);

const STATUS = {
  draft:     { get label() { return i18n.t('common.draft', 'Borrador'); },  variant: 'neutral' },
  open:      { get label() { return i18n.t('projects.abierto', 'Abierto'); },   variant: 'success' },
  closed:    { get label() { return i18n.t('projects.cerrado', 'Cerrado'); },   variant: 'neutral' },
  cancelled: { get label() { return i18n.t('common.cancelled', 'Cancelado'); }, variant: 'danger'  },
};

const SOURCES = {
  purchase: { get label() { return i18n.t('projects.compra', 'Compra'); },        icon: 'truck'    },
  material: { get label() { return i18n.t('projects.materiaPrima', 'Materia prima'); }, icon: 'box'      },
  labor:    { get label() { return i18n.t('projects.manoDeObra', 'Mano de obra'); },  icon: 'users'    },
  other:    { get label() { return i18n.t('projects.otro', 'Otro'); },          icon: 'receipt'  },
};

// ── Modal: gasto registrado a mano ──────────────────────────────────────────
export function CostModal({ project, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const { require: requireAuth, prompt: authPrompt, conservar } = useAuthorization();
  const [form, setForm] = useState({
    source: 'labor', amount: '', description: '', costDate: '',
    paidWith: 'caja', cashAccountId: '', bankAccountId: '', bankAmount: '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // De dónde puede salir el dinero lo decide el ERP; se propone la caja de su plantilla.
  const [cuentas, setCuentas] = useState({ banks: [], cash: [], error: null });
  useEffect(() => {
    let vigente = true;
    listExpenseAccounts()
      .then((r) => {
        if (!vigente) return;
        setCuentas({ banks: r?.banks ?? [], cash: r?.cash ?? [], error: null });
        setForm((f) => ({ ...f, cashAccountId: f.cashAccountId || String(r?.cash?.[0]?.id ?? '') }));
      })
      .catch((err) => { if (vigente) setCuentas({ banks: [], cash: [], error: err.message }); });
    return () => { vigente = false; };
  }, []);
  const deBanco = form.paidWith === 'banco';
  const aparte = deBanco ? monedaAparte(cuentas.banks, form.bankAccountId) : null;

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) { pushToast?.(t('projects.amountRequired', 'Indica un monto mayor a cero'), 'danger'); return; }
    if (deBanco && !form.bankAccountId) { pushToast?.(t('projects.pickBank', 'Elige de qué cuenta bancaria salió el dinero'), 'danger'); return; }
    if (aparte && !(Number(form.bankAmount) > 0)) {
      pushToast?.(t('banks.fx.missingOut', 'Escribe cuánto salió de la cuenta, en {{moneda}}', { moneda: aparte }), 'danger');
      return;
    }
    setBusy(true);
    try {
      const auth = await authorizeIfNeeded(requireAuth, project, amount,
        form.description.trim() || SOURCES[form.source]?.label);
      if (!auth.granted) {
        pushToast?.(auth.pending
          ? t('projects.authPending', 'Gasto enviado a autorización')
          : t('projects.authDenied', 'Gasto no autorizado'), 'danger');
        return;
      }
      conservar(auth);   // si falla, reintentar no vuelve a pedir la contraseña
      await addProjectCost(project.id, {
        source: form.source, amount,
        description: form.description.trim() || null,
        costDate: form.costDate || null,
        authorizationId: auth.id,
        paidWith: form.paidWith,
        cashAccountId: form.paidWith === 'caja' && form.cashAccountId ? Number(form.cashAccountId) : null,
        bankAccountId: deBanco ? Number(form.bankAccountId) : null,
        bankAmount: aparte ? Number(form.bankAmount) : null,
      });
      pushToast?.(t('projects.costAdded', 'Gasto registrado'), 'success');
      onDone();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('projects.addCost', 'Registrar gasto')}</h3>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            <div className="field-row">
              <div className="field">
                <label className="field-label">{t('projects.source', 'Origen')}</label>
                <Autocomplete value={form.source} onChange={(id) => set('source', id == null ? '' : String(id))}
                  options={Object.entries(SOURCES).map(([k, v]) => ({ id: k, name: v.label }))}
                  allowClear={false} emptyText={t('projects.sinOrigenes', 'Sin orígenes')} aria-label={t('projects.origenDelCargo', 'Origen del gasto')} />
              </div>
              <div className="field">
                <label className="field-label">{t('projects.amount', 'Monto')} *</label>
                <input className="field-input mono" type="number" min="0" step="0.01" autoFocus
                  value={form.amount} onChange={(e) => set('amount', e.target.value)} />
              </div>
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">{t('common.description', 'Descripción')}</label>
              <input className="field-input" value={form.description}
                onChange={(e) => set('description', e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label className="field-label">{t('projects.costDate', 'Fecha')}</label>
                <DatePicker value={form.costDate} onChange={(iso) => set('costDate', iso)}
                  aria-label={t('projects.costDate', 'Fecha')} />
              </div>
              <div className="field">
                <label className="field-label">{t('projects.paidWith', '¿De dónde salió el dinero?')}</label>
                <Autocomplete value={form.paidWith} onChange={(id) => set('paidWith', String(id))} allowClear={false}
                  options={[
                    { id: 'caja', name: t('projects.paidCash', 'De caja') },
                    { id: 'banco', name: t('projects.paidBank', 'De un banco') },
                    { id: 'registrado', name: t('projects.paidPosted', 'Ya está en contabilidad') },
                  ]}
                  emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('projects.paidWith', '¿De dónde salió el dinero?')} />
              </div>
            </div>
            {deBanco && (
              <div className="field">
                <label className="field-label">{t('projects.bankAccount', 'Cuenta bancaria')} *</label>
                <Autocomplete value={form.bankAccountId} onChange={(id) => set('bankAccountId', id == null ? '' : String(id))}
                  options={cuentas.banks.map((a) => ({ id: a.id, name: a.name }))} placeholder={t('common.select', 'Seleccionar…')}
                  emptyText={t('projects.noBankAccounts', 'Sin cuentas bancarias')} aria-label={t('projects.bankAccount', 'Cuenta bancaria')} />
              </div>
            )}
            {aparte && <BankAmountField moneda={aparte} monto={form.amount} valor={form.bankAmount} onChange={(v) => set('bankAmount', v)} sale />}
            {/* Con una sola caja no hay nada que elegir. */}
            {form.paidWith === 'caja' && cuentas.cash.length > 1 && (
              <div className="field">
                <label className="field-label">{t('projects.cashAccount', 'Cuenta de caja')}</label>
                <Autocomplete value={form.cashAccountId} onChange={(id) => set('cashAccountId', id == null ? '' : String(id))} allowClear={false}
                  options={cuentas.cash.map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                  emptyText={t('projects.noCashAccounts', 'Sin cuentas de caja')} aria-label={t('projects.cashAccount', 'Cuenta de caja')} />
              </div>
            )}
            <div className="cfg-hint">{cuentas.error
              || (form.paidWith === 'registrado'
                ? t('projects.paidPostedHint', 'Solo baja el margen del proyecto: no hace otra partida. Úsalo para sueldos de la planilla.')
                : form.source === 'labor'
                  ? t('projects.paidLaborHint', 'Hace su partida en Contabilidad. Si es de tu planilla, elige «Ya está en contabilidad»: el cierre ya la registró.')
                  : t('projects.paidHint', 'Baja el margen del proyecto y hace su partida en Contabilidad.'))}</div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={busy}>
              {t('common.save', 'Guardar')}
            </Button>
          </div>
        </form>
      </div>
      <AuthorizationDialog prompt={authPrompt} />
    </div>
  );
}

/**
 * Pide autorización si el cargo llevaría el proyecto sobre el umbral.
 * El porcentaje se calcula igual que en el backend (ejecutado + nuevo sobre
 * contratado); el motor decide si hace falta y de qué nivel.
 */
async function authorizeIfNeeded(requireAuth, project, amount, concepto) {
  const contracted = Number(project.contracted || 0);
  if (!(contracted > 0) || !(amount > 0)) return { granted: true, id: null };
  const pct = ((Number(project.executed || 0) + amount) / contracted) * 100;
  const auth = await requireAuth({
    type: 'project_overrun',
    amount, currency: project.currency, percent: Number(pct.toFixed(3)),
    payload: {
      projectId: project.id, code: project.code, name: project.name, amount, concepto,
      contracted: Number(project.contracted), executed: Number(project.executed || 0),
    },
    reference: project.code,
  });
  return auth;
}

// ── Modal: consumo de materia prima ─────────────────────────────────────────
// El costo se toma del promedio de bodega en el momento del consumo, no de la
// compra: si se imputara la compra, el primer proyecto cargaría con el lote
// entero y los siguientes consumirían gratis.
function ConsumeModal({ project, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const { require: requireAuth, prompt: authPrompt, conservar } = useAuthorization();
  const { items: rawMaterials, loading } = useProducts({ itemType: 'raw_material' });
  // Lo que se fabrica bajo pedido no está en bodega: el ERP rechaza consumirlo.
  const materials = rawMaterials.filter((m) => m.tracksStock !== false);
  const { items: branches } = useBranches();
  const [form, setForm] = useState({ productId: '', branchId: '', quantity: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const chosen = materials.find((m) => String(m.id) === String(form.productId));
  const unitCost = chosen ? Number(chosen.avgCost || chosen.cost || 0) : 0;
  const estimate = unitCost * (parseFloat(form.quantity) || 0);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.productId || !form.branchId) {
      pushToast?.(t('projects.pickMaterial', 'Elige el material y la sucursal'), 'danger'); return;
    }
    setBusy(true);
    try {
      const auth = await authorizeIfNeeded(requireAuth, project, estimate,
        `${chosen?.name ?? ''} × ${form.quantity}`);
      if (!auth.granted) {
        pushToast?.(auth.pending
          ? t('projects.consumeAuthPending', 'Consumo enviado a autorización')
          : t('projects.consumeAuthDenied', 'Consumo no autorizado'), 'danger');
        return;
      }
      conservar(auth);   // si falla, reintentar no vuelve a pedir la contraseña
      await consumeMaterial(project.id, {
        productId: Number(form.productId),
        branchId: Number(form.branchId),
        quantity: parseFloat(form.quantity),
        notes: form.notes || null,
        authorizationId: auth.id,
      });
      pushToast?.(t('projects.consumed', 'Consumo registrado'), 'success');
      onDone();
    } catch (err) {
      // El backend rechaza si no hay existencias suficientes.
      pushToast?.(err.message, 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('projects.consumeMaterial', 'Consumir materia prima')}</h3>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {!loading && materials.length === 0 && (
              <div className="alert" style={{ marginBottom: 12 }}>
                <Icon name="alert" size={16} />
                {t('projects.noMaterials', 'No hay materia prima que controle existencias en Inventario.')}
              </div>
            )}
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">{t('projects.material', 'Material')} *</label>
              <Autocomplete
                value={form.productId}
                onChange={(id) => set('productId', id == null ? '' : String(id))}
                options={materials.map((m) => ({ id: m.id, name: `${m.sku} · ${m.name}` }))}
                placeholder={t('common.select', 'Seleccionar…')}
                emptyText={t('projects.noMaterialsShort', 'Sin materiales')}
                aria-label={t('common.product', 'Producto')} />
            </div>
            {/* El material se queda a lo ancho: la opción es "SKU · nombre" y
                a media fila se corta. Bodega y cantidad sí caben en pareja. */}
            <div className="field-row">
              <div className="field">
                <label className="field-label">{t('projects.warehouse', 'Bodega / sucursal')} *</label>
                <Autocomplete
                  value={form.branchId}
                  onChange={(id) => set('branchId', id == null ? '' : String(id))}
                  options={branches.map((b) => ({ id: b.id, name: b.name }))}
                  placeholder={t('common.select', 'Seleccionar…')}
                  emptyText={t('common.noBranches', 'Sin sucursales')}
                  aria-label={t('common.branch', 'Sucursal')} />
              </div>
              <div className="field">
                <label className="field-label">{t('projects.quantity', 'Cantidad')} *</label>
                <input className="field-input mono" type="number" min="0" step="0.001"
                  value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
              </div>
            </div>
            {chosen && (
              <div className="detail-row" style={{ marginBottom: 12 }}>
                <span className="detail-label">{t('projects.estimatedCost', 'Costo estimado')}</span>
                <span className="mono">{Q(estimate)} <span className="muted">({Q(unitCost)} / {chosen.unit})</span></span>
              </div>
            )}
            <div className="field">
              <label className="field-label">{t('common.notes', 'Notas')}</label>
              <input className="field-input" value={form.notes}
                onChange={(e) => set('notes', e.target.value)} />
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={busy || !materials.length}>
              {t('common.save', 'Guardar')}
            </Button>
          </div>
        </form>
      </div>
      <AuthorizationDialog prompt={authPrompt} />
    </div>
  );
}

// ── Modal: cobro del cliente ────────────────────────────────────────────────
// Sin modalidad impuesta: adelanto antes de empezar, cobros por avance o uno
// solo al final. El sistema registra y muestra el pendiente; la disciplina la
// pone el usuario.
/**
 * Se abre solo cuando el backend rechaza el cierre por costo sin facturar.
 * No se pide la justificación de entrada: en el caso normal —todo facturado—
 * cerrar es un clic y no hay nada que justificar.
 */
function CloseNoteModal({ reason, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await onConfirm(note.trim()); } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('projects.closeAnyway', 'Terminar con costo sin facturar')}</h3>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            <p className="body-small" style={{ margin: '0 0 14px', color: 'var(--muted)' }}>{reason}</p>
            <div className="field">
              <label className="field-label">{t('projects.closeNote', 'Justificación')} *</label>
              <textarea className="field-input" rows={3} autoFocus value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('projects.closeNotePh', 'Garantía absorbida, descuento pactado…')} />
            </div>
          </div>
          <div className="modal-foot">
            <Button variant="ghost" type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button variant="accent" type="submit" disabled={busy || !note.trim()}>
              {t('projects.close', 'Cerrar proyecto')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PaymentModal({ project, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    amount: '', method: 'efectivo', reference: '', paymentDate: '',
    bankAccountId: '', cashAccountId: '', saleId: '', bankAmount: '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const [cuentas, setCuentas] = useState({ banks: [], cash: [], cargando: true, error: null });

  // Las cuentas las decide el ERP, igual que al cobrar desde Cuentas por Cobrar.
  // Se propone la primera caja, que es la de la plantilla de Partidas automáticas.
  useEffect(() => {
    let vigente = true;
    listPaymentAccounts()
      .then((r) => {
        if (!vigente) return;
        const cash = r?.cash ?? [];
        setCuentas({ banks: r?.banks ?? [], cash, cargando: false, error: null });
        setForm((f) => ({ ...f, cashAccountId: f.cashAccountId || (cash[0] ? String(cash[0].id) : '') }));
      })
      .catch((err) => { if (vigente) setCuentas({ banks: [], cash: [], cargando: false, error: err.message }); });
    return () => { vigente = false; };
  }, []);

  // La cuenta elegida, si no está en quetzales: también se dice cuánto entró en su moneda.
  const aparte = NEEDS_BANK.has(form.method) ? monedaAparte(cuentas.banks, form.bankAccountId) : null;

  // Documentos abiertos de este cliente. Aplicar el cobro a uno hace que baje
  // la antigüedad de ese documento; dejarlo "a cuenta" baja el saldo del
  // cliente pero no señala cuál factura se está pagando.
  const { data: aging } = useAging();
  const openDocs = ((aging?.invoices) || []).filter((i) => i.clientId === project.clientId);

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) { pushToast?.(t('projects.amountRequired', 'Indica un monto mayor a cero'), 'danger'); return; }
    if (aparte && !(Number(form.bankAmount) > 0)) {
      pushToast?.(t('banks.fx.missingIn', 'Escribe cuánto entró a la cuenta, en {{moneda}}', { moneda: aparte }), 'danger');
      return;
    }
    setBusy(true);
    try {
      // Es un cobro del cliente además de un cobro del proyecto: aparece en CxC
      // y descuenta su saldo, igual que cualquier otro pago.
      await createPayment({
        clientId: project.clientId,
        projectId: project.id,
        saleId: form.saleId ? Number(form.saleId) : null,
        amount,
        paymentDate: form.paymentDate || hoyISO(),
        method: form.method,
        reference: form.reference || null,
        // Solo la cuenta del método elegido: al cambiar de método, la otra se queda en el formulario.
        bankAccountId: NEEDS_BANK.has(form.method) && form.bankAccountId ? Number(form.bankAccountId) : null,
        cashAccountId: CASH_METHODS.has(form.method) && form.cashAccountId ? Number(form.cashAccountId) : null,
        bankAmount: aparte ? Number(form.bankAmount) : null,
      });
      pushToast?.(t('projects.paymentAdded', 'Cobro registrado'), 'success');
      onDone();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('projects.addPayment', 'Registrar cobro')}</h3>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            <div className="detail-row" style={{ marginBottom: 12 }}>
              <span className="detail-label">{t('projects.pendingToCollect', 'Pendiente de cobrar')}</span>
              <span className="mono">{Q(project.pendingToCollect)}</span>
            </div>
            <div className="field-row">
              <div className="field">
                <label className="field-label">{t('projects.amount', 'Monto')} *</label>
                <input className="field-input mono" type="number" min="0" step="0.01" autoFocus
                  value={form.amount} onChange={(e) => set('amount', e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label">{t('projects.method', 'Método')}</label>
                <Autocomplete value={form.method}
                  onChange={(id) => set('method', id == null ? '' : String(id))}
                  options={[{ id: 'efectivo', name: t('projects.efectivo', 'Efectivo') }, { id: 'transferencia', name: t('projects.transferencia', 'Transferencia') }, { id: 'deposito', name: t('projects.deposito', 'Depósito') }, { id: 'cheque', name: t('projects.cheque', 'Cheque') }, { id: 'tarjeta', name: t('projects.tarjeta', 'Tarjeta') }]}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('projects.metodoDePago', 'Método de pago')} />
              </div>
            </div>
            {/* El backend exige la cuenta en transferencia y depósito: sin ella
                el cobro baja CxC pero no aparece en ningún extracto. */}
            {NEEDS_BANK.has(form.method) && (
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label">{t('projects.bankAccount', 'Cuenta bancaria')} *</label>
                <Autocomplete
                  value={form.bankAccountId}
                  onChange={(id) => set('bankAccountId', id == null ? '' : String(id))}
                  options={cuentas.banks.map((a) => ({ id: a.id, name: a.name }))}
                  placeholder={t('common.select', 'Seleccionar…')}
                  emptyText={t('projects.noBankAccounts', 'Sin cuentas bancarias')}
                  aria-label={t('projects.bankAccount', 'Cuenta bancaria')} />
              </div>
            )}
            {aparte && <BankAmountField moneda={aparte} monto={form.amount} valor={form.bankAmount} onChange={(v) => set('bankAmount', v)} />}
            {/* Efectivo y cheque entran a una cuenta de caja. Elegir cuál es lo
                que resuelve el error 'posting.cash' sin ir a Configuración: la
                cuenta elegida es contra la que se asienta el débito del cobro. */}
            {CASH_METHODS.has(form.method) && (
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label">{t('projects.cashAccount', 'Cuenta de caja')}</label>
                {cuentas.cargando || cuentas.cash.length > 0 ? (
                  <Autocomplete
                    value={form.cashAccountId}
                    onChange={(id) => set('cashAccountId', id == null ? '' : String(id))}
                    options={cuentas.cash.map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                    allowClear={false}
                    emptyText={t('projects.noCashAccounts', 'Sin cuentas de caja')}
                    aria-label={t('projects.cashAccount', 'Cuenta de caja')} />
                ) : (
                  <div className="field-hint" style={{ color: 'var(--danger)' }}>
                    {cuentas.error || t('projects.noCashAccount', 'No hay cuentas de caja habilitadas. Créalas junto a Caja en Contabilidad → Plan de cuentas.')}
                  </div>
                )}
              </div>
            )}
            {/* Aplicar a un documento hace que baje la antigüedad de ESA
                factura. Sin documento el cobro queda a cuenta: baja el saldo
                del cliente pero no dice cuál factura se está pagando. */}
            {openDocs.length > 0 && (
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label">{t('projects.applyTo', 'Aplicar a documento')}</label>
                <Autocomplete
                  value={form.saleId}
                  onChange={(id) => set('saleId', id == null ? '' : String(id))}
                  options={openDocs.map((d) => ({
                    id: d.saleId, name: t('projects.pendiente', '{{docNumber}} · pendiente {{outstanding}}', { docNumber: d.docNumber, outstanding: Q(d.outstanding) }),
                  }))}
                  placeholder={t('projects.onAccount', 'A cuenta (sin documento)')}
                  emptyText={t('projects.noOpenDocs', 'Sin documentos pendientes')}
                  aria-label={t('projects.document', 'Documento')} />
              </div>
            )}
            {!form.saleId && (
              <div className="cfg-hint pay-advance">{t('projects.advanceHint', 'Lo que pague sin deberlo queda como anticipo y se descuenta solo al facturarle a crédito.')}</div>
            )}
            <div className="field-row" style={{ marginBottom: 0 }}>
              <div className="field">
                <label className="field-label">{t('projects.reference', 'Referencia')}</label>
                <input className="field-input" value={form.reference}
                  onChange={(e) => set('reference', e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label">{t('common.date', 'Fecha')}</label>
                <DatePicker value={form.paymentDate} onChange={(iso) => set('paymentDate', iso)}
                  aria-label={t('common.date', 'Fecha')} />
              </div>
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={busy}>
              {t('common.save', 'Guardar')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateClientInline({ onCreated, onCancel, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', nit: 'CF', phone: '' });
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      pushToast?.(t('projects.indicaElNombreDelCliente', 'Indica el nombre del cliente'), 'danger');
      return;
    }
    setBusy(true);
    try {
      const created = await createClient({
        name: form.name.trim(), nit: form.nit.trim() || 'CF', clientType: 'CF',
        phone: form.phone.trim() || null, address: null, email: null,
        creditLimit: 0, paymentTerms: 0, status: 'active',
      });
      if (!created?.id) throw new Error(t('projects.elClienteFueCreadoPeroLa', 'El cliente fue creado, pero la respuesta no devolvió su identificador'));
      onCreated({ ...created, name: created.name || form.name.trim(), nit: created.nit || form.nit.trim() || 'CF' });
    } catch (error) {
      pushToast?.(t('projects.noSePudoCrearElCliente', 'No se pudo crear el cliente: {{message}}', { message: error.message }), 'danger');
    } finally { setBusy(false); }
  };

  return (
    <InlineCreate title={t('projects.crearCliente', 'Crear cliente')} onSubmit={submit} onCancel={onCancel} busy={busy} submitLabel={t('projects.saveClient', 'Guardar cliente')}>
      <div className="field-row">
        <div className="field"><label>{t('projects.nombre', 'Nombre *')}</label><input autoFocus value={form.name} onChange={(event) => set('name', event.target.value)} placeholder={t('projects.ejPerezYAsociados', 'Ej. Pérez y Asociados')} /></div>
        <div className="field"><label>NIT</label><input className="mono" value={form.nit} onChange={(event) => set('nit', event.target.value)} placeholder="CF" /></div>
      </div>
      <div className="field" style={{ marginTop: 10 }}><label>{t('common.phone', 'Teléfono')}</label><input value={form.phone} onChange={(event) => set('phone', event.target.value)} /></div>
    </InlineCreate>
  );
}

function CreateProjectModal({ clients, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', clientId: '', costCenterId: null });
  const [availableClients, setAvailableClients] = useState(clients);
  const [creatingClient, setCreatingClient] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAvailableClients(clients); }, [clients]);

  const submit = async (event) => {
    event?.preventDefault();
    if (!form.name.trim() || !form.clientId) {
      pushToast?.(t('projects.indicaElNombreDelProyectoY', 'Indica el nombre del proyecto y el cliente'), 'danger');
      return;
    }
    setBusy(true);
    try {
      await createProject({ name: form.name.trim(), clientId: Number(form.clientId), startDate: hoyISO(), costCenterId: form.costCenterId });
      pushToast?.(t('projects.proyectoCreado', 'Proyecto creado'), 'success');
      onDone();
    } catch (error) { pushToast?.(error.message, 'danger'); }
    finally { setBusy(false); }
  };

  const handleClientCreated = (client) => {
    setAvailableClients((current) => [client, ...current.filter((item) => item.id !== client.id)]);
    setForm((current) => ({ ...current, clientId: String(client.id) }));
    setCreatingClient(false);
    pushToast?.(t('projects.clienteCreadoYSeleccionado', 'Cliente creado y seleccionado'), 'success');
  };

  useTourScreen({
    conDatos: Boolean(form.name.trim() && form.clientId) && !creatingClient,
    ponerDatos: () => {
      setCreatingClient(false);
      setForm((f) => ({
        ...f,
        name: f.name.trim() ? f.name : t('tour.projects.sampleNew', 'Oficina nueva'),
        clientId: f.clientId || String(availableClients[0]?.id ?? ''),
      }));
    },
    crearProyecto: submit,
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560 }} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head"><h3>{t('projects.nuevoProyecto', 'Nuevo proyecto')}</h3><Button variant="ghost" iconOnly icon="x" onClick={onClose} /></div>
        <form onSubmit={submit}>
          <div className="modal-body" data-tour="pro-form">
            <div className="field" style={{ marginBottom: 12 }}><label>{t('projects.nombreDelProyecto', 'Nombre del proyecto *')}</label><input autoFocus value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder={t('projects.ejCocinaCasaPerez', 'Ej. Cocina Casa Pérez')} /></div>
            <div className="field-row" style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: 1 }}><label>{t('projects.cliente', 'Cliente *')}</label><Autocomplete value={form.clientId} onChange={(id) => setForm((current) => ({ ...current, clientId: id == null ? '' : String(id) }))} options={availableClients.map((client) => ({ id: client.id, name: client.name }))} placeholder={t('projects.buscarCliente', 'Buscar cliente…')} emptyText={t('projects.sinClientes', 'Sin clientes')} aria-label={t('common.client', 'Cliente')} /></div>
              <Button type="button" size="sm" icon="plus" onClick={() => setCreatingClient((current) => !current)}>{creatingClient ? t('common.close', 'Cerrar') : t('projects.crearCliente', 'Crear cliente')}</Button>
            </div>
            {creatingClient && <CreateClientInline onCreated={handleClientCreated} onCancel={() => setCreatingClient(false)} pushToast={pushToast} />}
            <CostCenterPicker value={form.costCenterId} onChange={(costCenterId) => setForm((current) => ({ ...current, costCenterId }))}
              hint={t('projects.costCenterHint', 'Lo que se gaste en el proyecto se suma a ese centro.')} />
            <div className="cfg-hint" style={{ marginTop: 10 }}>{t('projects.despuesPodrasAgregarMaterialesYCrear', 'Después podrás agregar materiales y crear una o varias cotizaciones desde este proyecto.')}</div>
          </div>
          <div className="modal-foot"><Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button><Button variant="accent" type="submit" data-tour="pro-create" disabled={busy || creatingClient}>{t('projects.crearProyecto', 'Crear proyecto')}</Button></div>
        </form>
      </div>
    </div>
  );
}

/**
 * Duplicar un proyecto como plantilla.
 *
 * Solo se captura nombre y cliente: el backend hereda del original el centro de
 * costo, el monto contratado, la moneda, las fechas y las notas, y replica el
 * plan de materiales y las cotizaciones. Cambiar el cliente rehace también el
 * membrete de las cotizaciones copiadas.
 */
function DuplicateProjectModal({ project, clients, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: t('projects.copiaDe', 'Copia de {{name}}', { name: project.name }),
    clientId: project.clientId != null ? String(project.clientId) : '',
  });
  const [resumen, setResumen] = useState(null);
  const [busy, setBusy] = useState(false);

  // Cuántas carpetas y materiales se van a copiar. El drawer solo lleva el
  // costo, no las cuentas, así que se pide el plan aparte.
  useEffect(() => {
    let vigente = true;
    getProjectMaterials(project.id)
      // El plan trae los grupos en lista plana con parentGroupId, no anidados:
      // el largo ya es el total de carpetas, subcarpetas incluidas.
      .then((plan) => { if (vigente) setResumen({ carpetas: (plan?.groups ?? []).length, materiales: Number(plan?.materialCount || 0) }); })
      .catch(() => { if (vigente) setResumen({ carpetas: 0, materiales: 0 }); });
    return () => { vigente = false; };
  }, [project.id]);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.clientId) {
      pushToast?.(t('projects.indicaElNombreDelProyectoY', 'Indica el nombre del proyecto y el cliente'), 'danger');
      return;
    }
    setBusy(true);
    try {
      const copia = await duplicateProject(project.id, { name: form.name.trim(), clientId: Number(form.clientId) });
      pushToast?.(t('projects.proyectoDuplicadoComo', 'Proyecto duplicado como {{code}}', { code: copia.code }), 'success');
      onDone(copia);
    } catch (error) { pushToast?.(error.message, 'danger'); }
    finally { setBusy(false); }
  };

  const cotizaciones = Number(project.quoteCount || 0);
  const clienteCambia = String(project.clientId ?? '') !== form.clientId;

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal" style={{ maxWidth: 560 }} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('projects.duplicarProyecto', 'Duplicar proyecto')}</h3>
            <div className="body-small muted">{t('projects.aPartirDe', 'A partir de')} {project.code} · {project.name}</div>
          </div>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            <div className="field" style={{ marginBottom: 12 }}>
              <label>{t('projects.nombreDelProyecto', 'Nombre del proyecto *')}</label>
              <input autoFocus value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label>{t('projects.cliente', 'Cliente *')}</label>
              <Autocomplete
                value={form.clientId}
                onChange={(id) => setForm((current) => ({ ...current, clientId: id == null ? '' : String(id) }))}
                options={clients.map((client) => ({ id: client.id, name: client.name }))}
                placeholder={t('projects.buscarCliente', 'Buscar cliente…')}
                emptyText={t('projects.sinClientesQueCoincidan', 'Sin clientes que coincidan')}
                allowClear={false}
                aria-label={t('projects.clienteDelProyectoDuplicado', 'Cliente del proyecto duplicado')}
              />
            </div>

            <div className="cfg-hint">
              {t('projects.seCopian', 'Se copian')}{' '}
              {resumen
                ? `${t('projects.dup.folders', '{{count}} carpetas', { count: resumen.carpetas })} ${t('projects.dup.and', 'y')} ${t('projects.dup.materials', '{{count}} materiales', { count: resumen.materiales })}`
                : t('projects.lasCarpetasYMateriales', 'las carpetas y materiales')}
              {cotizaciones > 0 && t('projects.dup.quotes', ', y {{count}} cotizaciones con número nuevo', { count: cotizaciones })}.
              {' '}{t('projects.noSeCopianLosCargosConsumos', 'No se copian los gastos, consumos, facturas ni pagos del original.')}
              {clienteCambia && ` ${t('projects.lasCotizacionesCopiadasQuedaranANombre', 'Las cotizaciones copiadas quedarán a nombre del cliente nuevo.')}`}
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose} disabled={busy}>{t('common.cancel', 'Cancelar')}</Button>
            <Button variant="accent" icon="copy" type="submit" disabled={busy}>
              {busy ? t('projects.duplicando', 'Duplicando…') : t('projects.duplicarProyecto', 'Duplicar proyecto')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Drawer: detalle y costos ────────────────────────────────────────────────
export function ProjectDrawer({ project, clients, onClose, onChanged, onDuplicated, pushToast }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [costModal, setCostModal] = useState(false);
  const [payModal, setPayModal] = useState(false);
  const [consumeModal, setConsumeModal] = useState(false);
  const [porDevolver, setPorDevolver] = useState(null);
  const [quoteBuilder, setQuoteBuilder] = useState(false);
  const [duplicateModal, setDuplicateModal] = useState(false);
  const [materialsLoading, setMaterialsLoading] = useState(true);
  const st = STATUS[project.status] || { label: project.status, variant: 'neutral' };
  // Mismo criterio que la lista: el ejecutado y el margen vienen del backend.
  // Sumarle aquí el costo de materiales contaba dos veces lo que el backend ya
  // incluía, y dejaba el drawer contradiciendo a la tabla de la que se abrió.
  const executedTotal = Number(project.executed || 0);
  const contractedTotal = Number(project.contracted || 0);
  const invoicedTotal = Number(project.invoiced || 0);
  const marginTotal = Number(project.margin || 0);
  // El proyectado ya descuenta material pendiente, cargos tentativos y OCs
  // vivas; recalcularlo aquí solo con committed volvía a perder esas dos.
  const projectedMarginTotal = Number(project.projectedMargin || 0);
  const marginPctTotal = Number(project.marginPct || 0);
  const executedNotInvoicedTotal = Math.max(executedTotal - invoicedTotal, 0);
  const totalSpinner = <span className="material-total-spinner" role="status" aria-label={t('projects.calculandoMateriales', 'Calculando materiales')} />;
  const overrun = !materialsLoading && marginTotal < 0;

  const removeCost = async (gasto) => {
    const deEste = { nombre: gasto.description || (SOURCES[gasto.source] || SOURCES.other).label, monto: Q(gasto.amount) };
    const ok = await confirm({
      title: t('projects.deleteCost', 'Eliminar gasto'),
      message: ['caja', 'banco'].includes(gasto.paidWith)
        ? t('projects.deletePaidCostMsg', 'Se elimina «{{nombre}}» por {{monto}} y se deshace su partida en Contabilidad. No se puede deshacer.', deEste)
        : t('projects.deleteCostMsg', 'Se elimina «{{nombre}}» por {{monto}}. No se puede deshacer.', deEste),
      confirmLabel: t('common.delete', 'Eliminar'), danger: true, icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteProjectCost(project.id, gasto.id);
      pushToast?.(t('projects.costDeleted', 'Gasto eliminado'), 'success');
      onChanged();
    } catch (err) { pushToast?.(err.message, 'danger'); }
  };

  const [closeBlocked, setCloseBlocked] = useState(null);
  const [invoiceModal, setInvoiceModal] = useState(false);

  // Se puede facturar mientras quede saldo del contrato. La condición es el
  // pendiente y no "¿ya hay alguna factura?": con anticipo más avances hay
  // varias facturas contra el mismo proyecto y todas son legítimas. Cuando se
  // facturó el total —que es el caso de una sola factura por el contrato
  // completo— el pendiente llega a cero y el botón desaparece solo.
  //
  // Un proyecto sin monto contratado no tiene techo contra el cual medir, así
  // que ahí se deja disponible; el backend tampoco le aplica umbral.
  const contracted = Number(project.contracted) || 0;
  const enCurso = ['draft', 'open'].includes(project.status);
  const puedeFacturar = project.status === 'open' && (contracted <= 0 || (Number(project.pendingToInvoice) || 0) > 0);

  // Terminado o cancelado ya no se factura, cobra ni carga nada, y aquí no hay cómo reabrirlo.
  const confirmarFin = (title, confirmLabel, danger) => confirm({
    title, confirmLabel, danger, cancelLabel: t('common.back', 'Regresar'),
    message: t('projects.endMsg', 'A {{code}} ya no se le podrá facturar, cobrar ni cargar gastos. Desde aquí no se puede reabrir.', { code: project.code }),
  });

  // Se intenta cerrar en seco. El backend es quien sabe si falta facturar
  // —tiene los cargos y las ventas—, así que no se replica esa cuenta aquí:
  // se pide la justificación solo cuando él la exige.
  const closeProject = async () => {
    if (!await confirmarFin(t('projects.finishTitle', '¿Terminar el proyecto?'), t('projects.close', 'Terminar proyecto'), false)) return;
    try {
      await setProjectStatus(project.id, 'closed');
      pushToast?.(t('projects.statusChanged', 'Estado actualizado'), 'success');
      onChanged();
    } catch (err) {
      if (/sin facturar/i.test(err.message || '')) setCloseBlocked(err.message);
      else pushToast?.(err.message, 'danger');
    }
  };

  const cambiarCentro = async (costCenterId) => {
    try {
      await setProjectCostCenter(project.id, costCenterId);
      pushToast?.(t('projects.costCenterSaved', 'Centro de costo actualizado'), 'success');
      onChanged();
    } catch (err) { pushToast?.(err.message, 'danger'); }
  };

  const changeStatus = async (status, note) => {
    try {
      await setProjectStatus(project.id, status, note);
      pushToast?.(t('projects.statusChanged', 'Estado actualizado'), 'success');
      onChanged();
    } catch (err) { pushToast?.(err.message, 'danger'); }
  };

  const cancelProject = async () => {
    if (await confirmarFin(t('projects.cancelTitle', '¿Cancelar el proyecto?'), t('projects.cancel', 'Cancelar proyecto'), true)) changeStatus('cancelled');
  };

  return (
    <div className="drawer-overlay" onClick={onClose}>
      {/* Ancho holgado: cuatro tarjetas de KPI a 640px salen a ~140px cada una,
          demasiado estrecho para el contenedor del icono más la cifra. */}
      <div className="drawer drawer--wide" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{project.code} · {project.name}</div>
            <div className="body-small muted">
              {project.clientName}
              {project.quoteNumber ? ` · ${t('projects.fromQuote', 'de')} ${project.quoteNumber}` : ''}
            </div>
          </div>
          <StatusBadge tone={st.variant}>{st.label}</StatusBadge>
        </div>

        <div className="drawer-body">
          {overrun ? (
            <div className="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" size={18} />
              {t('projects.overrun', 'El costo ejecutado supera lo contratado: el proyecto va en pérdida.')}
            </div>
          ) : !materialsLoading && projectedMarginTotal < 0 && (
            // Todavía en positivo, pero lo ya pedido se lo come: es el aviso que
            // llega a tiempo, cuando aún se puede cancelar una orden.
            <div className="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" size={18} />
              {t('projects.projectedOverrun', 'Con lo comprometido el proyecto quedaría en pérdida.')}
            </div>
          )}

          <div className="stat-grid" data-tour="pro-money" style={{ marginBottom: 16 }}>
            <StatCard icon="receipt" tone="pri"
              label={t('projects.contracted', 'Contratado')} value={Q(project.contracted)} />
            {/* El costo sin facturar va al pie y no en tarjeta propia: es un
                calificador de lo ejecutado, y ya son seis tarjetas en la fila.
                Solo aparece cuando hay algo que avisar. */}
            <StatCard icon="cash" tone="ter"
              label={t('projects.executed', 'Ejecutado')} value={materialsLoading ? totalSpinner : Q(executedTotal)}
              foot={materialsLoading
                ? <span className="muted">{t('projects.calculandoMateriales2', 'Calculando materiales…')}</span>
                : executedNotInvoicedTotal > 0
                  ? <span style={{ color: 'var(--danger)' }}>
                      {Q(executedNotInvoicedTotal)} {t('projects.notInvoiced', 'sin facturar')}
                    </span>
                  : undefined} />
            <StatCard icon="truck" tone="sec"
              label={t('projects.committed', 'Comprometido')} value={Q(project.committed)}
              foot={t('projects.committedFoot', 'Pedido a proveedores')} />
            <StatCard icon="chart" tone={overrun ? 'err' : 'sec'}
              label={t('projects.margin', 'Margen')} value={materialsLoading ? totalSpinner : Q(marginTotal)}
              valueColor={overrun ? 'var(--danger)' : 'var(--success)'}
              foot={materialsLoading
                ? <span className="muted">{t('projects.calculandoMateriales2', 'Calculando materiales…')}</span>
                : `${marginPctTotal.toFixed(1)} % · ${t('projects.projected', 'proyectado')} ${Q(projectedMarginTotal)}`} />
            <StatCard icon="receipt" tone="pri"
              label={t('projects.invoicedCol', 'Facturado')} value={Q(project.invoiced)}
              foot={`${t('projects.toInvoice', 'Por facturar')}: ${Q(project.pendingToInvoice)}`} />
            <StatCard icon="card" tone="err"
              label={t('projects.collected', 'Cobrado')} value={Q(project.collected)}
              foot={`${t('projects.toCollect', 'Por cobrar')}: ${Q(project.pendingToCollect)}`} />
          </div>

          <CostCenterPicker value={project.costCenterId} onChange={cambiarCentro} disabled={['closed', 'cancelled'].includes(project.status)}
            hint={t('projects.costCenterFromNow', 'Lo que se gaste de aquí en adelante se suma a ese centro. Lo ya registrado no cambia.')} />

          {/* Va después de las tarjetas y antes del detalle: resume en un solo
              número lo que las seis de arriba dicen por partes. */}
          {/* El coeficiente resume; las dos gráficas explican por qué. A la
              izquierda en qué se fue el dinero, a la derecha si el proyecto se
              financia solo o lo estás pagando de tu bolsa. */}
          <div className="insight-row">
            <VariationCard project={project} loading={materialsLoading} />
            <div className="card">
              <div className="card-head"><h3>{t('projects.costMix', 'En qué se fue el gasto')}</h3></div>
              <div className="card-body"><CostCompositionChart project={project} /></div>
            </div>
            <div className="card insight-wide">
              <div className="card-head"><h3>{t('projects.cashflow', 'Cobros contra gastos')}</h3></div>
              <div className="card-body"><CashflowChart project={project} /></div>
            </div>
          </div>

          <ProjectMaterialsPanel project={project} pushToast={pushToast} onMaterialsLoadingChange={setMaterialsLoading} />

          <DataTable
            title={t('projects.quotes', 'Cotizaciones asociadas')}
            columns={[
              { key: 'docNumber', header: t('projects.quote', 'Cotización'), sortable: true, card: 'title',
                render: (q) => <strong>{q.docNumber}</strong> },
              { key: 'status', header: t('common.status', 'Estado'), sortable: true, card: 'badge',
                render: (q) => {
                  const cls = STATUS[q.status]?.variant || 'neutral';
                  const label = STATUS[q.status]?.label || q.status;
                  return <StatusBadge tone={cls}>{label}</StatusBadge>;
                } },
              { key: 'included', header: t('projects.included', 'En agregado'), align: 'center', hideOnTablet: true, card: 'hide',
                render: (q) => q.included ? <Icon name="check" size={15} /> : <span className="muted">—</span> },
              { key: 'operatingCost', header: t('projects.operatingCosts', 'Costos'), align: 'right', hideOnTablet: true,
                render: (q) => <span className="num">{Q(q.operatingCost)}</span> },
              { key: 'profitAmount', header: t('projects.profit', 'Ganancia'), align: 'right',
                render: (q) => <span className="num" style={{ color: 'var(--success)' }}>{Q(q.profitAmount)}</span> },
              { key: 'subtotal', header: t('projects.subtotal', 'Subtotal'), align: 'right', sortable: true, hideOnTablet: true, card: 'hide',
                render: (q) => <span className="num">{Q(q.subtotal)}</span> },
              { key: 'tax', header: t('common.iva', 'IVA'), align: 'right', hideOnTablet: true, card: 'hide',
                render: (q) => <span className="num muted">{Q(q.tax)}</span> },
              { key: 'total', header: t('common.total', 'Total'), align: 'right', sortable: true, card: 'amount',
                render: (q) => <span className="num" style={{ fontWeight: 600 }}>{Q(q.total)}</span> },
              { key: 'actions', header: '', align: 'right',
                render: (q) => (
                  <Button size="sm" variant="ghost" icon="eye"
                    onClick={(e) => { e.stopPropagation(); navigate('/quotes', { state: { openQuoteId: q.quoteId } }); }}>
                    {t('projects.viewQuote', 'Ver cotización')}
                  </Button>
                ) },
            ]}
            rows={project.quotes || []}
            rowKey={(q) => q.quoteId}
            density="compact"
            empty={t('projects.noQuotes', 'Este proyecto aún no tiene cotizaciones. Créalas desde la pantalla de Cotizaciones eligiendo este proyecto.')}
            emptyIcon="receipt"
          />

          {/* Gastos derivados: por cada cotización, materiales + cargos. */}
          <DataTable
            title={t('projects.operatingCostsFull', 'Costos operativos')}
            columns={[
              { key: 'quote', header: t('projects.quote', 'Cotización'), card: 'badge',
                render: (r) => r.quoteDoc ? <span className="badge-m3 info">{r.quoteDoc}</span> : '' },
              { key: 'concept', header: t('projects.concept', 'Concepto'), card: 'title',
                render: (r) => r.kind === 'materials'
                  ? <span className="badge-m3"><Icon name="box" size={13} /> {t('quotes.materials', 'Materiales')}</span>
                  : <span>{r.description}{r.category ? <span className="muted"> · {r.category}</span> : ''}</span> },
              { key: 'calc', header: t('quotes.chargeCalc', 'Cálculo'),
                render: (r) => r.kind === 'materials'
                  ? <span className="muted">{t('quotes.derived', 'derivado')}</span>
                  : (r.calcType === 'percent' ? <span className="muted">%</span> : <span className="muted">{t('quotes.fixed', 'fijo')}</span>) },
              { key: 'amount', header: t('projects.amount', 'Monto'), align: 'right', card: 'amount',
                render: (r) => <span className="num">{Q(r.amount)}</span> },
            ]}
            rows={(project.quotes || []).flatMap((q) => {
              const rows = [];
              if (Number(q.materialsCost || 0) !== 0) rows.push({ id: `m-${q.quoteId}`, quoteDoc: q.docNumber, kind: 'materials', amount: q.materialsCost });
              (q.charges || []).forEach((c, i) => rows.push({ id: `c-${q.quoteId}-${i}`, quoteDoc: rows.length ? '' : q.docNumber, kind: 'charge', description: c.description, category: c.category, calcType: c.calcType, amount: c.computedAmount }));
              return rows;
            })}
            rowKey={(r) => r.id}
            density="compact"
            empty={t('projects.noOperatingCosts', 'Sin costos operativos. Se derivan de los materiales y cargos de las cotizaciones del proyecto.')}
            emptyIcon="cash"
            totals={{ amount: <span className="num">{Q((project.quotes || []).reduce((s, q) => s + Number(q.expenseTotal || 0), 0))}</span> }}
          />

          {/* Suma lo mismo que la tarjeta «Ejecutado». */}
          <DataTable
            data-tour="pro-costs"
            title={t('projects.costs', 'Gastos')}
            columns={[
              { key: 'source', header: t('projects.source', 'Origen'), sortable: true, card: 'badge',
                render: (c) => {
                  const src = c.source === 'quote' ? { label: t('projects.quote', 'Cotización'), icon: 'receipt' }
                    : SOURCES[c.source] || SOURCES.other;
                  return <span className="badge-m3"><Icon name={src.icon} size={14} />{src.label}</span>;
                } },
              { key: 'description', header: t('common.description', 'Descripción'), card: 'title', className: 'wrap',
                render: (c) => (
                  <>
                    {c.description || '—'}
                    {c.returned > 0 && (
                      <div className="body-small muted">
                        {t('projects.returnedNote', 'Devuelto a bodega: {{n}} de {{total}}', { n: num(c.returned), total: num(c.returned + c.quantity) })}
                      </div>
                    )}
                  </>
                ) },
              { key: 'costDate', header: t('common.date', 'Fecha'), sortable: true,
                render: (c) => c.costDate || '—' },
              { key: 'amount', header: t('projects.amount', 'Monto'), align: 'right', sortable: true, card: 'amount',
                render: (c) => <span className="num">{Q(c.amount)}</span> },
            ]}
            // Lo registrado a mano se borra y lo que salió de bodega se devuelve.
            // Las facturas y los cargos de cotización se corrigen donde nacieron.
            actions={project.status === 'open' ? (c) => (c.quantity != null ? (
              <Button variant="icon" icon="return" title={t('projects.returnMaterial', 'Devolver a bodega')}
                onClick={() => setPorDevolver(c)} />
            ) : c.source !== 'quote' && c.refId == null && (
              <Button variant="icon" icon="trash" title={t('projects.deleteCost', 'Eliminar gasto')}
                onClick={() => removeCost(c)} />
            )) : null}
            rows={gastosDe(project)}
            rowKey={(c) => c.id}
            density="compact"
            empty={t('projects.noCosts', 'Sin gastos registrados')}
            emptyIcon="receipt"
            totals={{ amount: <span className="num">{Q(executedTotal)}</span> }}
            toolbar={project.status === 'open' && (
              <>
                <Button size="sm" icon="box" onClick={() => setConsumeModal(true)}>
                  {t('projects.consumeMaterial', 'Consumir materia prima')}
                </Button>
                <Button size="sm" icon="plus" variant="tonal" onClick={() => setCostModal(true)}>
                  {t('projects.addCost', 'Registrar gasto')}
                </Button>
              </>
            )}
          />

          <DataTable
            data-tour="pro-payments"
            title={t('projects.payments', 'Cobros')}
            columns={[
              { key: 'receiptNumber', header: t('cxc.receipt', 'Recibo'), sortable: true, card: 'title',
                render: (x) => <span className="mono">{x.receiptNumber || '—'}</span> },
              { key: 'paymentDate', header: t('common.date', 'Fecha'), sortable: true },
              { key: 'method', header: t('projects.method', 'Método'), sortable: true, card: 'badge',
                render: (x) => <span className="badge-m3">{etiquetaMetodoPago(x.method, t)}</span> },
              { key: 'quoteId', header: t('projects.quote', 'Cotización'), sortable: true,
                render: (x) => {
                  if (!x.quoteId) return <span className="muted">—</span>;
                  const q = (project.quotes || []).find((qq) => qq.quoteId === x.quoteId);
                  return <span className="badge-m3 info">{q ? q.docNumber : `COT-${x.quoteId}`}</span>;
                } },
              { key: 'reference', header: t('projects.reference', 'Referencia'), hideOnTablet: true,
                render: (x) => x.reference || '—' },
              { key: 'amount', header: t('projects.amount', 'Monto'), align: 'right', sortable: true, card: 'amount',
                render: (x) => <span className="num">{Q(x.amount)}</span> },
            ]}
            actions={(x) => (
              <Button variant="icon" icon="print"
                title={t('cxc.printReceipt', 'Imprimir recibo')}
                onClick={() => printReceipt({ ...x, clientName: project.clientName })} />
            )}
            rows={project.payments || []}
            rowKey={(x) => x.id}
            density="compact"
            empty={t('projects.noPayments', 'Sin cobros registrados')}
            emptyIcon="card"
            totals={{ amount: <span className="num">{Q(project.collected)}</span> }}
            toolbar={project.status === 'open' && (
              <Button size="sm" icon="cash" variant="tonal" onClick={() => setPayModal(true)}>
                {t('projects.addPayment', 'Registrar cobro')}
              </Button>
            )}
          />
        </div>

        {/* Un solo botón relleno: el paso que sigue. Con algo por facturar es «Facturar»;
            ya facturado, terminarlo. */}
        <div className="drawer-foot drawer-foot--ranked">
          <Button variant="ghost" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
          <div className="drawer-foot-actions">
            {enCurso && (
              <ActionMenu iconOnly icon="dots" data-tour="pro-more" title={t('shell.moreOptions', 'Más opciones')} items={[
                { icon: 'copy', label: t('projects.duplicar', 'Duplicar'), onClick: () => setDuplicateModal(true) },
                puedeFacturar && { icon: 'check', label: t('projects.close', 'Terminar proyecto'), onClick: closeProject },
                { icon: 'x', label: t('projects.cancel', 'Cancelar proyecto'), danger: true, onClick: cancelProject },
              ]} />
            )}
            {/* Un proyecto cerrado es justo el que más sirve de plantilla: ahí va a la vista. */}
            {!enCurso && (
              <Button icon="copy" onClick={() => setDuplicateModal(true)}>
                {t('projects.duplicar', 'Duplicar')}
              </Button>
            )}
            <Button data-tour="pro-quote" onClick={() => setQuoteBuilder(true)}>
              {t('projects.nuevaCotizacion', 'Nueva cotización')}
            </Button>
            {project.status === 'draft' && (
              <Button icon="check" variant="accent" onClick={() => changeStatus('open')}>
                {t('projects.approve', 'Aprobar proyecto')}
              </Button>
            )}
            {puedeFacturar && (
              <Button icon="receipt" variant="accent" data-tour="pro-invoice" onClick={() => setInvoiceModal(true)}>
                {t('projects.invoiceShort', 'Facturar')}
              </Button>
            )}
            {project.status === 'open' && !puedeFacturar && (
              <Button icon="check" variant="accent" onClick={closeProject}>
                {t('projects.close', 'Terminar proyecto')}
              </Button>
            )}
          </div>
        </div>

        {duplicateModal && (
          <DuplicateProjectModal
            project={project}
            clients={clients}
            pushToast={pushToast}
            onClose={() => setDuplicateModal(false)}
            onDone={(copia) => { setDuplicateModal(false); onDuplicated?.(copia); }}
          />
        )}

        {invoiceModal && (
          <ProjectInvoiceModal project={project} pushToast={pushToast}
            onDone={() => { setInvoiceModal(false); onChanged(); }}
            onClose={() => setInvoiceModal(false)} />
        )}

        {closeBlocked && (
          <CloseNoteModal reason={closeBlocked}
            onClose={() => setCloseBlocked(null)}
            onConfirm={async (note) => {
              await changeStatus('closed', note);
              setCloseBlocked(null);
            }} />
        )}

        {costModal && (
          <CostModal project={project} pushToast={pushToast}
            onDone={() => { setCostModal(false); onChanged(); }}
            onClose={() => setCostModal(false)} />
        )}
        {payModal && (
          <PaymentModal project={project} pushToast={pushToast}
            onDone={() => { setPayModal(false); onChanged(); }}
            onClose={() => setPayModal(false)} />
        )}
        {consumeModal && (
          <ConsumeModal project={project} pushToast={pushToast}
            onDone={() => { setConsumeModal(false); onChanged(); }}
            onClose={() => setConsumeModal(false)} />
        )}
        {porDevolver && (
          <ReturnMaterialModal project={project} cost={porDevolver} pushToast={pushToast}
            onDone={() => { setPorDevolver(null); onChanged(); }}
            onClose={() => setPorDevolver(null)} />
        )}
        {quoteBuilder && (
          <QuoteBuilderModal project={project} pushToast={pushToast}
            onCreated={() => { setQuoteBuilder(false); onChanged(); }}
            onClose={() => setQuoteBuilder(false)} />
        )}
      </div>
    </div>
  );
}

export default function Projects({ pushToast }) {
  const { t } = useTranslation();
  const { items: projects, reload } = useProjects();
  const { items: clients } = useClients();
  const [selected, setSelected] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Búsqueda por código, nombre y cliente: son los tres datos por los que
  // alguien recuerda un proyecto.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return [p.code, p.name, p.clientName].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [projects, search, statusFilter]);
  const location = useLocation();
  const navigate = useNavigate();

  const open = async (row) => {
    try { setSelected(await getProject(row.id)); }
    catch (err) { pushToast?.(err.message, 'danger'); }
  };

  // Abrir un proyecto concreto al llegar desde "Ir al proyecto" en la cotización.
  useEffect(() => {
    const openId = location.state?.openProjectId;
    if (!openId) return;
    getProject(openId).then(setSelected).catch(() => {});
    navigate(location.pathname, { replace: true, state: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);
  // Tras duplicar se salta al proyecto nuevo: es lo que el usuario va a editar.
  const openDuplicate = async (copia) => {
    await reload();
    try { setSelected(await getProject(copia.id)); }
    catch { setSelected(null); }
  };

  const refresh = async () => {
    await reload();
    if (selected) { try { setSelected(await getProject(selected.id)); } catch { setSelected(null); } }
  };

  useTourScreen({
    busy: Boolean(showCreate || selected),
    creando: showCreate,
    viendo: Boolean(selected),
    nuevoProyecto: () => setShowCreate(true),
    cancelarProyecto: () => setShowCreate(false),
    quitarFiltros: () => { setSearch(''); setStatusFilter(''); },
    abrirNuevo: () => { if (projects[0]) open(projects[0]); },
    abrirEnMarcha: () => { const enMarcha = projects.find((p) => p.status === 'open'); if (enMarcha) open(enMarcha); },
    cerrarProyecto: () => setSelected(null),
  });

  const totals = useMemo(() => projects.reduce((a, p) => ({
    contracted: a.contracted + Number(p.contracted || 0),
    executed:   a.executed   + projectCost(p),
    margin:     a.margin     + projectMargin(p),
    open:       a.open + (p.status === 'open' ? 1 : 0),
  }), { contracted: 0, executed: 0, margin: 0, open: 0 }), [projects]);

  const columns = [
    { key: 'code', header: t('projects.code', 'Código'), mono: true, sortable: true, width: 110, card: 'subtitle', hideOnTablet: true },
    { key: 'name', header: t('common.project', 'Proyecto'), sortable: true, card: 'title' },
    { key: 'clientName', header: t('common.client', 'Cliente'), sortable: true,
      render: (p) => p.clientName || '—' },
    { key: 'quoteCount', header: t('projects.quotesShort', 'Cotizaciones'), align: 'center', sortable: true, hideOnTablet: true, hideOnLaptop: true,
      render: (p) => Number(p.quoteCount || 0) > 0
        ? <span className="badge-m3 info">{p.quoteCount}</span>
        : <span className="muted">—</span> },
    { key: 'contracted', header: t('projects.contracted', 'Contratado'), align: 'right', sortable: true, card: 'amount',
      render: (p) => <span className="num">{Q(p.contracted)}</span> },
    { key: 'executed', header: t('projects.executed', 'Ejecutado'), align: 'right', sortable: true, hideOnTablet: true,
      render: (p) => <span className="num">{Q(projectCost(p))}</span> },
    { key: 'margin', header: t('projects.margin', 'Margen'), align: 'right', sortable: true,
      render: (p) => (
        <span className="num" style={{ color: projectMargin(p) < 0 ? 'var(--danger)' : 'var(--success)' }}>
          {Q(projectMargin(p))} · {Number(p.marginPct ?? 0).toFixed(1)}%
        </span>
      ) },
    { key: 'status', header: t('common.status', 'Estado'), card: 'badge',
      render: (p) => {
        const st = STATUS[p.status] || { label: p.status, variant: 'neutral' };
        return <StatusBadge tone={st.variant}>{st.label}</StatusBadge>;
      } },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('projects.title', 'Proyectos')}</h1>
          <div className="page-subtitle">
            {t('projects.subtitle', 'Entidad central: materiales, cotizaciones, compras y rentabilidad por trabajo.')}
          </div>
        </div>
        <div className="page-head-actions"><Button icon="plus" variant="accent" data-tour="pro-new" onClick={() => setShowCreate(true)}>{t('projects.nuevoProyecto', 'Nuevo proyecto')}</Button></div>
      </div>

      <div className="stat-grid" data-tour="pro-figures">
        <StatCard icon="box" tone="pri"
          label={t('projects.openCount', 'Proyectos abiertos')} value={totals.open}
          foot={`${projects.length} ${t('projects.inTotal', 'en total')}`} />
        <StatCard icon="receipt" tone="ter"
          label={t('projects.contracted', 'Contratado')} value={Q(totals.contracted)} />
        <StatCard icon="cash" tone="sec"
          label={t('projects.executed', 'Ejecutado')} value={Q(totals.executed)} />
        <StatCard icon="chart" tone="err"
          label={t('projects.accumulatedMargin', 'Margen acumulado')} value={Q(totals.margin)}
          valueColor={totals.margin < 0 ? 'var(--danger)' : 'var(--success)'} />
      </div>

      {/* Mismo patrón que /inventory y /quotes: buscador con el ícono dentro,
          estados como chips y el conteo a la derecha. */}
      <div className="filterbar">
        <div className="filterbar-search">
          <Icon name="search" size={12} />
          <input className="input"
            placeholder={t('projects.searchPlaceholder', 'Buscar código, proyecto o cliente…')}
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="row gap-6" style={{ flexWrap: 'wrap' }}>
          {[['', t('common.all', 'Todos')], ...Object.entries(STATUS).map(([k, v]) => [k, v.label])].map(([k, label]) => (
            <button key={k || 'all'} className={`chip ${statusFilter === k ? 'active' : ''}`}
              onClick={() => setStatusFilter(k)}>{label}</button>
          ))}
        </div>
        <div className="grow" />
        <span className="muted mono" style={{ fontSize: 11 }}>{filtered.length} {t('projects.resultados', 'resultados')}</span>
      </div>

      <DataTable
        data-tour="pro-list"
        cards="tablet"
        columns={columns}
        rows={filtered}
        rowKey={(p) => p.id}
        pageSize={12}
        onRowClick={open}
        onRefresh={reload}
        empty={t('projects.emptyHint', 'Sin proyectos. Crea el primero para organizar materiales y cotizaciones.')}
        emptyIcon="box"
      />

      {showCreate && <CreateProjectModal clients={clients} pushToast={pushToast} onDone={async () => { setShowCreate(false); await reload(); }} onClose={() => setShowCreate(false)} />}

      {selected && (
        <ProjectDrawer project={selected} clients={clients} pushToast={pushToast}
          onChanged={refresh} onClose={() => setSelected(null)}
          onDuplicated={openDuplicate} />
      )}
    </div>
  );
}
