// «Insumos usados» en el detalle de la cita (fase 2a de insumos clínicos).
// El médico (o quien tenga `salud_supplies`) agrega lo que usó y cierra la
// lista; al cerrarla sale la existencia del consultorio o la bodega y queda
// el costo. Si no usó nada, la cierra «sin insumos». La recepción la ve para
// cobrar. Para corregir se reabre, mientras la cita no esté cobrada.
// Si el tipo de cita tiene kit (fase 2d), un botón agrega lo que falta de él.
// La misma sección aparece en la consulta (EncounterEditor).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../Button.jsx';
import Icon from '../Icon.jsx';
import Autocomplete from '../Autocomplete.jsx';
import { useConfirm } from '../ConfirmDialog.jsx';
import {
  addSupply, applySupplyKit, closeSupplies, getSupplies, removeSupply, reopenSupplies, updateSupply,
} from '../../api/salud.js';
import { listLots } from '../../api/inventory.js';
import { useProductSearch } from '../../hooks/useProductSearch.js';
import { useBranches } from '../../hooks/useMasters.js';
import { useStockLocations } from '../../hooks/useOperations.js';
import { BODEGA, fechaCorta, locationOptions } from '../../lib/lots.js';
import { Q } from '../../lib/caja.js';
import { SUPPLY_STATUS, isShort, lotSummary, shortages, supplyPlace } from '../../lib/supplies.js';
import { gtDate, gtTime } from '../../lib/agenda.js';

const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });
const fecha = (iso) => { const [a, m, d] = gtDate(iso).split('-'); return `${d}/${m}/${a}`; };

const vacio = (view) => ({
  id: null, productId: '', quantity: '1', lotId: '',
  branchId: view?.defaultBranchId ?? '',
  location: view?.defaultLocationId == null ? BODEGA : String(view.defaultLocationId),
});

export default function AppointmentSupplies({ appointmentId, pushToast, onStatusChange }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { items: branches } = useBranches();
  const { items: locations } = useStockLocations();
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const [lots, setLots] = useState([]);
  const [reopen, setReopen] = useState(null);
  const busqueda = useProductSearch([]);

  const aplicar = useCallback((v) => {
    setView(v);
    onStatusChange?.(v.status);
  }, [onStatusChange]);

  useEffect(() => {
    let vivo = true;
    getSupplies(appointmentId)
      .then((v) => { if (vivo) { setView(v); setError(null); } })
      .catch((e) => { if (vivo) setError(e); });
    return () => { vivo = false; };
  }, [appointmentId]);

  // Al editar, el producto del renglón no está en la búsqueda: se siembra.
  const candidatos = useMemo(() => {
    const base = busqueda.candidates;
    const seed = form?.seed;
    return seed && !base.some((p) => String(p.id) === String(seed.id)) ? [seed, ...base] : base;
  }, [busqueda.candidates, form?.seed]);
  const elegido = useMemo(() => candidatos.find((p) => String(p.id) === String(form?.productId)) || null,
    [candidatos, form?.productId]);
  const conLotes = elegido ? Boolean(elegido.lotControl) && elegido.lotControl !== 'none' : false;
  const locationId = form && form.location !== BODEGA ? Number(form.location) : null;

  // Lotes con existencia del producto en ese lugar, para elegir uno.
  useEffect(() => {
    if (!form || !conLotes || !form.branchId) { setLots([]); return undefined; }
    let vivo = true;
    listLots({ productId: elegido.id, branchId: form.branchId })
      .then((rows) => { if (vivo) setLots((Array.isArray(rows) ? rows : []).filter((l) => (l.locationId ?? null) === locationId && Number(l.quantity) > 0)); })
      .catch(() => { if (vivo) setLots([]); });
    return () => { vivo = false; };
  }, [form?.branchId, locationId, conLotes, elegido?.id]);

  const correr = async (fn, okMsg) => {
    setBusy(true);
    try {
      const v = await fn();
      aplicar(v);
      if (okMsg) pushToast?.(okMsg, 'success');
      return true;
    } catch (err) {
      pushToast?.(err.message, 'danger');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const guardar = async () => {
    const cantidad = Number(form.quantity);
    if (!elegido) return pushToast?.(t('supplies.err.product', 'Elige el insumo'), 'danger');
    if (!(cantidad > 0)) return pushToast?.(t('supplies.err.quantity', 'La cantidad debe ser mayor que cero'), 'danger');
    if (!form.branchId) return pushToast?.(t('supplies.err.branch', 'Elige de qué sucursal sale'), 'danger');
    const body = {
      productId: elegido.id, quantity: cantidad, branchId: Number(form.branchId), locationId,
      lotId: conLotes && form.lotId ? Number(form.lotId) : null,
    };
    const ok = await correr(() => (form.id ? updateSupply(form.id, body) : addSupply(appointmentId, body)),
      form.id ? t('supplies.updated', 'Insumo actualizado') : t('supplies.added', 'Insumo agregado'));
    if (ok) { setForm(null); busqueda.remember(null); }
  };

  const editar = (it) => {
    busqueda.remember(null);
    setForm({
      id: it.id, productId: it.productId, quantity: String(Number(it.quantity)), lotId: it.lotId ? String(it.lotId) : '',
      branchId: it.branchId, location: it.locationId == null ? BODEGA : String(it.locationId),
      seed: { id: it.productId, name: it.productName, sku: it.sku, unit: it.unit, tracksStock: true, lotControl: it.usesLots ? 'lot' : 'none' },
    });
  };

  const quitar = async (it) => {
    const ok = await confirm({
      title: t('supplies.removeTitle', '¿Quitar el insumo?'),
      message: t('supplies.removeMsg', 'Se quita {{name}} de la lista. No mueve existencias: la lista sigue abierta.', { name: it.productName }),
      confirmLabel: t('common.remove', 'Quitar'), danger: true, icon: 'trash',
    });
    if (ok) await correr(() => removeSupply(it.id), t('supplies.removed', 'Insumo quitado'));
  };

  const cerrar = async (none) => {
    const ok = await confirm({
      title: none ? t('supplies.noneTitle', '¿No se usaron insumos?') : t('supplies.closeTitle', '¿Cerrar la lista de insumos?'),
      message: none
        ? t('supplies.noneMsg', 'Queda constancia de que en esta cita no se usaron insumos. Así se puede facturar solo la consulta.')
        : t('supplies.closeMsg', 'Sale la existencia de cada insumo de su consultorio o bodega y se registra su costo. Todos se cobran al facturar. Para corregir después hay que reabrir la lista.'),
      confirmLabel: none ? t('supplies.noneConfirm', 'No se usaron') : t('supplies.closeConfirm', 'Cerrar lista'),
      icon: 'check',
    });
    if (!ok) return;
    await correr(() => closeSupplies(appointmentId, none),
      none ? t('supplies.noneDone', 'Registrado: sin insumos') : t('supplies.closed', 'Insumos registrados y descontados'));
  };

  const aplicarKit = () => correr(() => applySupplyKit(appointmentId),
    t('supplies.kitApplied', 'Kit aplicado: revisa las cantidades antes de cerrar la lista'));

  const reabrir = async () => {
    const ok = await correr(() => reopenSupplies(appointmentId, reopen.trim()), t('supplies.reopened', 'Lista reabierta: la existencia volvió a su lugar'));
    if (ok) setReopen(null);
  };

  if (error) {
    return (
      <div className="supplies-card">
        <p className="muted body-small">{t('supplies.loadError', 'No se pudieron cargar los insumos de la cita.')}</p>
      </div>
    );
  }
  if (!view) {
    return <div className="supplies-card"><p className="muted body-small">{t('common.loading', 'Cargando…')}</p></div>;
  }

  const st = SUPPLY_STATUS[view.status] || SUPPLY_STATUS.pendiente;
  const faltan = shortages(view);
  const hayRenglones = view.items.length > 0;

  return (
    <div className="supplies-card">
      <div className="supplies-head">
        <Icon name="box" size={18} />
        <strong className="ag-grow">{t('supplies.title', 'Insumos usados')}</strong>
        <span className={`badge-m3 ${st.badge}`}><Icon name={st.icon} size={14} />{t(`supplies.status.${view.status}`, st.label)}</span>
      </div>

      {hayRenglones ? (
        <ul className="supplies-list">
          {view.items.map((it) => (
            <li key={it.id} className="supplies-row">
              <div className="supplies-row-main">
                <div className="ag-grow">
                  <div>{it.productName}</div>
                  {it.vaccine && (
                    <div className="muted body-small">
                      {view.status === 'registrados'
                        ? t('supplies.vaccineInCard', 'Vacuna: anotada en el carnet del paciente')
                        : t('supplies.vaccineToCard', 'Vacuna: al cerrar la lista se anota en el carnet del paciente')}
                    </div>
                  )}
                  <div className="muted body-small">{supplyPlace(it, t)}{lotSummary(it, t) ? ` · ${lotSummary(it, t)}` : ''}</div>
                  {isShort(it) && (
                    <div className="supplies-short body-small">
                      <Icon name="alert" size={14} />
                      {t('supplies.short', 'Solo hay {{n}} ahí', { n: num(it.available) })}
                    </div>
                  )}
                </div>
                <div className="supplies-amount">
                  <div className="mono">{num(it.quantity)} {it.unit || ''}</div>
                  <div className="muted body-small mono">{Q(it.total)}</div>
                </div>
                {view.editable && (
                  <div className="supplies-row-actions">
                    <button type="button" className="icon-btn" title={t('common.edit', 'Editar')} aria-label={t('common.edit', 'Editar')}
                      disabled={busy} onClick={() => editar(it)}><Icon name="edit" size={16} /></button>
                    <button type="button" className="icon-btn" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
                      disabled={busy} onClick={() => quitar(it)}><Icon name="trash" size={16} /></button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : view.status === 'sin_insumos' ? (
        <p className="muted body-small">{t('supplies.noneUsed', 'En esta cita no se usaron insumos.')}</p>
      ) : (
        <p className="muted body-small">{view.editable
          ? t('supplies.emptyEditable', 'Agrega lo que se usó. Si no se usó nada, márcalo para poder facturar solo la consulta.')
          : t('supplies.emptyPending', 'El médico todavía no registra los insumos de esta cita.')}</p>
      )}

      {hayRenglones && (
        <div className="supplies-total">
          <span className="muted">{t('supplies.total', 'Total de insumos')}</span>
          <strong className="mono">{Q(view.total)}</strong>
        </div>
      )}

      {form && (
        <div className="salud-row supplies-form">
          <div className="form-grid salud-row-fields ag-grow">
            <div className="field-group span-2">
              <label className="field-label">{t('supplies.product', 'Insumo *')}</label>
              <Autocomplete value={form.productId}
                onChange={(id) => { busqueda.remember(id); setForm((f) => ({ ...f, productId: id == null ? '' : id, lotId: '' })); }}
                onQueryChange={busqueda.setQuery}
                options={candidatos.filter((p) => p.tracksStock !== false).map((p) => ({ id: p.id, name: `${p.name} · ${p.sku}` }))}
                placeholder={t('lots.adjust.productPlaceholder', 'Buscar por SKU o nombre…')}
                emptyText={t('common.noResults', 'Sin coincidencias')}
                aria-label={t('supplies.product', 'Insumo *')} />
            </div>
            <div className="field-group">
              <label className="field-label">{t('supplies.quantity', 'Cantidad *')}{elegido?.unit ? ` (${elegido.unit})` : ''}</label>
              <input type="number" min="0" step="any" className="field-input mono" value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
            </div>
            <div className="field-group">
              <label className="field-label">{t('common.branch', 'Sucursal')}</label>
              <Autocomplete value={form.branchId} allowClear={false}
                onChange={(id) => setForm((f) => ({ ...f, branchId: id == null ? '' : id, location: BODEGA, lotId: '' }))}
                options={branches.map((b) => ({ id: b.id, name: b.name }))}
                emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('common.branch', 'Sucursal')} />
            </div>
            <div className="field-group span-2">
              <label className="field-label">{t('supplies.from', 'Sale de')}</label>
              <Autocomplete value={form.location} allowClear={false}
                onChange={(id) => setForm((f) => ({ ...f, location: id == null || id === '' ? BODEGA : String(id), lotId: '' }))}
                options={locationOptions(locations, form.branchId, t)}
                emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('supplies.from', 'Sale de')} />
            </div>
            {conLotes && (
              <div className="field-group span-2">
                <label className="field-label">{t('lots.lot', 'Lote')}</label>
                <Autocomplete value={form.lotId || 'auto'} allowClear={false}
                  onChange={(id) => setForm((f) => ({ ...f, lotId: id == null || id === 'auto' ? '' : String(id) }))}
                  options={[{ id: 'auto', name: t('lots.adjust.fefo', 'Automático: el que vence primero') },
                    ...lots.map((l) => ({ id: String(l.lotId), name: `${l.code} · ${t('lots.expires', 'Vence')} ${fechaCorta(l.expiry)} · ${num(l.quantity)}${l.expired ? ` · ${t('lots.state.expired', 'Vencido')}` : ''}` }))]}
                  emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('lots.lot', 'Lote')} />
              </div>
            )}
          </div>
          <div className="salud-inline-actions">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setForm(null); busqueda.remember(null); }}>
              {t('common.cancel', 'Cancelar')}
            </Button>
            <Button type="button" variant="accent" icon="check" disabled={busy} onClick={guardar}>
              {form.id ? t('common.save', 'Guardar') : t('supplies.add', 'Agregar')}
            </Button>
          </div>
        </div>
      )}

      {reopen != null && (
        <div className="salud-row">
          <div className="field-group ag-grow">
            <label className="field-label">{t('supplies.reopenReason', 'Motivo para reabrir *')}</label>
            <input className="field-input" autoFocus maxLength={300} value={reopen}
              aria-label={t('supplies.reopenReason', 'Motivo para reabrir *')} onChange={(e) => setReopen(e.target.value)} />
            <p className="muted body-small">{t('supplies.reopenHint', 'Lo que salió vuelve a su lote y lugar, y se reversa el costo.')}</p>
          </div>
          <div className="salud-inline-actions">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setReopen(null)}>{t('common.back', 'Volver')}</Button>
            <Button type="button" variant="tonal" icon="edit" disabled={busy || !reopen.trim()} onClick={reabrir}>
              {t('supplies.reopen', 'Reabrir lista')}
            </Button>
          </div>
        </div>
      )}

      {view.status !== 'pendiente' && (
        <p className="muted body-small">
          {view.closedByName
            ? t('supplies.closedBy', 'Cerrada por {{name}} el {{date}} a las {{time}}', { name: view.closedByName, date: fecha(view.closedAt), time: gtTime(view.closedAt) })
            : t('supplies.closedAt', 'Cerrada el {{date}} a las {{time}}', { date: fecha(view.closedAt), time: gtTime(view.closedAt) })}
          {view.charged ? ` · ${t('supplies.chargedHint', 'La cita ya está cobrada: para corregir, anula el cobro.')}` : ''}
        </p>
      )}

      {!form && reopen == null && (view.editable || view.canReopen) && (
        <div className="salud-inline-actions">
          {view.editable && view.kitPending > 0 && (
            <Button type="button" variant="tonal" icon="box" disabled={busy} onClick={aplicarKit}
              title={t('supplies.kitHint', 'Agrega lo del kit del tipo de cita que todavía no está en la lista')}>
              {t('supplies.applyKit', 'Aplicar kit ({{count}})', { count: view.kitPending })}
            </Button>
          )}
          {view.editable && (
            <Button type="button" variant="ghost" icon="plus" disabled={busy} onClick={() => setForm(vacio(view))}>
              {t('supplies.addItem', 'Agregar insumo')}
            </Button>
          )}
          {view.editable && !hayRenglones && (
            <Button type="button" variant="tonal" disabled={busy} onClick={() => cerrar(true)}>
              {t('supplies.none', 'No se usaron insumos')}
            </Button>
          )}
          {view.editable && hayRenglones && (
            <Button type="button" variant="accent" icon="check" disabled={busy || faltan > 0}
              title={faltan > 0 ? t('supplies.shortHint', 'Hay insumos sin existencia suficiente en su lugar') : undefined}
              onClick={() => cerrar(false)}>
              {t('supplies.close', 'Cerrar lista')}
            </Button>
          )}
          {view.canReopen && (
            <Button type="button" variant="ghost" icon="edit" disabled={busy} onClick={() => setReopen('')}>
              {t('supplies.reopen', 'Reabrir lista')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
