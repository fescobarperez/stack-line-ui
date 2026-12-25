// Stackline — Centros de Costo (catálogo)
// Data-driven contra /api/cost-centers (hook useCostCenters). El análisis de gasto
// por centro se omite: el backend aún no etiqueta transacciones con centro de costo.
import React, { useState, useMemo } from 'react';
import Autocomplete from '../components/Autocomplete.jsx';
import StatCard from '../components/StatCard.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useCostCenters } from '../hooks/useMasters.js';
import { createCostCenter, updateCostCenter } from '../api/wave2.js';
import i18n from 'i18next';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const GROUPS = ['Sucursales', 'Administración', 'Operación'];
/** El grupo se guarda como texto; los de fábrica se muestran en el idioma activo. */
const GROUP_KEYS = { 'Sucursales': 'costcenters.groupBranches', 'Administración': 'costcenters.groupAdmin', 'Operación': 'costcenters.groupOperations' };
const groupLabel = (g) => (GROUP_KEYS[g] ? i18n.t(GROUP_KEYS[g], g) : g);
const TYPE_LABEL = { get profit() { return i18n.t('costcenters.typeProfit', 'Centro de Utilidad'); }, get cost() { return i18n.t('costcenters.typeCost', 'Centro de Costo'); } };
const TYPE_CLASS = { profit: 'success', cost: '' };

function CenterModal({ center, onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(center || { code: '', name: '', group: GROUPS[0], type: 'cost', responsible: '', budget: '', active: true });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.code.trim() && form.name.trim() && Number(form.budget) >= 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{center ? t('costcenters.editCenter', 'Editar centro') : t('costcenters.newCenter', 'Nuevo centro de costo')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field-group">
              <label className="field-label">{t('common.code', 'Código')}</label>
              <input className="field-input" placeholder="CC-XXX" value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} disabled={!!center} />
            </div>
            <div className="field-group">
              <label className="field-label">{t('common.type', 'Tipo')}</label>
              <Autocomplete value={form.type}
                onChange={(id) => set('type', id == null ? '' : String(id))}
                options={[{ id: 'cost', name: t('costcenters.typeCost', 'Centro de Costo') }, { id: 'profit', name: t('costcenters.typeProfit', 'Centro de Utilidad') }]}
                allowClear={false}
                emptyText={t('common.noMatches', 'Sin coincidencias')}
                aria-label={t('common.type', 'Tipo')} />
            </div>
          </div>
          <div className="field-group">
            <label className="field-label">{t('common.name', 'Nombre')}</label>
            <input className="field-input" placeholder={t('costcenters.namePlaceholder', 'Nombre del centro')} value={form.name} onChange={(e) => set('name', e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label">{t('costcenters.group', 'Grupo')}</label>
            <Autocomplete value={form.group} onChange={(id) => set('group', id == null ? '' : String(id))}
              options={GROUPS.map((g) => ({ id: g, name: groupLabel(g) }))}
              allowClear={false} emptyText={t('costcenters.sinGrupos', 'Sin grupos')} aria-label={t('costcenters.group', 'Grupo')} />
          </div>
          <div className="field-group">
            <label className="field-label">{t('costcenters.monthlyBudget', 'Presupuesto mensual (Q)')}</label>
            <input className="field-input" type="number" min="0" step="100" placeholder="0.00" value={form.budget} onChange={(e) => set('budget', e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid} onClick={() => onSave({ ...form, budget: Number(form.budget) })}>
            {center ? t('costcenters.saveChanges', 'Guardar cambios') : t('costcenters.createCenter', 'Crear centro')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function CostCenters({ pushToast }) {
  const { t } = useTranslation();
  const { items: centers, source, reload } = useCostCenters();
  const [editTarget, setEditTarget] = useState(null);
  const [showModal, setShowModal] = useState(false);

  const groups = useMemo(() => {
    const present = [...new Set(centers.map((c) => c.group))];
    return [...GROUPS.filter((g) => present.includes(g)), ...present.filter((g) => !GROUPS.includes(g))];
  }, [centers]);

  const activeCount = centers.filter((c) => c.active).length;
  const totalBudget = centers.filter((c) => c.active).reduce((s, c) => s + c.budget, 0);

  const openEdit = (c) => { setEditTarget(c); setShowModal(true); };
  const openNew = () => { setEditTarget(null); setShowModal(true); };

  const toApi = (form) => ({
    code: form.code, name: form.name, costGroup: form.group, centerType: form.type,
    responsibleUserId: null, budget: form.budget, active: form.active,
  });

  const saveCenter = async (form) => {
    try {
      if (editTarget) await updateCostCenter(editTarget.id, toApi(form));
      else await createCostCenter(toApi(form));
      await reload();
      pushToast(editTarget
        ? t('costcenters.updated', 'Centro "{{name}}" actualizado', { name: form.name })
        : t('costcenters.created', 'Centro "{{name}}" creado', { name: form.name }), 'success');
      setShowModal(false);
    } catch (err) {
      pushToast(t('costcenters.noSePudoGuardarElCentro', 'No se pudo guardar el centro:') + ' ' + err.message, 'danger');
    }
  };

  const toggleActive = async (c) => {
    try {
      await updateCostCenter(c.id, toApi({ ...c, active: !c.active }));
      await reload();
    } catch (err) {
      pushToast(t('costcenters.noSePudoCambiarElEstado', 'No se pudo cambiar el estado:') + ' ' + err.message, 'danger');
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('costcenters.title', 'Centros de Costo')}</div>
          <div className="page-sub">
            {t('costcenters.subtitle', 'Catálogo de centros de costo y utilidad')}
            {source === 'mock' && <span className="badge-m3" style={{ marginLeft: 8 }}>demo</span>}
          </div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" onClick={openNew}>{t('costcenters.newCenter', 'Nuevo centro')}</Button>
        </div>
      </div>

      <div className="stat-grid" style={{ marginBottom: 20 }}>
        <StatCard icon="branch"
          label={t('costcenters.activeCenters', 'Centros activos')}
          value={activeCount}
          foot={<>{centers.length} {t('costcenters.inTotal', 'en total')}</>}
        />
        <StatCard icon="cash"
          label={t('costcenters.totalBudget', 'Presupuesto total')}
          value={Q(totalBudget)}
          foot={t('costcenters.mensualCentrosActivos', 'mensual · centros activos')}
        />
      </div>

      <div className="card card-outlined">
        <table className="mtable tbl-stack" data-title-col="1">
          <thead>
            <tr>
              <th>{t('common.code', 'Código')}</th>
              <th>{t('common.name', 'Nombre')}</th>
              <th className="hide-tablet">{t('costcenters.group', 'Grupo')}</th>
              <th>{t('common.type', 'Tipo')}</th>
              <th className="hide-tablet">{t('costcenters.responsible', 'Responsable')}</th>
              <th className="r">{t('costcenters.budgetPerMonth', 'Presupuesto / mes')}</th>
              <th>{t('common.status', 'Estado')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {centers.length === 0 && <tr><td colSpan={8}><div className="tbl-empty">{t('costcenters.sinCentrosDeCosto', 'Sin centros de costo')}</div></td></tr>}
            {groups.map((grp) => (
              <React.Fragment key={grp}>
                <tr className="section"><td colSpan={8}>{grp.toUpperCase()}</td></tr>
                {centers.filter((c) => c.group === grp).map((c) => (
                  <tr key={c.id} style={{ opacity: c.active ? 1 : 0.55 }}>
                    <td><strong className="num">{c.code}</strong></td>
                    <td><span className="nm">{c.name}</span></td>
                    <td className="hide-tablet" style={{ color: 'var(--muted)' }}>{groupLabel(c.group)}</td>
                    <td><span className={`badge-m3 ${c.type === 'profit' ? 'success' : ''}`}>{TYPE_LABEL[c.type] || c.type}</span></td>
                    <td className="hide-tablet">{c.responsible || '—'}</td>
                    <td className="r num">{Q(c.budget)}</td>
                    <td><StatusBadge tone={c.active ? 'success' : undefined}>{c.active ? t('common.active', 'Activo') : t('common.inactive', 'Inactivo')}</StatusBadge></td>
                    <td className="stack-actions">
                      <div style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                        <button className="icon-btn" title={t('common.edit', 'Editar')} style={{ width: 32, height: 32 }} onClick={() => openEdit(c)}><Icon name="edit" size={18} /></button>
                        <Button variant="ghost" size="sm" onClick={() => toggleActive(c)}>{c.active ? t('costcenters.deactivate', 'Desactivar') : t('costcenters.activate', 'Activar')}</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && <CenterModal center={editTarget} onSave={saveCenter} onClose={() => setShowModal(false)} />}
    </div>
  );
}
