// Stackline — Editor de plantilla de partida (Contabilidad → Partidas automáticas)
//
// Una plantilla dice qué cuentas mueve una partida automática, en qué lado y
// con qué monto del caso de uso (la venta entrega total, base e IVA; el cobro,
// el monto…). Mientras se arma, se prueba en vivo con los montos de ejemplo
// del caso: si no cuadra ahí, no cuadraría con ninguna operación real.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Switch from './Switch.jsx';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import {
  createJournalTemplate, deleteJournalTemplate, previewJournalTemplate, updateJournalTemplate,
} from '../api/accounting.js';
import {
  alternarMonto, cambiarCaso, formDesde, lineaVacia, requestDesde,
} from '../lib/journalTemplateForm.js';
import { estaSuspendida } from '../lib/accountTree.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function JournalTemplateEditor({
  template, useCases, accounts, pushToast, onClose, onSaved, onDeleted,
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [form, setForm] = useState(() => formDesde(template, useCases));
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);

  const caso = useCases.find((c) => c.code === form.useCase);
  const asociada = template?.associatedTo || null;
  const cuentas = useMemo(
    // Una suspendida solo aparece si la plantilla ya la traía, y se nota.
    () => accounts.filter((a) => !estaSuspendida(a) || template?.lines?.some((l) => l.accountId === a.id))
      .map((a) => ({ id: a.id,
        name: `${a.code} · ${a.name}${estaSuspendida(a) ? ` (${t('accounting.suspended', 'Suspendida')})` : ''}` })),
    [accounts, template, t],
  );

  // Prueba en vivo, con una pausa para no consultar en cada tecla.
  useEffect(() => {
    if (!form.useCase) return undefined;
    let vigente = true;
    const timer = setTimeout(async () => {
      try {
        const r = await previewJournalTemplate(requestDesde(form));
        if (vigente) setPreview(r);
      } catch (err) {
        if (vigente) setPreview({ lines: [], errors: [err.message], balanced: false });
      }
    }, 350);
    return () => { vigente = false; clearTimeout(timer); };
  }, [form]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setLinea = (i, patch) => setForm((f) => ({
    ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)),
  }));
  const quitarLinea = (i) => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }));
  const agregarLinea = (side) => setForm((f) => ({ ...f, lines: [...f.lines, lineaVacia(side)] }));

  const errores = preview?.errors || [];
  const puedeGuardar = !saving && form.name.trim() && preview && errores.length === 0 && preview.balanced;

  const guardar = async () => {
    setSaving(true);
    try {
      const body = requestDesde(form);
      const guardada = template?.id
        ? await updateJournalTemplate(template.id, body)
        : await createJournalTemplate(body);
      pushToast?.(t('postingTemplates.saved', 'Plantilla guardada'), 'success');
      onSaved?.(guardada);
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // Para el recorrido guiado (tours/postingtemplates.js).
  useTourScreen({
    operacion: form.useCase,
    conNombre: Boolean(form.name.trim()),
    plantillaCuadra: Boolean(preview?.balanced) && errores.length === 0,
    ponerNombre: (nombre) => setForm((f) => ({ ...f, name: f.name.trim() ? f.name : nombre })),
    // Cada línea es [lado, código de la cuenta, montos]; sin montos, los de la operación.
    ponerLineas: (lineas) => set('lines', lineas.map(([side, code, montos]) => ({
      ...lineaVacia(side), accountId: accounts.find((a) => a.code === code)?.id ?? null, amounts: montos ?? caso.amounts.map((a) => a.key),
    }))),
    guardarPlantilla: () => { if (puedeGuardar) guardar(); },
  });

  const borrar = async () => {
    const ok = await confirm({
      title: t('postingTemplates.deleteTitle', '¿Eliminar la plantilla?'),
      message: t('postingTemplates.deleteMessage', 'Se elimina «{{name}}». No se puede deshacer.', { name: template.name }),
      confirmLabel: t('common.delete', 'Eliminar'),
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      await deleteJournalTemplate(template.id);
      pushToast?.(t('postingTemplates.deleted', 'Plantilla eliminada'), 'success');
      onDeleted?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
      setSaving(false);
    }
  };

  const titulo = template?.id
    ? t('postingTemplates.editTitle', 'Editar plantilla de partida')
    : t('postingTemplates.newTitle', 'Nueva plantilla de partida');
  const sinBorrar = asociada
    ? t('postingTemplates.cantDeleteAssociated', 'Está asociada a «{{useCase}}»: asocia otra antes de borrarla.', { useCase: asociada })
    : template?.used
      ? t('postingTemplates.cantDeleteUsed', 'Ya generó partidas: desactívala en vez de borrarla.')
      : null;

  return (
    <div className="modal-overlay" onClick={() => !saving && onClose()}>
      <div className="modal pt-editor" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{titulo}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>

        <div className="modal-body">
          <div className="form-grid">
            <div className="field" data-tour="pt-case">
              <label className="field-label">{t('postingTemplates.useCase', 'Caso de uso')} *</label>
              <Autocomplete
                value={form.useCase}
                onChange={(id) => setForm((f) => cambiarCaso(f, useCases.find((c) => c.code === id)))}
                options={useCases.map((c) => ({ id: c.code, name: `${c.group} · ${c.name}` }))}
                allowClear={false}
                disabled={Boolean(asociada)}
                emptyText={t('common.noResults', 'Sin coincidencias')}
                aria-label={t('postingTemplates.useCase', 'Caso de uso')}
              />
              {asociada && (
                <div className="cfg-hint">
                  {t('postingTemplates.associatedHint', 'Asociada a «{{useCase}}»: no se le cambia el caso de uso.', { useCase: asociada })}
                </div>
              )}
            </div>
            <div className="field" data-tour="pt-name">
              <label className="field-label">{t('common.name', 'Nombre')} *</label>
              <input className="field-input" value={form.name} maxLength={120}
                placeholder={t('postingTemplates.namePlaceholder', 'Ej: Venta de contado con costo')}
                onChange={(e) => set('name', e.target.value)} />
            </div>
            <div className="field span-2">
              <label className="field-label">{t('common.description', 'Descripción')}</label>
              <input className="field-input" value={form.description} maxLength={500}
                onChange={(e) => set('description', e.target.value)} />
            </div>
            <div className="field span-2">
              <Switch checked={form.active} disabled={Boolean(asociada)} onChange={(v) => set('active', v)}>
                {t('postingTemplates.active', 'Activa (se puede asociar a su caso de uso)')}
              </Switch>
            </div>
          </div>

          {caso && (
            <div className="pt-amounts">
              <span className="muted">{t('postingTemplates.amountsOfCase', 'Montos que entrega este caso:')}</span>
              {caso.amounts.map((a) => <span key={a.key} className="badge-m3">{a.label}</span>)}
              {caso.documentAccount && (
                <span className="muted">
                  · {t('postingTemplates.documentAccountOfCase', 'Trae la cuenta del documento: {{what}}', { what: caso.documentAccount.toLowerCase() })}
                </span>
              )}
            </div>
          )}

          <div className="pt-lines" role="list" data-tour="pt-lines" aria-label={t('postingTemplates.lines', 'Líneas de la partida')}>
            {form.lines.map((l, i) => (
              <div className="pt-line" role="listitem" key={i}>
                <div className="pt-line-num mono">{i + 1}</div>
                <div className="field pt-side">
                  <label className="field-label">{t('postingTemplates.side', 'Lado')}</label>
                  <Autocomplete value={l.side} onChange={(id) => setLinea(i, { side: id || 'debit' })}
                    options={[
                      { id: 'debit', name: t('postingTemplates.debit', 'Débito') },
                      { id: 'credit', name: t('postingTemplates.credit', 'Crédito') },
                    ]}
                    allowClear={false} emptyText="—" aria-label={t('postingTemplates.side', 'Lado')} />
                </div>
                <div className="field pt-account">
                  <label className="field-label">
                    {l.usesDocumentAccount
                      ? t('postingTemplates.fallbackAccount', 'Cuenta de respaldo')
                      : t('postingTemplates.account', 'Cuenta')}
                  </label>
                  <Autocomplete value={l.accountId == null ? '' : l.accountId}
                    onChange={(id) => setLinea(i, { accountId: id == null || id === '' ? null : id })}
                    options={cuentas}
                    placeholder={t('postingTemplates.accountPlaceholder', 'Buscar cuenta…')}
                    emptyText={t('postingTemplates.noAccounts', 'Sin cuentas de detalle')}
                    aria-label={t('postingTemplates.account', 'Cuenta')} />
                  {caso?.documentAccount && (
                    <Switch checked={l.usesDocumentAccount} onChange={(v) => setLinea(i, { usesDocumentAccount: v })}>
                      {t('postingTemplates.useDocumentAccount', 'Usar la cuenta del documento')}
                    </Switch>
                  )}
                </div>
                <div className="field pt-amount">
                  <label className="field-label">{t('postingTemplates.amount', 'Monto')}</label>
                  <div className="pt-chips">
                    {(caso?.amounts || []).map((a) => (
                      <button key={a.key} type="button"
                        className={`chip${l.amounts.includes(a.key) ? ' active' : ''}`}
                        aria-pressed={l.amounts.includes(a.key)}
                        onClick={() => setLinea(i, alternarMonto(l, a.key, caso))}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field pt-text">
                  <label className="field-label">{t('postingTemplates.text', 'Texto')}</label>
                  <input className="field-input" value={l.description} maxLength={200}
                    placeholder="{descripcion}"
                    onChange={(e) => setLinea(i, { description: e.target.value })} />
                  <Switch checked={l.useCostCenter} onChange={(v) => setLinea(i, { useCostCenter: v })}>
                    {t('postingTemplates.costCenter', 'Centro de costo del documento')}
                  </Switch>
                </div>
                <Button variant="icon" icon="trash" className="pt-remove"
                  title={t('postingTemplates.removeLine', 'Quitar línea')}
                  aria-label={t('postingTemplates.removeLine', 'Quitar línea')}
                  onClick={() => quitarLinea(i)} />
              </div>
            ))}
            <div className="pt-add">
              <Button size="sm" variant="ghost" icon="plus" onClick={() => agregarLinea('debit')}>
                {t('postingTemplates.addDebit', 'Línea al débito')}
              </Button>
              <Button size="sm" variant="ghost" icon="plus" onClick={() => agregarLinea('credit')}>
                {t('postingTemplates.addCredit', 'Línea al crédito')}
              </Button>
              <span className="cfg-hint">
                {t('postingTemplates.textVars', 'Variables del texto: {descripcion}, {ref}, {tercero}')}
              </span>
            </div>
          </div>

          <section className="pt-preview" aria-live="polite" data-tour="pt-preview">
            <div className="pt-preview-head">
              <h4>{t('postingTemplates.preview', 'Prueba con montos de ejemplo')}</h4>
              {preview && (preview.balanced && errores.length === 0
                ? <span className="badge-m3 success">{t('postingTemplates.balanced', 'Cuadra')}</span>
                : <span className="badge-m3 danger">{t('postingTemplates.notBalanced', 'No cuadra')}</span>)}
            </div>
            {preview?.lines?.length > 0 && (
              <table className="mtable tbl-stack pt-preview-table">
                <thead>
                  <tr>
                    <th>{t('postingTemplates.account', 'Cuenta')}</th>
                    <th>{t('postingTemplates.text', 'Texto')}</th>
                    <th className="r">{t('postingTemplates.debit', 'Débito')}</th>
                    <th className="r">{t('postingTemplates.credit', 'Crédito')}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((p, i) => (
                    <tr key={i}>
                      <td>
                        {p.documentAccount
                          ? <>{t('postingTemplates.documentAccount', 'Cuenta del documento')}{p.accountCode && <span className="muted"> · {t('postingTemplates.fallback', 'respaldo')} {p.accountCode}</span>}</>
                          : p.accountCode ? <><span className="sku">{p.accountCode}</span> {p.accountName}</> : <span className="muted">—</span>}
                      </td>
                      <td className="muted">{p.description}</td>
                      <td className="r num">{Number(p.debit) ? Q(p.debit) : ''}</td>
                      <td className="r num">{Number(p.credit) ? Q(p.credit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="stack-card">
                    <td colSpan={2} className="stack-title">{t('common.total', 'Total')}</td>
                    <td className="r num">{Q(preview.totalDebit)}</td>
                    <td className="r num">{Q(preview.totalCredit)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
            {errores.length > 0 && (
              <ul className="pt-errors">
                {errores.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            )}
          </section>
        </div>

        <div className="modal-foot">
          {template?.id && (
            <Button variant="danger" icon="trash" disabled={saving || Boolean(sinBorrar)}
              title={sinBorrar || undefined} style={{ marginRight: 'auto' }} onClick={borrar}>
              {t('common.delete', 'Eliminar')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!puedeGuardar} onClick={guardar} data-tour="pt-save">
            {t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}
