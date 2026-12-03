// Kit de insumos de un tipo de cita (fase 2d de insumos clínicos): lo que
// suele usarse, por ejemplo «Aplicación IM: 1 jeringa, 1 torunda, 1 par de
// guantes». Es un atajo: en la cita se aplica para llenar la lista y se
// ajusta. No cobra nada solo; cada insumo registrado se cobra a su precio.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../Button.jsx';
import Icon from '../Icon.jsx';
import Autocomplete from '../Autocomplete.jsx';
import { useProductSearch } from '../../hooks/useProductSearch.js';
import { MAX_KIT, addKitRow, kitErrors } from '../../lib/supplies.js';

export default function TypeKitEditor({ rows, onChange, readOnly = false, loading = false }) {
  const { t } = useTranslation();
  const busqueda = useProductSearch([]);
  const [nuevo, setNuevo] = useState({ productId: '', quantity: '1' });
  const errores = kitErrors(rows);
  const yaEstan = new Set(rows.map((r) => String(r.productId)));

  const agregar = () => {
    const p = busqueda.remember(nuevo.productId);
    if (!p) return;
    onChange(addKitRow(rows, p, nuevo.quantity || '1'));
    setNuevo({ productId: '', quantity: '1' });
    busqueda.remember(null);
  };

  const cambiar = (productId, quantity) => onChange(rows.map((r) => (r.productId === productId ? { ...r, quantity } : r)));
  const quitar = (productId) => onChange(rows.filter((r) => r.productId !== productId));

  return (
    <div className="kit-editor span-2">
      <div className="kit-head">
        <Icon name="box" size={18} />
        <strong className="ag-grow">{t('kit.title', 'Kit de insumos')}</strong>
      </div>
      <p className="muted body-small">
        {t('kit.help', 'Lo que suele usarse en este tipo de cita. En la cita se aplica con un botón para llenar la lista de insumos, y se ajusta. No se cobra solo: cada insumo registrado se cobra a su precio de venta.')}
      </p>

      {loading ? (
        <p className="muted body-small">{t('common.loading', 'Cargando…')}</p>
      ) : rows.length === 0 ? (
        <p className="muted body-small">{t('kit.empty', 'Sin kit.')}</p>
      ) : (
        <ul className="kit-list">
          {rows.map((r) => (
            <li key={r.productId} className="kit-row">
              <div className="ag-grow">
                <div>{r.name}</div>
                <div className="muted body-small">
                  {r.sku}
                  {!r.usable && <span className="kit-warn"> · {t('kit.notStock', 'No lleva existencias: no se aplicará')}</span>}
                </div>
              </div>
              {readOnly ? (
                <span className="mono">{r.quantity} {r.unit || ''}</span>
              ) : (
                <>
                  <input type="number" min="0" step="any" className={`field-input mono kit-qty${errores.includes(r.productId) ? ' is-invalid' : ''}`}
                    value={r.quantity} aria-label={t('kit.quantityOf', 'Cantidad de {{name}}', { name: r.name })}
                    onChange={(e) => cambiar(r.productId, e.target.value)} />
                  <button type="button" className="icon-btn" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
                    onClick={() => quitar(r.productId)}><Icon name="trash" size={16} /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {!readOnly && !loading && rows.length < MAX_KIT && (
        <div className="kit-add">
          <div className="field-group ag-grow">
            <label className="field-label">{t('kit.add', 'Agregar al kit')}</label>
            <Autocomplete value={nuevo.productId}
              onChange={(id) => { busqueda.remember(id); setNuevo((n) => ({ ...n, productId: id == null ? '' : id })); }}
              onQueryChange={busqueda.setQuery}
              options={busqueda.candidates.filter((p) => p.tracksStock !== false && !yaEstan.has(String(p.id)))
                .map((p) => ({ id: p.id, name: `${p.name} · ${p.sku}` }))}
              placeholder={t('lots.adjust.productPlaceholder', 'Buscar por SKU o nombre…')}
              emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('kit.add', 'Agregar al kit')} />
          </div>
          <div className="field-group kit-add-qty">
            <label className="field-label">{t('kit.quantity', 'Cantidad')}</label>
            <input type="number" min="0" step="any" className="field-input mono" value={nuevo.quantity}
              aria-label={t('kit.quantity', 'Cantidad')} onChange={(e) => setNuevo((n) => ({ ...n, quantity: e.target.value }))} />
          </div>
          <Button type="button" variant="tonal" icon="plus" disabled={!nuevo.productId || !(Number(nuevo.quantity) > 0)} onClick={agregar}>
            {t('supplies.add', 'Agregar')}
          </Button>
        </div>
      )}
    </div>
  );
}
