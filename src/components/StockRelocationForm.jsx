// Reabastecer un consultorio desde la bodega de la sucursal (o mover entre
// ubicaciones de la misma sucursal): POST /api/stock/relocations. Con lotes,
// sale del que vence primero (o del elegido) y entra con el mismo lote.
// Se usa como tarjeta en Inventario → Ajustes y dentro de un diálogo desde el
// centro de alertas, ya con producto, destino y cantidad sugerida.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import { listLots, relocateStock } from '../api/inventory.js';
import { useProductSearch } from '../hooks/useProductSearch.js';
import { BODEGA, fechaCorta, locationOptions } from '../lib/lots.js';
import { useTourScreen } from '../tours/TourContext.js';

const inicial = (branchId, init = {}) => ({
  productId: init.productId ?? '',
  branchId: init.branchId ?? branchId ?? '',
  from: init.fromLocationId != null ? String(init.fromLocationId) : BODEGA,
  to: init.toLocationId != null ? String(init.toLocationId) : '',
  quantity: init.quantity != null ? String(init.quantity) : '',
  lotId: '',
  note: '',
});

const comoId = (v) => (v === BODEGA || v === '' ? null : Number(v));

export default function StockRelocationForm({
  products = [], branches = [], locations = [], initial, pushToast, onDone, onCancel, bare = false,
}) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => inicial(branches[0]?.id, initial));
  const [lots, setLots] = useState([]);
  const [saving, setSaving] = useState(false);
  const busqueda = useProductSearch(initial?.product ? [initial.product, ...products] : products);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (f.branchId === '' && branches[0]) set('branchId', branches[0].id);
  }, [branches, f.branchId]);

  const product = useMemo(() => busqueda.candidates.find((p) => String(p.id) === String(f.productId)) || null,
    [busqueda.candidates, f.productId]);
  const usesLots = product && product.lotControl && product.lotControl !== 'none';
  const opciones = locationOptions(locations, f.branchId, t);

  // Lotes con existencia en el origen, por si se quiere elegir uno.
  useEffect(() => {
    if (!usesLots || !f.branchId) { setLots([]); return undefined; }
    let vivo = true;
    const desde = comoId(f.from);
    listLots({ productId: product.id, branchId: f.branchId })
      .then((rows) => { if (vivo) setLots((Array.isArray(rows) ? rows : []).filter((l) => (l.locationId ?? null) === desde && !l.expired)); })
      .catch(() => { if (vivo) setLots([]); });
    return () => { vivo = false; };
  }, [usesLots, product?.id, f.branchId, f.from]);

  const submit = async () => {
    const cantidad = Number(f.quantity);
    if (!product) return pushToast?.(t('lots.adjust.err.product', 'Elige el producto'), 'danger');
    if (!f.to) return pushToast?.(t('relocation.err.to', 'Elige a dónde va'), 'danger');
    if (f.to === f.from) return pushToast?.(t('relocation.err.same', 'El origen y el destino son la misma ubicación'), 'danger');
    if (!(cantidad > 0)) return pushToast?.(t('lots.adjust.err.quantity', 'La cantidad debe ser mayor a cero'), 'danger');
    setSaving(true);
    try {
      await relocateStock({
        productId: product.id,
        branchId: Number(f.branchId),
        fromLocationId: comoId(f.from),
        toLocationId: comoId(f.to),
        quantity: cantidad,
        lotId: f.lotId ? Number(f.lotId) : null,
        note: f.note.trim() || null,
      });
      const destino = opciones.find((o) => o.id === f.to)?.name || '';
      pushToast?.(t('relocation.done', '{{qty}} {{unit}} de {{product}} a {{to}}', {
        qty: cantidad, unit: product.unit || '', product: product.name, to: destino,
      }), 'success');
      setF(inicial(f.branchId));
      busqueda.remember(null);
      onDone?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // Igual que en el ajuste: lo que está a medio llenar no se pierde.
  useTourScreen({ reubicando: Boolean(f.productId || f.quantity || f.note) });

  const cuerpo = (
    <>
      <div className="form-grid">
        <div className="field span-2">
          <label>{t('inventory.adjustment.product', 'Producto')}</label>
          <Autocomplete value={f.productId}
            onChange={(id) => { busqueda.remember(id); setF((x) => ({ ...x, productId: id == null ? '' : id, lotId: '' })); }}
            onQueryChange={busqueda.setQuery}
            options={busqueda.candidates.filter((p) => p.tracksStock !== false).map((p) => ({ id: p.id, name: `${p.name} · ${p.sku}` }))}
            placeholder={t('lots.adjust.productPlaceholder', 'Buscar por SKU o nombre…')}
            emptyText={t('common.noResults', 'Sin coincidencias')}
            aria-label={t('inventory.adjustment.product', 'Producto')} />
        </div>
        <div className="field span-2">
          <label>{t('common.branch', 'Sucursal')}</label>
          <Autocomplete value={f.branchId} onChange={(id) => setF((x) => ({ ...x, branchId: id == null ? '' : id, from: BODEGA, to: '', lotId: '' }))}
            options={branches.map((b) => ({ id: b.id, name: b.name }))}
            allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
            aria-label={t('common.branch', 'Sucursal')} />
        </div>
        <div className="field">
          <label>{t('relocation.from', 'Desde')}</label>
          <Autocomplete value={f.from} onChange={(id) => setF((x) => ({ ...x, from: id == null || id === '' ? BODEGA : String(id), lotId: '' }))}
            options={opciones} allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
            aria-label={t('relocation.from', 'Desde')} />
        </div>
        <div className="field">
          <label>{t('relocation.to', 'Hacia')}</label>
          <Autocomplete value={f.to} onChange={(id) => set('to', id == null ? '' : String(id))}
            options={opciones.filter((o) => o.id !== f.from)}
            placeholder={t('relocation.toPlaceholder', 'Consultorio…')}
            emptyText={t('relocation.noLocations', 'Esta sucursal no tiene consultorios: agrégalos en Configuración → Inventario')}
            aria-label={t('relocation.to', 'Hacia')} />
        </div>
        <div className="field">
          <label>{t('inventory.adjustment.quantity', 'Cantidad')}{product?.unit ? ` (${product.unit})` : ''}</label>
          <input type="number" min="0" className="mono" placeholder="0" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} />
        </div>
        {usesLots ? (
          <div className="field">
            <label>{t('lots.lot', 'Lote')}</label>
            <Autocomplete value={f.lotId || 'auto'} onChange={(id) => set('lotId', id == null || id === 'auto' ? '' : id)}
              options={[{ id: 'auto', name: t('lots.adjust.fefo', 'Automático: el que vence primero') },
                ...lots.map((l) => ({ id: l.lotId, name: `${l.code} · ${t('lots.expires', 'Vence')} ${fechaCorta(l.expiry)} · ${Number(l.quantity)}` }))]}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('lots.lot', 'Lote')} />
          </div>
        ) : <div />}
        <div className="field span-2">
          <label>{t('relocation.note', 'Nota')}</label>
          <input maxLength={300} value={f.note} placeholder={t('relocation.notePlaceholder', 'Quién lo llevó, para qué…')}
            onChange={(e) => set('note', e.target.value)} />
        </div>
      </div>
      <div className="row gap-8 lots-form-actions">
        <Button icon="transfer" variant="accent" onClick={submit} disabled={saving}>
          {saving ? t('common.saving', 'Guardando…') : t('relocation.submit', 'Mover existencias')}
        </Button>
        <Button onClick={() => { if (onCancel) onCancel(); else { setF(inicial(f.branchId)); busqueda.remember(null); } }} disabled={saving}>
          {t('common.cancel', 'Cancelar')}
        </Button>
      </div>
    </>
  );

  if (bare) return cuerpo;
  return (
    <div className="card">
      <div className="card-head"><h3>{t('relocation.title', 'Reabastecer consultorio')}</h3></div>
      <div className="card-body">
        <p className="cfg-hint">{t('relocation.hint', 'Mueve existencias de la bodega de la sucursal a un consultorio (o de vuelta). Con lotes, viajan con su vencimiento.')}</p>
        {cuerpo}
      </div>
    </div>
  );
}
