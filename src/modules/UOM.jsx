// Stackline — Unidades de Medida múltiples (UOM)
// Data-driven: catálogo de unidades → /api/uom/units (CRUD real). Las conversiones
// por producto se editan localmente (el backend solo modela conversiones genéricas).
import React, { useState, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Switch from '../components/Switch.jsx';
import StatCard from '../components/StatCard.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useUomUnits } from '../hooks/useOperations.js';
import { useProducts } from '../hooks/useCatalog.js';
import { createUnit, updateUnit } from '../api/wave2.js';
import i18n from 'i18next';

const Q = v => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

// ── Modal: nueva UOM ──────────────────────────────────────────────────────

function NewUomModal({ uoms, onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ code: '', name: '', symbol: '', type: 'count' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const valid = form.code.trim() && form.name.trim() && form.symbol.trim()
    && !uoms.find(u => u.code.toUpperCase() === form.code.toUpperCase().trim());

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 380 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('uom.newUomTitle', 'Nueva unidad de medida')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid} onClick={() => onSave({ ...form, code: form.code.trim(), base: false, active: true })}>
            {t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: agregar conversión ─────────────────────────────────────────────

function AddConvModal({ product, uoms, onSave, onClose }) {
  const { t } = useTranslation();
  const usedCodes = new Set(product.convs.map(c => c.uom));
  const available = uoms.filter(u => u.active && !usedCodes.has(u.code));
  const [form, setForm] = useState({
    uom: available[0]?.code ?? '',
    factor: '',
    price: '',
    isPurchase: false,
    isSale: false,
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const valid = form.uom && Number(form.factor) > 0 && Number(form.price) >= 0;

  if (!available.length) return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 340 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('uom.noUomAvailable', 'Sin UOM disponibles')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body"><p style={{ color: 'var(--muted)', fontSize: 14 }}>{t('uom.allUomsConfigured', 'Todas las UOM activas ya están configuradas para este producto.')}</p></div>
        <div className="modal-foot"><Button onClick={onClose}>{t('common.close', 'Cerrar')}</Button></div>
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: 380 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('uom.addConversion', 'Agregar conversión')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field-group">
            <label className="field-label">{t('uom.unitOfMeasure', 'Unidad de medida')}</label>
            <Autocomplete value={form.uom} onChange={(id) => set('uom', id == null ? '' : String(id))}
              options={available.map((u) => ({ id: u.code, name: `${u.name} (${u.symbol})` }))}
              allowClear={false} emptyText={t('uom.noUnits', 'Sin unidades')}
              aria-label={t('uom.unit', 'Unidad')} />
          </div>
          <div className="field-group">
            <label className="field-label">{t('uom.conversionFactor', 'Factor de conversión')}</label>
            <input className="field-input" type="number" min="0.001" step="1" placeholder={`1 ${form.uom} = ? ${product.baseUom}`}
              value={form.factor} onChange={e => set('factor', e.target.value)} />
            {form.factor && Number(form.factor) > 0 && (
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                1 {form.uom} = {form.factor} {product.baseUom}
              </div>
            )}
          </div>
          <div className="field-group">
            <label className="field-label">{t('uom.salePrice', 'Precio de venta')}</label>
            <input className="field-input" type="number" min="0" step="0.01" placeholder="Q 0.00"
              value={form.price} onChange={e => set('price', e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: 20 }}>
            <Switch checked={form.isPurchase} onChange={(v) => set('isPurchase', v)}>
              {t('uom.purchaseUom', 'UOM de compra')}
            </Switch>
            <Switch checked={form.isSale} onChange={(v) => set('isSale', v)}>
              {t('uom.saleUom', 'UOM de venta')}
            </Switch>
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid} onClick={() => onSave({ uom: form.uom, factor: Number(form.factor), price: Number(form.price), isPurchase: form.isPurchase, isSale: form.isSale })}>
            {t('uom.add', 'Agregar')}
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
    active: u.active !== false,
  };
}

// Producto → conversiones de unidad. El backend (ProductResponse) no expone
// conversiones por producto: solo la unidad base (`unit`) y el precio. Por eso
// cada producto queda con una sola conversión: su unidad base (de venta).
function mapProdConv(p) {
  return {
    sku: p.sku,
    name: p.name,
    baseUom: p.unit,
    convs: [{ uom: p.unit, factor: 1, price: Number(p.price || 0), isPurchase: false, isSale: true }],
  };
}

// ── Componente principal ───────────────────────────────────────────────────

export default function UOM({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab]         = useState('catalog');
  const { items: unitsRaw, reload: reloadUnits } = useUomUnits();
  const { items: productsRaw } = useProducts();
  const uoms = useMemo(() => unitsRaw.map(mapUnit), [unitsRaw]);
  const products = useMemo(() => productsRaw.map(mapProdConv), [productsRaw]);
  const [search, setSearch]   = useState('');       // filtro tab Conversiones (productos)
  const [unitSearch, setUnitSearch] = useState(''); // filtro tab Catálogo (unidades)
  const [selected, setSelected] = useState(null);
  const [showUomModal, setShowUomModal] = useState(false);
  const [showConvModal, setShowConvModal] = useState(false);

  const uomByCode = Object.fromEntries(uoms.map(u => [u.code, u]));

  const multiCount  = products.filter(p => p.convs.length > 1).length;
  const singleCount = products.filter(p => p.convs.length === 1).length;
  const totalUoms   = uoms.filter(u => u.active).length;

  const filtered = products.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.includes(search)
  );

  const q = unitSearch.toLowerCase();
  const filteredUoms = uoms.filter(u =>
    !unitSearch
    || u.code.toLowerCase().includes(q)
    || u.name.toLowerCase().includes(q)
    || (u.symbol || '').toLowerCase().includes(q)
  );

  const toggleUomActive = async (u) => {
    try {
      await updateUnit(u.id, { code: u.code, name: u.name, symbol: u.symbol, uomType: u.type, isBase: u.base, active: !u.active });
      await reloadUnits();
    } catch (err) {
      pushToast(t('uom.noSePudoActualizarLaUom', 'No se pudo actualizar la UOM:') + ' ' + err.message, 'danger');
    }
  };

  const addUom = async (uom) => {
    try {
      await createUnit({ code: uom.code, name: uom.name, symbol: uom.symbol, uomType: uom.type, isBase: false, active: true });
      await reloadUnits();
      setShowUomModal(false);
      pushToast(t('uom.uomCreada', 'UOM "{{name}}" creada', { name: uom.name }), 'success');
    } catch (err) {
      pushToast(t('uom.noSePudoCrearLaUom', 'No se pudo crear la UOM:') + ' ' + err.message, 'danger');
    }
  };

  const openProduct = p => setSelected(JSON.parse(JSON.stringify(p)));

  const removeConv = uomCode => {
    if (uomCode === selected.baseUom) return;
    setSelected(prev => ({ ...prev, convs: prev.convs.filter(c => c.uom !== uomCode) }));
  };

  const updateConvField = (uomCode, field, value) => {
    setSelected(prev => ({
      ...prev,
      convs: prev.convs.map(c => c.uom === uomCode ? { ...c, [field]: value } : c),
    }));
  };

  const addConv = conv => {
    setSelected(prev => ({ ...prev, convs: [...prev.convs, conv] }));
    setShowConvModal(false);
  };

  const saveProduct = () => {
    // El backend aún no persiste conversiones por producto (solo conversiones genéricas UOM→UOM).
    pushToast(t('uom.edicionLocalElBackendAunNo', 'Edición local — el backend aún no persiste conversiones por producto'), 'info');
    setSelected(null);
  };

  // Columnas de las tablas CRUD (DataTable)
  const uomColumns = [
    { key: 'code', header: t('common.code', 'Código'), sortable: true, card: 'subtitle', render: (u) => <strong className="num">{u.code}</strong> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, mono: false, card: 'title', render: (u) => <span className="nm">{u.name}</span> },
    { key: 'symbol', header: t('uom.symbol', 'Símbolo'), render: (u) => <span className="sku">{u.symbol}</span> },
    { key: 'type', header: t('common.type', 'Tipo'), sortable: true, render: (u) => <span className={`badge-m3 ${TYPE_BADGE[u.type] || ''}`}>{TYPE_LABEL[u.type] || u.type || '—'}</span> },
    { key: 'base', header: t('uom.base', 'Base'), align: 'center', render: (u) => u.base ? <span className="badge-m3 success">{t('uom.baseLabel', 'Base')}</span> : <span className="sku">—</span> },
    { key: 'active', header: t('common.status', 'Estado'), align: 'center', sortable: true, card: 'badge', render: (u) => <StatusBadge tone={u.active ? 'success' : undefined}>{u.active ? t('uom.active', 'Activa') : t('uom.inactive', 'Inactiva')}</StatusBadge> },
  ];
  const prodColumns = [
    { key: 'sku', header: 'SKU', mono: true, card: 'subtitle', render: (p) => <span className="sku">{p.sku.slice(-6)}</span> },
    { key: 'name', header: t('common.product', 'Producto'), sortable: true, card: 'title', render: (p) => <span className="nm">{p.name}</span> },
    { key: 'baseUom', header: t('uom.baseUom', 'UOM Base'), render: (p) => <strong>{p.baseUom}</strong> },
    { key: 'purchase', header: t('uom.purchaseUomShort', 'UOM Compra'), render: (p) => { const c = p.convs.find(x => x.isPurchase); return c ? <span className="badge-m3">{c.uom} ×{c.factor}</span> : <span className="sku">—</span>; } },
    { key: 'sale', header: t('uom.saleUomShort', 'UOM Venta'), render: (p) => p.convs.filter(c => c.isSale).map(c => <span key={c.uom} className="badge-m3" style={{ marginRight: 4 }}>{c.uom}</span>) },
    { key: 'convs', header: t('uom.conversions', 'Conversiones'), align: 'center', sortable: true, sortValue: (p) => p.convs.length, render: (p) => <span className={`badge-m3 ${p.convs.length > 1 ? 'success' : ''}`}>{p.convs.length} UOM</span> },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('uom.title', 'Unidades de Medida')}</div>
          <div className="page-sub">{t('uom.subtitle', 'Configuración de UOM múltiples por producto')}</div>
        </div>
        <div className="page-head-actions">
          {tab === 'catalog' && (
            <Button icon="plus" variant="accent" onClick={() => setShowUomModal(true)}>{t('uom.newUnit', 'Nueva UOM')}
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
          label={t('uom.multiUomProducts', 'Productos multi-UOM')}
          value={multiCount}
          foot={t('uom.withConversions', 'Con conversiones')}
        />
        <StatCard icon="box"
          label={t('uom.baseUomOnly', 'Solo UOM base')}
          value={singleCount}
          foot={t('uom.noExtraConversion', 'Sin conversión extra')}
        />
        <StatCard icon="box"
          label={t('uom.totalProducts', 'Total productos')}
          value={products.length}
          foot={t('uom.withUomConfigured', 'Con UOM configurada')}
        />
      </div>

      {/* Tabs */}
      <div className="tabs" style={{ marginBottom: 0 }}>
        <button className={`tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
          {t('uom.tabCatalog', 'Catálogo de UOM')}
        </button>
        <button className={`tab ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>
          {t('uom.tabConversions', 'Conversiones por Producto')}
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
            rowKey={(u) => u.code}
            columns={uomColumns}
            rows={filteredUoms}
            density="compact"
            pageSize={12}
            empty={t('uom.noUnits', 'Sin unidades')}
            actions={(u) => !u.base ? (
              <Button variant="ghost" size="sm" onClick={() => toggleUomActive(u)}>
                {u.active ? t('uom.deactivate', 'Desactivar') : t('uom.activate', 'Activar')}
              </Button>
            ) : null}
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
                placeholder={t('uom.searchPlaceholder', 'Buscar producto o SKU…')}
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>
          <DataTable
            rowKey={(p) => p.sku}
            columns={prodColumns}
            rows={filtered}
            density="compact"
            pageSize={12}
            onRowClick={openProduct}
            onEdit={openProduct}
            empty={t('uom.noProducts', 'Sin productos')}
          />
        </>
      )}

      {/* ── Drawer: conversiones del producto ─────────────────────────── */}
      {selected && (
        <>
          <div className="drawer-overlay" onClick={() => setSelected(null)} />
          <div className="drawer" style={{ width: 540 }}>
            <div className="drawer-head">
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{selected.name}</div>
                <div className="mono muted" style={{ fontSize: 11, marginTop: 2 }}>{selected.sku}</div>
              </div>
              <button className="icon-btn" onClick={() => setSelected(null)}><Icon name="close" /></button>
            </div>

            <div className="drawer-body">
              <div style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  {t('uom.baseUnit', 'Unidad base:')}
                </span>
                <span className="badge-m3 success">{selected.baseUom} — {uomByCode[selected.baseUom]?.name}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 'auto' }}>
                  {t('uom.stockInBase', 'El stock siempre se registra en la unidad base')}
                </span>
              </div>

              <table className="mtable tbl-stack" style={{ marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th>UOM</th>
                    <th style={{ textAlign: 'center' }}>{t('uom.factor', 'Factor')}</th>
                    <th style={{ textAlign: 'right' }}>{t('uom.salePriceShort', 'Precio venta')}</th>
                    <th style={{ textAlign: 'center' }}>{t('uom.purchaseShort', 'Compra')}</th>
                    <th style={{ textAlign: 'center' }}>{t('uom.saleShort', 'Venta')}</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {selected.convs.map(c => {
                    const isBase = c.uom === selected.baseUom;
                    return (
                      <tr key={c.uom}>
                        <td>
                          <strong>{c.uom}</strong>
                          <span className="muted" style={{ fontSize: 11, marginLeft: 6 }}>{uomByCode[c.uom]?.name}</span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="number" min="0.001" step="1"
                            className="field-input"
                            style={{ width: 80, textAlign: 'center', padding: '3px 6px', fontSize: 12 }}
                            value={c.factor}
                            disabled={isBase}
                            onChange={e => updateConvField(c.uom, 'factor', Number(e.target.value))}
                          />
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <input
                            type="number" min="0" step="0.01"
                            className="field-input"
                            style={{ width: 90, textAlign: 'right', padding: '3px 6px', fontSize: 12 }}
                            value={c.price}
                            onChange={e => updateConvField(c.uom, 'price', Number(e.target.value))}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <Switch className="sm" checked={c.isPurchase} aria-label={`${t('uom.purchaseUom', 'UOM de compra')} · ${c.uom}`}
                            onChange={(v) => updateConvField(c.uom, 'isPurchase', v)} />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <Switch className="sm" checked={c.isSale} aria-label={`${t('uom.saleUom', 'UOM de venta')} · ${c.uom}`}
                            onChange={(v) => updateConvField(c.uom, 'isSale', v)} />
                        </td>
                        <td>
                          {!isBase && (
                            <button className="icon-btn" title={t('common.delete', 'Eliminar')} onClick={() => removeConv(c.uom)}>
                              <Icon name="close" size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Equivalencias informativas */}
              <div className="card" style={{ padding: '10px 14px', marginBottom: 12, background: 'var(--surface-2)' }}>
                <div style={{ fontSize: 11, fontWeight: 500, letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: 8 }}>
                  {t('uom.equivalences', 'EQUIVALENCIAS')}
                </div>
                {selected.convs.filter(c => c.uom !== selected.baseUom).map(c => (
                  <div key={c.uom} style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 4 }}>
                    1 <strong>{c.uom}</strong> = {c.factor} <strong>{selected.baseUom}</strong>
                    <span className="muted" style={{ marginLeft: 12 }}>
                      {t('uom.pricePerBase', 'Precio/unidad base:')} {Q(c.price / (c.factor || 1))}
                    </span>
                  </div>
                ))}
                {selected.convs.length === 1 && (
                  <div className="muted" style={{ fontSize: 12 }}>{t('uom.noAdditionalConversions', 'Sin conversiones adicionales')}</div>
                )}
              </div>

              <Button icon="plus" full onClick={() => setShowConvModal(true)}>{t('uom.addConversion', 'Agregar conversión')}
              </Button>
            </div>

            <div className="drawer-foot">
              <Button variant="ghost" onClick={() => setSelected(null)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" onClick={saveProduct}>{t('uom.saveChanges', 'Guardar cambios')}</Button>
            </div>
          </div>
        </>
      )}

      {/* Modales */}
      {showUomModal  && <NewUomModal  uoms={uoms}     onSave={addUom}  onClose={() => setShowUomModal(false)} />}
      {showConvModal && selected && (
        <AddConvModal product={selected} uoms={uoms} onSave={addConv} onClose={() => setShowConvModal(false)} />
      )}
    </div>
  );
}
