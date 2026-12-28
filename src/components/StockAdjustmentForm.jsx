// Ajuste manual de inventario (POST /api/stock/adjustments), en la bodega de
// la sucursal o en un consultorio.
// Con un producto que maneja lotes: una entrada pide el lote (y su
// vencimiento si lo exige); una salida sale del que vence primero o del lote
// que se elija.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SlideIndicator from './SlideIndicator.jsx';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import DatePicker from './DatePicker.jsx';
import { createAdjustment, listLots } from '../api/inventory.js';
import { useProductSearch } from '../hooks/useProductSearch.js';
import { BODEGA, fechaCorta, locationOptions } from '../lib/lots.js';
import { useTourScreen } from '../tours/TourContext.js';

const vacio = (branchId) => ({
  productId: '', direction: 'out', reason: 'merma', quantity: '', branchId: branchId ?? '', locationId: BODEGA,
  lotCode: '', expiry: '', lotId: '', note: '',
});

const REASONS = {
  out: ['merma', 'dano', 'vencimiento', 'conteo', 'consumo'],
  in: ['inicial', 'conteo', 'devolucion', 'otro'],
};

export default function StockAdjustmentForm({ products = [], branches = [], locations = [], pushToast, onDone }) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => vacio(branches[0]?.id));
  const [lots, setLots] = useState([]);
  const [saving, setSaving] = useState(false);
  const busqueda = useProductSearch(products);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (f.branchId === '' && branches[0]) set('branchId', branches[0].id);
  }, [branches, f.branchId]);

  const product = useMemo(() => busqueda.candidates.find((p) => String(p.id) === String(f.productId)) || null,
    [busqueda.candidates, f.productId]);
  const usesLots = product && product.lotControl && product.lotControl !== 'none';
  const needsExpiry = product?.lotControl === 'lot_expiry';
  const locationId = f.locationId === BODEGA ? null : Number(f.locationId);

  // Lotes con existencia del producto ahí, para elegir de dónde sale.
  useEffect(() => {
    if (!usesLots || f.direction !== 'out' || !f.branchId) { setLots([]); return undefined; }
    let vivo = true;
    listLots({ productId: product.id, branchId: f.branchId })
      .then((rows) => { if (vivo) setLots((Array.isArray(rows) ? rows : []).filter((l) => (l.locationId ?? null) === locationId)); })
      .catch(() => { if (vivo) setLots([]); });
    return () => { vivo = false; };
  }, [usesLots, product?.id, f.branchId, f.direction, locationId]);

  const reasonLabel = {
    merma: t('lots.adjust.reason.merma', 'Merma / pérdida'),
    dano: t('lots.adjust.reason.dano', 'Rotura / daño'),
    vencimiento: t('lots.adjust.reason.vencimiento', 'Vencimiento'),
    conteo: t('lots.adjust.reason.conteo', 'Conteo físico'),
    consumo: t('lots.adjust.reason.consumo', 'Consumo interno'),
    inicial: t('lots.adjust.reason.inicial', 'Existencia inicial'),
    devolucion: t('lots.adjust.reason.devolucion', 'Devolución de cliente'),
    otro: t('lots.adjust.reason.otro', 'Otro'),
  };

  const submit = async () => {
    const cantidad = Number(f.quantity);
    if (!product) return pushToast?.(t('lots.adjust.err.product', 'Elige el producto'), 'danger');
    if (!f.branchId) return pushToast?.(t('lots.adjust.err.branch', 'Elige la sucursal'), 'danger');
    if (!(cantidad > 0)) return pushToast?.(t('lots.adjust.err.quantity', 'La cantidad debe ser mayor a cero'), 'danger');
    if (usesLots && f.direction === 'in' && !f.lotCode.trim()) {
      return pushToast?.(t('lots.adjust.err.lot', 'Indica el lote de lo que entra'), 'danger');
    }
    if (needsExpiry && f.direction === 'in' && !f.expiry) {
      return pushToast?.(t('lots.adjust.err.expiry', 'Indica el vencimiento del lote'), 'danger');
    }
    const motivo = reasonLabel[f.reason];
    setSaving(true);
    try {
      await createAdjustment({
        productId: product.id,
        branchId: Number(f.branchId),
        locationId,
        quantity: f.direction === 'out' ? -cantidad : cantidad,
        batch: usesLots && f.direction === 'in' ? f.lotCode.trim() : null,
        expiry: usesLots && f.direction === 'in' && f.expiry ? f.expiry : null,
        lotId: usesLots && f.direction === 'out' && f.lotId ? Number(f.lotId) : null,
        note: f.note.trim() ? `${motivo}: ${f.note.trim()}` : motivo,
        // El ERP decide la partida con esto: la existencia inicial no es un sobrante.
        reason: f.reason,
      });
      pushToast?.(t('lots.adjust.done', 'Ajuste registrado'), 'success');
      setF(vacio(f.branchId));
      busqueda.remember(null);
      onDone?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // Un ajuste a medio llenar se perdería al empezar un recorrido.
  useTourScreen({ ajustando: Boolean(f.productId || f.quantity || f.note) });

  return (
    <div className="card" data-tour="inv-adjust">
      <div className="card-head"><h3>{t('inventory.adjustment.title', 'Nuevo ajuste de inventario')}</h3></div>
      <div className="card-body">
        <div className="form-grid">
          <div className="field span-2">
            <label>{t('inventory.adjustment.product', 'Producto')}</label>
            <Autocomplete value={f.productId}
              onChange={(id) => {
                busqueda.remember(id);
                setF((x) => ({ ...x, productId: id == null ? '' : id, lotCode: '', expiry: '', lotId: '' }));
              }}
              onQueryChange={busqueda.setQuery}
              options={busqueda.candidates.filter((p) => p.tracksStock !== false).map((p) => ({ id: p.id, name: `${p.name} · ${p.sku}` }))}
              placeholder={t('lots.adjust.productPlaceholder', 'Buscar por SKU o nombre…')}
              emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('inventory.adjustment.product', 'Producto')} />
          </div>
          <div className="field">
            <label>{t('lots.adjust.direction', 'Movimiento')}</label>
            <div className="slide-seg">
              {['out', 'in'].map((d) => (
                <button key={d} type="button" className={`chip ${f.direction === d ? 'active' : ''}`}
                  onClick={() => setF((x) => ({ ...x, direction: d, reason: REASONS[d][0], lotId: '' }))}>
                  {d === 'out' ? t('lots.adjust.out', 'Salida') : t('lots.adjust.in', 'Entrada')}
                </button>
              ))}
              <SlideIndicator />
            </div>
          </div>
          <div className="field">
            <label>{t('lots.adjust.reasonLabel', 'Motivo')}</label>
            <Autocomplete value={f.reason} onChange={(id) => set('reason', id == null ? REASONS[f.direction][0] : String(id))}
              options={REASONS[f.direction].map((r) => ({ id: r, name: reasonLabel[r] }))}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('lots.adjust.reasonLabel', 'Motivo')} />
          </div>
          <div className="field">
            <label>{t('inventory.adjustment.quantity', 'Cantidad')}{product?.unit ? ` (${product.unit})` : ''}</label>
            <input type="number" min="0" className="mono" placeholder="0" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </div>
          <div className="field">
            <label>{t('common.branch', 'Sucursal')}</label>
            <Autocomplete value={f.branchId} onChange={(id) => setF((x) => ({ ...x, branchId: id == null ? '' : id, locationId: BODEGA, lotId: '' }))}
              options={branches.map((b) => ({ id: b.id, name: b.name }))}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('common.branch', 'Sucursal')} />
          </div>
          <div className="field span-2">
            <label>{t('locations.where', 'Ubicación')}</label>
            <Autocomplete value={f.locationId} onChange={(id) => setF((x) => ({ ...x, locationId: id == null || id === '' ? BODEGA : String(id), lotId: '' }))}
              options={locationOptions(locations, f.branchId, t)}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('locations.where', 'Ubicación')} />
          </div>

          {usesLots && f.direction === 'in' && (
            <>
              <div className="field">
                <label>{t('lots.lot', 'Lote')}</label>
                <input className="mono" maxLength={40} value={f.lotCode} placeholder={t('lots.lotPlaceholder', 'Código del lote')}
                  onChange={(e) => set('lotCode', e.target.value)} />
              </div>
              <div className="field">
                <label>{t('lots.expires', 'Vence')}{needsExpiry ? ' *' : ''}</label>
                <DatePicker value={f.expiry} onChange={(v) => set('expiry', v || '')} />
              </div>
            </>
          )}

          {usesLots && f.direction === 'out' && (
            <div className="field span-2">
              <label>{t('lots.lot', 'Lote')}</label>
              <Autocomplete value={f.lotId || 'auto'} onChange={(id) => set('lotId', id == null || id === 'auto' ? '' : id)}
                options={[{ id: 'auto', name: t('lots.adjust.fefo', 'Automático: el que vence primero') },
                  ...lots.map((l) => ({ id: l.lotId, name: `${l.code} · ${t('lots.expires', 'Vence')} ${fechaCorta(l.expiry)} · ${Number(l.quantity)}${l.expired ? ` · ${t('lots.state.expired', 'Vencido')}` : ''}` }))]}
                allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
                aria-label={t('lots.lot', 'Lote')} />
            </div>
          )}

          <div className="field span-2">
            <label>{t('lots.adjust.note', 'Justificación')}</label>
            <textarea rows="2" maxLength={200} placeholder={t('inventory.adjustment.reason', 'Detalle de la razón del ajuste…')}
              value={f.note} onChange={(e) => set('note', e.target.value)} />
          </div>
        </div>
        <div className="row gap-8 lots-form-actions">
          <Button icon="check" variant="accent" onClick={submit} disabled={saving}>
            {saving ? t('common.saving', 'Guardando…') : t('lots.adjust.submit', 'Registrar ajuste')}
          </Button>
          <Button onClick={() => { setF(vacio(f.branchId)); busqueda.remember(null); }} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button>
        </div>
      </div>
    </div>
  );
}
