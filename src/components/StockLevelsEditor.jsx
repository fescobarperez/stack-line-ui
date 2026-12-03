// Mínimo y punto de reorden de un producto por sucursal y ubicación (bodega o
// consultorio), en el detalle del producto. Sin filas, el producto sigue con
// su stock mínimo general. Se guarda la lista completa (PUT /api/stock/levels).
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import { listLevels, saveLevels } from '../api/inventory.js';
import { BODEGA, locationOptions } from '../lib/lots.js';

const qty = (v) => (v == null ? '—' : Number(v).toLocaleString('es-GT', { maximumFractionDigits: 3 }));

const desdeApi = (l) => ({
  branchId: l.branchId, location: l.locationId == null ? BODEGA : String(l.locationId),
  minQty: String(l.minQty ?? ''), reorderQty: l.reorderQty == null ? '' : String(l.reorderQty), available: l.available,
});

export default function StockLevelsEditor({ productId, unit, generalMin, branches = [], locations = [], pushToast, onSaved }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState([]);
  const [state, setState] = useState({ loading: true, error: null });
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const cargar = useCallback(() => {
    setState({ loading: true, error: null });
    return listLevels(productId)
      .then((r) => { setRows((Array.isArray(r) ? r : []).map(desdeApi)); setState({ loading: false, error: null }); setDirty(false); })
      .catch((e) => setState({ loading: false, error: e }));
  }, [productId]);
  useEffect(() => { cargar(); }, [cargar]);

  const cambiar = (i, k, v) => { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'branchId' ? { location: BODEGA } : {}) } : r))); setDirty(true); };
  const agregar = () => { setRows((rs) => [...rs, { branchId: branches[0]?.id ?? '', location: BODEGA, minQty: '', reorderQty: '', available: null }]); setDirty(true); };
  const quitar = (i) => { setRows((rs) => rs.filter((_, j) => j !== i)); setDirty(true); };

  const guardar = async () => {
    const levels = rows.map((r) => ({
      branchId: Number(r.branchId),
      locationId: r.location === BODEGA ? null : Number(r.location),
      minQty: Number(r.minQty || 0),
      reorderQty: r.reorderQty === '' ? null : Number(r.reorderQty),
    }));
    if (levels.some((l) => !l.branchId)) return pushToast?.(t('levels.err.branch', 'Cada fila necesita su sucursal'), 'danger');
    setSaving(true);
    try {
      const r = await saveLevels(productId, levels);
      setRows((Array.isArray(r) ? r : []).map(desdeApi));
      setDirty(false);
      pushToast?.(t('levels.saved', 'Mínimos guardados'), 'success');
      onSaved?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card levels-card">
      <div className="card-head">
        <h3>{t('levels.title', 'Mínimos por ubicación')}</h3>
        <Button icon="plus" variant="ghost" size="sm" onClick={agregar}>{t('levels.add', 'Agregar')}</Button>
      </div>
      <div className="card-body flush">
        {state.loading ? (
          <p className="muted lots-empty">{t('common.loading', 'Cargando…')}</p>
        ) : state.error ? (
          <p className="muted lots-empty">{t('levels.loadError', 'No se pudieron cargar los mínimos.')}</p>
        ) : rows.length === 0 ? (
          <p className="muted lots-empty">
            {t('levels.empty', 'Sin mínimos por ubicación: se usa el stock mínimo general ({{min}}) contra todas las sucursales.', { min: qty(generalMin) })}
          </p>
        ) : (
          <div className="levels-list">
            {rows.map((r, i) => (
              <div className="levels-row" key={i}>
                <div className="levels-place">
                  <div className="field">
                    <label>{t('inventory.headers.branch', 'Sucursal')}</label>
                    <Autocomplete value={r.branchId} onChange={(id) => cambiar(i, 'branchId', id == null ? '' : id)}
                      options={branches.map((b) => ({ id: b.id, name: b.name }))} allowClear={false}
                      emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('inventory.headers.branch', 'Sucursal')} />
                  </div>
                  <div className="field">
                    <label>{t('locations.where', 'Ubicación')}</label>
                    <Autocomplete value={r.location} onChange={(id) => cambiar(i, 'location', id == null || id === '' ? BODEGA : String(id))}
                      options={locationOptions(locations, r.branchId, t)} allowClear={false}
                      emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('locations.where', 'Ubicación')} />
                  </div>
                </div>
                <div className="levels-nums">
                  <div className="field">
                    <label>{t('levels.min', 'Mínimo')}</label>
                    <input type="number" min="0" className="field-input mono" value={r.minQty} placeholder="0"
                      onChange={(e) => cambiar(i, 'minQty', e.target.value)} />
                  </div>
                  <div className="field">
                    <label>{t('levels.reorder', 'Reorden')}</label>
                    <input type="number" min="0" className="field-input mono" value={r.reorderQty} placeholder="—"
                      onChange={(e) => cambiar(i, 'reorderQty', e.target.value)} />
                  </div>
                  <div className="field levels-available">
                    <label>{t('alerts.headers.available', 'Hay')}</label>
                    <span className="mono muted">{qty(r.available)} {r.available != null ? unit || '' : ''}</span>
                  </div>
                  <button className="icon-btn levels-remove" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
                    onClick={() => quitar(i)}><Icon name="trash" size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {dirty && (
        <div className="card-foot row gap-8 levels-foot">
          <span className="cfg-hint">{t('levels.hint', 'Debajo del punto de reorden avisa para pedir o reabastecer; debajo del mínimo, en rojo.')}</span>
          <div className="grow" />
          <Button onClick={cargar} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" onClick={guardar} disabled={saving}>
            {saving ? t('common.saving', 'Guardando…') : t('common.save', 'Guardar')}
          </Button>
        </div>
      )}
    </div>
  );
}
