// Formulario de orden de compra. Lo usan Compras («Nueva OC») y Cotizaciones,
// al convertir una solicitud aprobada (ver RfqToOrderModal.jsx).
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { useProjects } from '../hooks/useOperations.js';
import { listProducts } from '../api/catalog.js';
import { comoSeCompra } from '../lib/ordenCompra.js';
import { nombreDeUnidad } from '../lib/unidades.js';
import { useTourScreen } from '../tours/TourContext.js';

function fmt(n) { return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

/** Elige un producto buscando en todo el catálogo, no solo en los ya cargados. */
function ProductPicker({ inicial, label, onPick }) {
  const { t } = useTranslation();
  const [lista, setLista] = useState(inicial);
  const espera = useRef(null);
  useEffect(() => () => clearTimeout(espera.current), []);
  const buscar = (texto) => {
    clearTimeout(espera.current);
    if (!texto.trim()) { setLista(inicial); return; }
    espera.current = setTimeout(() => {
      listProducts({ search: texto.trim() })
        .then((r) => setLista(Array.isArray(r) ? r : (r?.content ?? [])))
        .catch(() => setLista([]));
    }, 250);
  };
  return (
    <Autocomplete value="" options={lista.map((p) => ({ id: p.id, name: `${p.sku} · ${p.name}` }))}
      onQueryChange={buscar}
      onChange={(id) => { const p = lista.find((x) => String(x.id) === String(id)); if (p) onPick(p); }}
      placeholder={t('purchases.pickProduct', 'Elegir producto…')}
      emptyText={t('common.noMatches', 'Sin coincidencias')}
      aria-label={label} />
  );
}

/**
 * `inicial` la trae ya llena (ver lib/ordenCompra.js). Sus líneas llevan
 * `pedido`, lo que se le pidió al proveedor: si ese texto no coincidió con un
 * producto hay que elegirlo, porque la orden no puede perder líneas en silencio.
 */
export default function PurchaseOrderModal({ suppliers, branches, products, inicial = null, busy = false, onSave, onClose }) {
  const { t } = useTranslation();
  const [supplierId, setSupplierId] = useState(inicial?.supplierId ?? '');
  // Imputar la OC a un proyecto la cuenta como COMPROMETIDO; pasa a ejecutado
  // cuando llegue la factura del proveedor.
  const [projectId, setProjectId] = useState(inicial?.projectId ?? '');
  const { items: projects } = useProjects();
  const [branchId, setBranchId]     = useState(() => {
    const activas = branches.filter((b) => b.status === 'active');
    return inicial && activas.length === 1 ? String(activas[0].id) : '';
  });
  const [notes, setNotes]           = useState(inicial?.notes ?? '');
  const [items, setItems]           = useState(inicial?.items?.length ? inicial.items : [{ sku: '', name: '', qtyOrdered: 1, unitCost: '' }]);
  const [search, setSearch]         = useState('');

  const addItem = () => setItems(prev => [...prev, { sku: '', name: '', qtyOrdered: 1, unitCost: '' }]);
  const removeItem = (idx) => setItems(prev => prev.filter((_, i) => i !== idx));
  const setItem = (idx, key, val) => setItems(prev => prev.map((it, i) => i === idx ? { ...it, [key]: val } : it));

  const selectProduct = (idx, p) => {
    const { costo, presentacion } = comoSeCompra(p);
    setItems(prev => prev.map((it, i) => i === idx
      // En una línea que viene de una solicitud manda el precio cotizado.
      ? { ...it, productId: p.id, sku: p.sku, name: p.name, presentacion, unitCost: it.pedido && it.unitCost ? it.unitCost : String(costo) }
      : it));
    setSearch('');
  };

  const matchedProducts = search.length > 1
    ? products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.includes(search)).slice(0, 8)
    : [];

  const total = items.reduce((s, i) => s + (parseFloat(i.unitCost) || 0) * (parseFloat(i.qtyOrdered) || 0), 0);
  const usable = items.filter(i => i.productId && parseFloat(i.unitCost) > 0 && parseFloat(i.qtyOrdered) > 0);
  const incompletas = items.filter(i => i.pedido && !usable.includes(i)).length;
  const valid = branchId && usable.length > 0 && incompletas === 0 && !busy;

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!valid) return;
    onSave({ supplierId, branchId, projectId, notes, items: usable, total });
  };

  useTourScreen({
    conSucursal: Boolean(branchId),
    conProductos: usable.length > 0,
    ponerDestino: () => {
      const activa = branches.find((b) => b.status === 'active');
      if (activa) setBranchId(String(activa.id));
      if (suppliers[0]) setSupplierId((s) => s || String(suppliers[0].id));
    },
    ponerProducto: () => {
      if (!products[0]) return;
      selectProduct(items.length - 1, products[0]);
      setItem(items.length - 1, 'qtyOrdered', 12);
    },
    crearOrden: handleSubmit,
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 680 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('purchases.newPOTitle', 'Nueva orden de compra')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid" style={{ marginBottom: 16 }} data-tour="pur-where">
              <div className="field">
                <label className="field-label">{t('common.supplier', 'Proveedor')}</label>
                <Autocomplete value={supplierId} onChange={(id) => setSupplierId(id == null ? '' : String(id))}
                  options={suppliers.map((s2) => ({ id: s2.id, name: s2.name }))}
                  placeholder={t('purchases.noSupplier', '— Sin asignar —')}
                  emptyText={t('purchases.noSuppliers', 'Sin proveedores')}
                  aria-label={t('common.supplier', 'Proveedor')} />
                {inicial?.proveedorSinRegistrar && !supplierId && (
                  <span className="cfg-hint">
                    {t('purchases.supplierNotRegistered', '«{{name}}» no está entre tus proveedores. Elige uno o deja la orden sin asignar.', { name: inicial.proveedorSinRegistrar })}
                  </span>
                )}
              </div>
              <div className="field">
                <label className="field-label">{t('purchases.project', 'Proyecto')}</label>
                <Autocomplete value={projectId} onChange={(id) => setProjectId(id == null ? '' : String(id))}
                  options={projects.filter((p2) => p2.status === 'open').map((p2) => ({ id: p2.id, name: `${p2.code} · ${p2.name}` }))}
                  placeholder={t('purchases.noProject', '— Ninguno —')}
                  emptyText={t('purchases.noProjects', 'Sin proyectos abiertos')}
                  aria-label={t('common.project', 'Proyecto')} />
                <span className="cfg-hint">
                  {t('purchases.projectHint', 'Se contabiliza como comprometido hasta que llegue la factura.')}
                </span>
              </div>
              <div className="field">
                <label className="field-label">{t('purchases.destBranch', 'Sucursal destino *')}</label>
                <Autocomplete value={branchId} onChange={(id) => setBranchId(id == null ? '' : String(id))}
                  options={branches.filter((b) => b.status === 'active').map((b) => ({ id: b.id, name: b.name }))}
                  placeholder={t('purchases.selectBranch', 'Seleccionar...')}
                  emptyText={t('common.noBranches', 'Sin sucursales')}
                  aria-label={t('common.branch', 'Sucursal')} />
              </div>
              <div className="field span-2">
                <label className="field-label">{t('common.notes', 'Notas')}</label>
                <input className="field-input" value={notes} onChange={e => setNotes(e.target.value)} placeholder={t('purchases.notesPlaceholder', 'Instrucciones especiales de entrega...')} />
              </div>
            </div>

            <div style={{ marginBottom: 8, fontWeight: 500, fontSize: 12 }}>{t('purchases.products', 'Productos')}</div>

            {/* Buscador de productos */}
            <div style={{ position: 'relative', marginBottom: 12 }} data-tour="pur-search">
              <div className="search-wrap">
                <Icon name="search" className="icon" size={13} />
                <input className="search-input" placeholder={t('purchases.searchProductPlaceholder', 'Buscar producto para agregar…')} value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              {matchedProducts.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--shape-sm)', boxShadow: 'var(--shadow-md)', zIndex: 50, maxHeight: 200, overflowY: 'auto' }}>
                  {matchedProducts.map(p => (
                    <div key={p.sku} style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: 14 }}
                      onClick={() => { selectProduct(items.length - 1, p); }}>
                      <span style={{ fontWeight: 500 }}>{p.name}</span>
                      <span className="mono muted" style={{ fontSize: 11, marginLeft: 8 }}>{p.sku}</span>
                      <span className="mono" style={{ float: 'right', color: 'var(--accent)' }}>{t('common.cost', 'costo')} {fmt(p.cost)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <table className="data-table tbl-stack" style={{ marginBottom: 8 }} data-tour="pur-items">
              <thead>
                <tr>
                  <th>{t('purchases.productSku', 'Producto (SKU)')}</th>
                  <th className="right" style={{ width: 90 }}>{t('common.quantity', 'Cantidad')}</th>
                  <th className="right" style={{ width: 120 }}>{t('purchases.unitCost', 'Costo unit.')}</th>
                  <th className="right" style={{ width: 110 }}>{t('common.subtotal', 'Subtotal')}</th>
                  <th style={{ width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      {item.name ? (
                        <div className="po-item">
                          <div style={{ fontWeight: 500, fontSize: 14 }}>{item.name}</div>
                          <div className="mono muted" style={{ fontSize: 11 }}>{item.sku}</div>
                          {item.presentacion && (
                            <div className="cfg-hint">
                              {t('purchases.byPresentation', 'Cantidad y costo por {{compra}}: cada una trae {{n}} {{unit}}.', {
                                compra: nombreDeUnidad(item.presentacion.compra, t) || t('purchases.presentation', 'presentación'), n: item.presentacion.factor, unit: nombreDeUnidad(item.presentacion.unit, t) })}
                            </div>
                          )}
                        </div>
                      ) : item.pedido ? (
                        <div className="field">
                          <span className="body-small muted">{t('purchases.requested', 'Pedido: {{name}}', { name: item.pedido })}</span>
                          <ProductPicker inicial={products} onPick={(p) => selectProduct(idx, p)}
                            label={t('purchases.requested', 'Pedido: {{name}}', { name: item.pedido })} />
                        </div>
                      ) : (
                        <input className="field-input" style={{ fontSize: 12 }} placeholder={t('purchases.skuPlaceholder', 'SKU o seleccionar arriba…')}
                          value={item.sku} onChange={e => setItem(idx, 'sku', e.target.value)} />
                      )}
                    </td>
                    <td className="right">
                      <input type="number" min="0" step="any" className="field-input mono" style={{ width: 80, textAlign: 'right', padding: '4px 8px' }}
                        value={item.qtyOrdered} onChange={e => setItem(idx, 'qtyOrdered', e.target.value)} />
                    </td>
                    <td className="right">
                      <input type="number" min="0" step="0.01" className="field-input mono" style={{ width: 110, textAlign: 'right', padding: '4px 8px' }}
                        placeholder="0.00" value={item.unitCost} onChange={e => setItem(idx, 'unitCost', e.target.value)} />
                    </td>
                    <td className="right mono">
                      {fmt((parseFloat(item.unitCost) || 0) * (parseFloat(item.qtyOrdered) || 0))}
                    </td>
                    <td>
                      {items.length > 1 && (
                        <button type="button" className="icon-btn" onClick={() => removeItem(idx)}>
                          <Icon name="x" size={12} style={{ color: 'var(--danger)' }} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} style={{ textAlign: 'right', fontWeight: 500, padding: '10px 12px', color: 'var(--muted)' }}>{t('purchases.totalPO', 'Total OC')}</td>
                  <td className="right mono" style={{ fontWeight: 500, padding: '10px 12px' }}>{fmt(total)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
            <Button size="sm" icon="plus" type="button" onClick={addItem}>{t('purchases.addLine', 'Agregar línea')}
            </Button>
            <div className="cfg-hint">
              {t('purchases.costWithoutTax', 'Escribe el costo sin el IVA que recuperas: así entra al inventario y a contabilidad. El IVA se anota al registrar la factura.')}
            </div>
            {incompletas > 0 && (
              <div className="cfg-hint" role="status">
                {t('purchases.incompleteLines', 'Faltan datos en {{n}} línea(s): elige el producto y su costo, o quítalas.', { n: incompletas })}
              </div>
            )}
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={!valid} data-tour="pur-create">{t('purchases.createPO', 'Crear OC')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
