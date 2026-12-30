// Stackline — Unidades de Medida (UOM)
// El catálogo de unidades (/api/uom/units), que se ofrece al crear productos, y
// en qué se compra cada producto (/api/uom/products/{id}).
import React, { useState, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import StatCard from '../components/StatCard.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import { SellStepField } from '../components/ProductSaleFields.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useUomUnits } from '../hooks/useOperations.js';
import { useProductPage, useProductSummary } from '../hooks/useProductPage.js';
import { createUnit, updatePurchaseUnit, updateUnit } from '../api/wave2.js';
import { mostrarCantidad } from '../lib/cantidades.js';
import { leerPaso } from '../lib/fichaVenta.js';
import { nombreDeUnidad, unidadesDeCompra } from '../lib/unidades.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

// Tipos de unidad. El backend guarda `uom_type` como texto libre; estos son los
// valores que ofrece el alta (modal) y con los que se etiqueta/colorea la tabla.
const TYPE_LABEL = {
  get count() { return i18n.t('uom.conteo', 'Conteo'); },
  get weight() { return i18n.t('uom.peso', 'Peso'); },
  get volume() { return i18n.t('uom.volumen', 'Volumen'); },
  get length() { return i18n.t('uom.longitud', 'Longitud'); },
  get area() { return i18n.t('uom.area', 'Área'); },
  get pack() { return i18n.t('uom.empaque', 'Empaque'); },
};
const TYPE_CLASS = {
  count:  'neutral',
  weight: 'info',
  volume: 'accent',
  length: 'warning',
  area:   'success',
  pack:   'accent',
};
// Tipo → variante de .badge-m3 (M3)
const TYPE_BADGE = {
  count:  '',
  weight: 'tertiary',
  volume: 'primary',
  length: 'warning',
  area:   'success',
  pack:   'primary',
};

// ── (catálogo y productos vienen del backend)

// ── Modal: unidad nueva, o de cuánto en cuánto se vende una que ya existe ──

function UomModal({ unit = null, uoms, onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(unit
    ? { code: unit.code, name: unit.name, symbol: unit.symbol ?? '', type: unit.type, sellStep: String(unit.sellStep) }
    : { code: '', name: '', symbol: '', type: 'count', sellStep: '1' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const paso = leerPaso(form.sellStep);
  const valid = paso != null && (unit || (form.code.trim() && form.name.trim() && form.symbol.trim()
    && !uoms.find(u => u.code.toUpperCase() === form.code.toUpperCase().trim())));
  const guardar = () => onSave(unit ? { ...unit, sellStep: paso } : { ...form, code: form.code.trim(), sellStep: paso });

  useTourScreen({ conUnidad: Boolean(valid), llenar: (datos) => setForm((f) => ({ ...f, ...datos })), guardarUnidad: guardar });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 380 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{unit ? nombreDeUnidad(unit.name, t) : t('uom.newUomTitle', 'Nueva unidad de medida')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-tour="uom-form">
          {/* Los productos guardan el nombre de su unidad: por eso, en una que ya existe, no se cambia. */}
          {!unit && (
            <>
              <div className="field-group">
                <label className="field-label">{t('common.code', 'Código')}</label>
                <input className="field-input" placeholder={t('uom.ejTnd', 'ej. TND')} maxLength={6}
                  value={form.code} onChange={e => set('code', e.target.value.toUpperCase())} />
              </div>
              <div className="field-group">
                <label className="field-label">{t('common.name', 'Nombre')}</label>
                <input className="field-input" placeholder={t('uom.ejTonelada', 'ej. Tonelada')} value={form.name} onChange={e => set('name', e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">{t('uom.symbol', 'Símbolo')}</label>
                <input className="field-input" placeholder={t('uom.ejT', 'ej. t')} maxLength={6} value={form.symbol} onChange={e => set('symbol', e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">{t('common.type', 'Tipo')}</label>
                <Autocomplete value={form.type} onChange={(id) => set('type', id == null ? '' : String(id))}
                  options={Object.entries(TYPE_LABEL).map(([k, v]) => ({ id: k, name: v }))}
                  allowClear={false} emptyText={t('uom.sinTipos', 'Sin tipos')} aria-label={t('uom.tipoDeUnidad', 'Tipo de unidad')} />
              </div>
            </>
          )}
          <SellStepField value={form.sellStep} onChange={(v) => set('sellStep', v)}
            hint={t('uom.sellStepHint', 'Lo toman los productos nuevos que se midan así; los que ya tienes se cambian en su ficha.')} />
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid} onClick={guardar} data-tour="uom-save">
            {t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Mapeo backend → shape del componente ───────────────────────────────────

// Unidad de medida. Backend UnitResponse: { id, code, name, symbol, uomType,
// isBase, active } → shape que consume la tabla/modales.
function mapUnit(u) {
  return {
    id: u.id,
    code: u.code,
    name: u.name,
    symbol: u.symbol,
    type: u.uomType,
    base: !!u.isBase,
    sellStep: Number(u.sellStep) || 1,
    active: u.active !== false,
  };
}

// Producto → en qué se guarda y en qué se compra. Es la unidad de compra de su
// ficha: al recibir una compra, el ERP multiplica la cantidad por `factor`.
function mapProdConv(p) {
  const factor = Number(p.purchaseFactor) || 1;
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    unit: p.unit,
    purchaseUnit: p.purchaseUnit || '',
    factor,
    otra: Boolean(p.purchaseUnit) || factor !== 1,
  };
}

const cantidad = (n) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: 6 });

// ── Drawer: en qué se compra un producto ───────────────────────────────────

function PurchaseUnitDrawer({ product, uoms, saving, onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ purchaseUnit: product.purchaseUnit, factor: product.otra ? String(product.factor) : '' });
  const factor = Number(form.factor);
  const completo = !form.purchaseUnit || factor > 0;
  const unit = nombreDeUnidad(product.unit, t);
  const compra = nombreDeUnidad(form.purchaseUnit, t);

  return (
    <>
      <div className="drawer-overlay" onClick={() => !saving && onClose()} />
      <div className="drawer">
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{product.name}</div>
            <div className="mono muted body-small">{product.sku}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>
        <div className="drawer-body uom-purchase">
          <div className="field">
            <label>{t('uom.storedIn', 'Se guarda en')}</label>
            <div><span className="badge-m3 success">{unit}</span></div>
            <span className="cfg-hint">{t('uom.storedHint', 'Así se cuentan sus existencias y así se vende. Se cambia en la ficha del producto.')}</span>
          </div>
          <div className="field">
            <label>{t('uom.boughtIn', 'Se compra por')}</label>
            <Autocomplete value={form.purchaseUnit}
              onChange={(id) => setForm((f) => ({ purchaseUnit: id == null ? '' : String(id), factor: id ? f.factor : '' }))}
              options={unidadesDeCompra(uoms, product, t)}
              placeholder={t('uom.sameUnit', 'Igual que como se guarda')}
              emptyText={t('uom.noUnits', 'Sin unidades')}
              aria-label={t('uom.boughtIn', 'Se compra por')} />
          </div>
          {form.purchaseUnit && (
            <div className="field">
              <label htmlFor="uom-factor">{t('uom.howMany', '¿Cuántas trae? ({{unit}} por {{compra}})', { unit, compra })}</label>
              <input id="uom-factor" className="mono" type="number" min="0" step="any" placeholder="24" value={form.factor}
                onChange={(e) => setForm((f) => ({ ...f, factor: e.target.value }))} />
              {factor > 0 && (
                <span className="cfg-hint">
                  {t('uom.example', 'Si recibes 10 {{compra}}, entran {{total}} {{unit}} a tu inventario.', { compra, total: cantidad(10 * factor), unit })}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="drawer-foot">
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!completo || saving}
            onClick={() => onSave({ purchaseUnit: form.purchaseUnit || null, purchaseFactor: form.purchaseUnit ? factor : 1 })}>
            {saving ? t('common.saving', 'Guardando…') : t('uom.saveChanges', 'Guardar cambios')}
          </Button>
        </div>
      </div>
    </>
  );
}

// ── Componente principal ───────────────────────────────────────────────────

export default function UOM({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab]         = useState('catalog');
  const { items: unitsRaw, reload: reloadUnits } = useUomUnits();
  const uoms = useMemo(() => unitsRaw.map(mapUnit), [unitsRaw]);
  const [search, setSearch]   = useState('');       // filtro tab Conversiones (productos)
  const { items: productsRaw, reload: reloadProducts, remote } = useProductPage({ search });
  const products = useMemo(() => productsRaw.map(mapProdConv), [productsRaw]);
  const resumen = useProductSummary();
  const [unitSearch, setUnitSearch] = useState(''); // filtro tab Catálogo (unidades)
  const [selected, setSelected] = useState(null);
  const [showUomModal, setShowUomModal] = useState(false);
  const [editing, setEditing] = useState(null);   // la unidad a la que se le cambia «Se vende de a»
  const [saving, setSaving] = useState(false);

  const totalUoms   = uoms.filter(u => u.active).length;

  const q = unitSearch.toLowerCase();
  const filteredUoms = uoms.filter(u =>
    !unitSearch
    || u.code.toLowerCase().includes(q)
    || u.name.toLowerCase().includes(q)
    || (u.symbol || '').toLowerCase().includes(q)
  );

  const toggleUomActive = async (u) => {
    try {
      await updateUnit(u.id, { code: u.code, name: u.name, symbol: u.symbol, uomType: u.type, isBase: u.base, active: !u.active, sellStep: u.sellStep });
      await reloadUnits();
    } catch (err) {
      pushToast(t('uom.noSePudoActualizarLaUom', 'No se pudo actualizar la UOM:') + ' ' + err.message, 'danger');
    }
  };

  const addUom = async (uom) => {
    try {
      await createUnit({ code: uom.code, name: uom.name, symbol: uom.symbol, uomType: uom.type, isBase: false, active: true, sellStep: uom.sellStep });
      await reloadUnits();
      setShowUomModal(false);
      pushToast(t('uom.uomCreada', 'UOM "{{name}}" creada', { name: uom.name }), 'success');
    } catch (err) {
      pushToast(t('uom.noSePudoCrearLaUom', 'No se pudo crear la UOM:') + ' ' + err.message, 'danger');
    }
  };

  const saveSellStep = async (u) => {
    try {
      await updateUnit(u.id, { code: u.code, name: u.name, symbol: u.symbol, uomType: u.type, isBase: u.base, active: u.active, sellStep: u.sellStep });
      await reloadUnits();
      setEditing(null);
      pushToast(t('uom.sellStepSaved', '"{{name}}" se vende de a {{n}}', { name: u.name, n: mostrarCantidad(u.sellStep) }), 'success');
    } catch (err) {
      pushToast(t('uom.noSePudoActualizarLaUom', 'No se pudo actualizar la UOM:') + ' ' + err.message, 'danger');
    }
  };

  const savePurchaseUnit = async (datos) => {
    setSaving(true);
    try {
      await updatePurchaseUnit(selected.id, datos);
      await Promise.all([reloadProducts(), resumen.reload()]);
      pushToast(t('uom.purchaseSaved', '"{{name}}": unidad de compra guardada', { name: selected.name }), 'success');
      setSelected(null);
    } catch (err) {
      pushToast(t('uom.purchaseFailed', 'No se pudo guardar la unidad de compra:') + ' ' + err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // Columnas de las tablas CRUD (DataTable)
  const uomColumns = [
    { key: 'code', header: t('common.code', 'Código'), sortable: true, card: 'subtitle', render: (u) => <strong className="num">{u.code}</strong> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, mono: false, card: 'title', render: (u) => <span className="nm">{u.name}</span> },
    { key: 'symbol', hideOnTablet: true, header: t('uom.symbol', 'Símbolo'), render: (u) => <span className="sku">{u.symbol}</span> },
    { key: 'type', header: t('common.type', 'Tipo'), sortable: true, render: (u) => <span className={`badge-m3 ${TYPE_BADGE[u.type] || ''}`}>{TYPE_LABEL[u.type] || u.type || '—'}</span> },
    { key: 'sellStep', header: t('productSale.sellStep', 'Se vende de a'), align: 'right', sortable: true, render: (u) => <span className="num">{mostrarCantidad(u.sellStep)}</span> },
    { key: 'base', hideOnTablet: true, header: t('uom.base', 'Base'), align: 'center', render: (u) => u.base ? <span className="badge-m3 success">{t('uom.baseLabel', 'Base')}</span> : <span className="sku">—</span> },
    { key: 'active', header: t('common.status', 'Estado'), align: 'center', sortable: true, card: 'badge', render: (u) => <StatusBadge tone={u.active ? 'success' : undefined}>{u.active ? t('uom.active', 'Activa') : t('uom.inactive', 'Inactiva')}</StatusBadge> },
  ];
  const prodColumns = [
    { key: 'sku', header: 'SKU', mono: true, sortable: true, card: 'subtitle', render: (p) => <span className="sku">{p.sku}</span> },
    { key: 'name', header: t('common.product', 'Producto'), sortable: true, card: 'title', render: (p) => <span className="nm">{p.name}</span> },
    { key: 'unit', header: t('uom.storedIn', 'Se guarda en'), sortable: true, render: (p) => <strong>{nombreDeUnidad(p.unit, t)}</strong> },
    { key: 'purchaseUnit', header: t('uom.boughtIn', 'Se compra por'), sortable: true, card: 'badge',
      render: (p) => (p.otra
        ? <span className="badge-m3 primary">{t('uom.perPurchase', '{{compra}} de {{n}}', { compra: nombreDeUnidad(p.purchaseUnit, t) || t('uom.presentation', 'Presentación'), n: cantidad(p.factor) })}</span>
        : <span className="muted">{t('uom.sameUnit', 'Igual que como se guarda')}</span>) },
  ];

  // Para el recorrido guiado (tours/uom.js); la unidad nueva publica lo suyo desde su diálogo.
  useTourScreen({
    busy: showUomModal || Boolean(selected) || Boolean(editing),
    creando: showUomModal,
    verCatalogo: () => { setUnitSearch(''); setTab('catalog'); },
    verProductos: () => { setSearch(''); setTab('products'); },
    nuevaUnidad: () => setShowUomModal(true),
    cancelarUnidad: () => setShowUomModal(false),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('uom.title', 'Unidades de Medida')}</div>
          <div className="page-sub">{t('uom.subtitle', 'El catálogo de unidades y en qué se compra cada producto')}</div>
        </div>
        <div className="page-head-actions">
          {tab === 'catalog' && (
            <Button icon="plus" variant="accent" onClick={() => setShowUomModal(true)} data-tour="uom-new">{t('uom.newUnit', 'Nueva UOM')}
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" style={{ marginBottom: 20 }}>
        <StatCard icon="check"
          label={t('uom.activeUoms', 'UOM activas')}
          value={totalUoms}
          foot={<>{uoms.length} {t('uom.inCatalog', 'en catálogo')}</>}
        />
        <StatCard icon="transfer"
          label={t('uom.otherUnit', 'Se compran en otra unidad')}
          value={resumen.ver(resumen.otherPurchaseUnit.toLocaleString('es-GT'))}
          foot={t('uom.otherUnitFoot', 'Por caja, paquete u otra')}
        />
        <StatCard icon="box"
          label={t('uom.sameUnitCount', 'Se compran como se guardan')}
          value={resumen.ver((resumen.products - resumen.otherPurchaseUnit).toLocaleString('es-GT'))}
          foot={t('uom.sameUnitFoot', 'Sin conversión')}
        />
        <StatCard icon="box"
          label={t('uom.totalProducts', 'Total productos')}
          value={resumen.ver(resumen.products.toLocaleString('es-GT'))}
          foot={t('uom.totalFoot', 'En tu catálogo')}
        />
      </div>

      {/* Tabs */}
      <div className="tabs" style={{ marginBottom: 0 }}>
        <button className={`tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
          {t('uom.tabCatalog', 'Catálogo de UOM')}
        </button>
        <button className={`tab ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>
          {t('uom.tabConversions', 'Unidad de compra por producto')}
        </button>
        <SlideIndicator />
      </div>

      {/* ── Tab: Catálogo ─────────────────────────────────────────────── */}
      {tab === 'catalog' && (
        <>
          <div className="filterbar" style={{ marginTop: 16 }}>
            <div className="filterbar-search">
              <Icon name="search" size={12} />
              <input className="input"
                placeholder={t('uom.searchUnitPlaceholder', 'Buscar unidad, código o símbolo…')}
                value={unitSearch} onChange={e => setUnitSearch(e.target.value)} />
            </div>
          </div>
          <DataTable
            data-tour="uom-list"
            rowKey={(u) => u.code}
            columns={uomColumns}
            rows={filteredUoms}
            density="compact"
            pageSize={12}
            empty={t('uom.noUnits', 'Sin unidades')}
            onRowClick={setEditing}
            actions={(u) => (
              <>
                {!u.base && (
                  <Button variant="ghost" size="sm" onClick={() => toggleUomActive(u)}>
                    {u.active ? t('uom.deactivate', 'Desactivar') : t('uom.activate', 'Activar')}
                  </Button>
                )}
                <button className="icon-btn" title={t('common.edit', 'Editar')} aria-label={t('common.edit', 'Editar')}
                  onClick={() => setEditing(u)}><Icon name="edit" size={18} /></button>
              </>
            )}
          />
        </>
      )}

      {/* ── Tab: Conversiones ─────────────────────────────────────────── */}
      {tab === 'products' && (
        <>
          <div className="filterbar" style={{ marginTop: 16 }}>
            <div className="filterbar-search">
              <Icon name="search" size={12} />
              <input className="input"
                placeholder={t('uom.searchPlaceholder', 'Buscar por nombre, código, marca…')}
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>
          <DataTable
            data-tour="uom-products"
            rowKey={(p) => p.sku}
            columns={prodColumns}
            rows={products}
            remote={remote}
            density="compact"
            onRowClick={setSelected}
            onEdit={setSelected}
            empty={t('uom.noProducts', 'Sin productos')}
          />
        </>
      )}

      {selected && (
        <PurchaseUnitDrawer key={selected.id} product={selected} uoms={uoms} saving={saving}
          onSave={savePurchaseUnit} onClose={() => setSelected(null)} />
      )}

      {/* Modales */}
      {showUomModal && <UomModal uoms={uoms} onSave={addUom} onClose={() => setShowUomModal(false)} />}
      {editing && <UomModal unit={editing} uoms={uoms} onSave={saveSellStep} onClose={() => setEditing(null)} />}
    </div>
  );
}
