// Stackline — Módulo de Compras / Órdenes de Compra
import React, { useState, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import { usePurchaseOrders } from '../hooks/useOperations.js';
import { createPurchaseOrder, receivePurchaseOrder, cancelPurchaseOrder } from '../api/purchasing.js';
import { useSuppliers } from '../hooks/useMasters.js';
import { useBranches } from '../hooks/useMasters.js';
import { useProducts } from '../hooks/useCatalog.js';
import { hoyISO } from '../lib/fechas.js';
import DatePicker from '../components/DatePicker.jsx';
import PurchaseOrderModal from '../components/PurchaseOrderModal.jsx';
import SupplierInvoiceDialog from '../components/SupplierInvoiceDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { payloadOrden } from '../lib/ordenCompra.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';
import { estadoDe } from '../lib/estados.js';

function fmt(n) { return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

// PurchaseOrderDtos.Response → forma que usa la vista.
function mapOrder(o) {
  return {
    id: o.docNumber || `OC-${o.id}`,
    poId: o.id,                       // id real para las llamadas al backend
    date: o.orderDate || '',
    supplier: o.supplierName || i18n.t('purchases.sinProveedor', 'Sin proveedor'),
    supplierId: o.supplierId,
    branch: o.branchName || '',
    branchId: o.branchId,
    total: Number(o.total || 0),
    status: o.status || 'pending',
    notes: o.notes || '',
    items: (o.items || []).map((i) => ({
      id: i.id,
      sku: i.sku || '',
      name: i.productName || '',
      qtyOrdered: Number(i.qtyOrdered || 0),
      qtyReceived: Number(i.qtyReceived || 0),
      unitCost: Number(i.unitCost || 0),
      // none · lot · lot_expiry: con lote, la recepción pide de qué lote es lo que entra.
      lotControl: i.lotControl || 'none',
    })),
  };
}

const usaLotes = (item) => item.lotControl && item.lotControl !== 'none';
const nuevoLote = (cantidad = '') => ({ code: '', expiry: '', qty: cantidad });

/** ¿Los lotes de un renglón están completos y suman lo que se recibe? → mensaje o null. */
export function lotesInvalidos(item, cantidad, lotes = [], t = (k, d) => d) {
  if (!usaLotes(item) || !(Number(cantidad) > 0)) return null;
  if (!lotes.length) return t('purchases.lots.missing', 'Indica el lote de lo que recibes');
  if (lotes.some((l) => !String(l.code || '').trim())) return t('purchases.lots.code', 'Cada lote necesita su código');
  if (item.lotControl === 'lot_expiry' && lotes.some((l) => !l.expiry)) return t('purchases.lots.expiry', 'Cada lote necesita su vencimiento');
  if (lotes.some((l) => !(Number(l.qty) > 0))) return t('purchases.lots.qty', 'Cada lote necesita una cantidad mayor a cero');
  const suma = lotes.reduce((a, l) => a + Number(l.qty || 0), 0);
  if (Math.abs(suma - Number(cantidad)) > 1e-9) return t('purchases.lots.sum', 'Los lotes suman {{sum}} y se reciben {{qty}}', { sum: suma, qty: Number(cantidad) });
  return null;
}

// ── Modal: Recibir ítems ─────────────────────────────────────────────────────
function ReceiveModal({ po, onSave, onClose }) {
  const { t } = useTranslation();
  const pending = po.items.filter(i => i.qtyReceived < i.qtyOrdered);
  const [qtys, setQtys] = useState(() => Object.fromEntries(pending.map(i => [i.id, i.qtyOrdered - i.qtyReceived])));
  // Lotes por renglón para los productos que los manejan: [{ code, expiry, qty }].
  const [lotes, setLotes] = useState(() => Object.fromEntries(pending.filter(usaLotes)
    .map(i => [i.id, [nuevoLote(i.qtyOrdered - i.qtyReceived)]])));
  const [error, setError] = useState(null);

  const setQty = (id, val) => setQtys(prev => ({ ...prev, [id]: Math.max(0, Math.min(Number(val), po.items.find(i => i.id === id).qtyOrdered - po.items.find(i => i.id === id).qtyReceived)) }));
  const setLote = (id, idx, campo, valor) => setLotes(prev => ({
    ...prev, [id]: prev[id].map((l, i) => (i === idx ? { ...l, [campo]: valor } : l)),
  }));
  const agregarLote = (id) => setLotes(prev => ({ ...prev, [id]: [...(prev[id] || []), nuevoLote()] }));
  const quitarLote = (id, idx) => setLotes(prev => ({ ...prev, [id]: prev[id].filter((_, i) => i !== idx) }));

  const handleSubmit = (e) => {
    e?.preventDefault();
    const conCantidad = pending.filter(i => qtys[i.id] > 0);
    for (const i of conCantidad) {
      const msg = lotesInvalidos(i, qtys[i.id], lotes[i.id], t);
      if (msg) { setError(`${i.name}: ${msg}`); return; }
    }
    const received = conCantidad.map(i => ({
      itemId: i.id, qty: qtys[i.id],
      lots: usaLotes(i) ? lotes[i.id].map(l => ({ code: l.code.trim(), expiry: l.expiry || null, quantity: Number(l.qty) })) : null,
    }));
    if (!received.length) return;
    setError(null);
    onSave(received);
  };

  useTourScreen({ confirmarRecepcion: handleSubmit });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('purchases.receiveTitle', 'Recibir mercancía')}</h3>
            <div className="muted body-small">{po.id} · {po.supplier}</div>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ padding: 0 }} data-tour="pur-quantities">
            <table className="data-table tbl-stack">
              <thead>
                <tr>
                  <th>{t('common.product', 'Producto')}</th>
                  <th className="right">{t('purchases.ordered', 'Pedido')}</th>
                  <th className="right">{t('purchases.alreadyReceived', 'Ya recibido')}</th>
                  <th className="right" style={{ width: 120 }}>{t('purchases.receiveNow', 'Recibir ahora')}</th>
                </tr>
              </thead>
              <tbody>
                {pending.map(item => (
                  <React.Fragment key={item.id}>
                    <tr>
                      <td>
                        <div className="nm">{item.name}</div>
                        <div className="sku">{item.sku}</div>
                      </td>
                      <td className="right mono">{item.qtyOrdered}</td>
                      <td className="right mono muted">{item.qtyReceived}</td>
                      <td className="right">
                        <input
                          type="number" min="0" max={item.qtyOrdered - item.qtyReceived}
                          className="field-input mono" style={{ width: 90, textAlign: 'right' }}
                          value={qtys[item.id] ?? ''} onChange={e => setQty(item.id, e.target.value)}
                        />
                      </td>
                    </tr>
                    {usaLotes(item) && qtys[item.id] > 0 && (
                      <tr>
                        <td colSpan={4}>
                          <div className="lots-receive-lots">
                            {(lotes[item.id] || []).map((l, idx) => (
                              <div className="lots-receive-row" key={idx}>
                                <input className="field-input mono" maxLength={40} value={l.code}
                                  placeholder={t('lots.lotPlaceholder', 'Código del lote')}
                                  aria-label={t('lots.lot', 'Lote')}
                                  onChange={e => setLote(item.id, idx, 'code', e.target.value)} />
                                <DatePicker value={l.expiry} onChange={(v) => setLote(item.id, idx, 'expiry', v || '')}
                                  placeholder={item.lotControl === 'lot_expiry' ? t('purchases.lots.expiresRequired', 'Vence *') : t('lots.expires', 'Vence')} />
                                <input type="number" min="0" className="field-input mono" value={l.qty}
                                  aria-label={t('inventory.headers.quantity', 'Cantidad')}
                                  onChange={e => setLote(item.id, idx, 'qty', e.target.value)} />
                                <button type="button" className="icon-btn" disabled={(lotes[item.id] || []).length < 2}
                                  title={t('purchases.lots.remove', 'Quitar lote')} aria-label={t('purchases.lots.remove', 'Quitar lote')}
                                  onClick={() => quitarLote(item.id, idx)}><Icon name="trash" size={16} /></button>
                              </div>
                            ))}
                            <div className="row gap-8">
                              <Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => agregarLote(item.id)}>
                                {t('purchases.lots.add', 'Otro lote')}
                              </Button>
                              {(() => {
                                const msg = lotesInvalidos(item, qtys[item.id], lotes[item.id], t);
                                return <span className={`lots-receive-sum${msg ? ' is-off' : ''}`}>{msg || t('purchases.lots.ok', 'Lotes completos')}</span>;
                              })()}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            {error && <div className="lots-receive-sum is-off lots-empty" role="alert">{error}</div>}
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" data-tour="pur-confirm">{t('purchases.confirmReceive', 'Confirmar recepción')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Panel de detalle de OC ───────────────────────────────────────────────────
function PODetail({ po, onClose, onReceive, onCancel, onInvoice }) {
  const { t } = useTranslation();
  const estado = estadoDe('ordenCompra', po.status, t);
  const totalOrdered  = po.items.reduce((s, i) => s + i.qtyOrdered, 0);
  const totalReceived = po.items.reduce((s, i) => s + i.qtyReceived, 0);
  const pct = totalOrdered > 0 ? Math.round((totalReceived / totalOrdered) * 100) : 0;
  const canReceive = po.status === 'pending' || po.status === 'partial';

  return (
    <div className="drawer drawer--md">
      <div className="drawer-head po-head">
        <div className="po-head-info">
          <div className="drawer-title">{po.id}</div>
          <div className="muted body-small">
            {po.supplier} · {po.branch} · {po.date}
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        {/* En su propia fila: con una orden pendiente son tres y en teléfono no caben junto al título. */}
        {po.status !== 'cancelled' && (
          <div className="po-head-actions">
            {canReceive && (
              <Button icon="truck" variant="accent" onClick={onReceive} data-tour="pur-receive">{t('purchases.receive', 'Recibir')}</Button>
            )}
            <Button icon="receipt" onClick={onInvoice} data-tour="pur-invoice">{t('supplierInvoice.save', 'Registrar factura')}</Button>
            {canReceive && (
              <Button style={{ color: 'var(--danger)' }} onClick={onCancel}>{t('purchases.cancelPO', 'Cancelar OC')}</Button>
            )}
          </div>
        )}
      </div>

      <div className="drawer-body" style={{ overflowY: 'auto' }}>
        {/* Status + progreso */}
        <div className="stat-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span className="label">{t('purchases.reception', 'Recepción')}</span>
            <StatusBadge tone={estado.tone}>{estado.label}</StatusBadge>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="mono" style={{ fontSize: 22, fontWeight: 400 }}>{totalReceived}<span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>/{totalOrdered} {t('purchases.units', 'unid.')}</span></span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 400 }}>{fmt(po.total)}</span>
          </div>
          <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${pct}%`, background: po.status === 'received' ? 'var(--success)' : 'var(--accent)', borderRadius: 3, transition: 'width .3s' }} />
          </div>
          <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{pct}% {t('purchases.received', 'recibido')}</div>
        </div>

        {po.notes && (
          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, padding: '8px 12px', marginBottom: 16, fontSize: 14, color: 'var(--muted)' }}>
            <Icon name="dots" size={11} style={{ marginRight: 6 }} />{po.notes}
          </div>
        )}

        {/* Tabla de ítems */}
        <table className="data-table tbl-stack">
          <thead>
            <tr>
              <th>{t('common.product', 'Producto')}</th>
              <th className="right">{t('purchases.ordered', 'Pedido')}</th>
              <th className="right">{t('purchases.receivedCol', 'Recibido')}</th>
              <th className="right">{t('purchases.unitCost', 'Costo unit.')}</th>
              <th className="right">{t('common.subtotal', 'Subtotal')}</th>
            </tr>
          </thead>
          <tbody>
            {po.items.map(item => {
              const done = item.qtyReceived >= item.qtyOrdered;
              return (
                <tr key={item.id}>
                  <td>
                    <div style={{ fontWeight: 500, fontSize: 14 }}>{item.name}</div>
                    <div className="mono muted" style={{ fontSize: 11 }}>{item.sku}</div>
                  </td>
                  <td className="right mono">{item.qtyOrdered}</td>
                  <td className="right">
                    <span className={`badge-m3 ${done ? 'success' : item.qtyReceived > 0 ? 'warning' : 'neutral'}`}>
                      {item.qtyReceived}/{item.qtyOrdered}
                    </span>
                  </td>
                  <td className="right mono muted">{fmt(item.unitCost)}</td>
                  <td className="right mono">{fmt(item.unitCost * item.qtyOrdered)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Módulo principal ─────────────────────────────────────────────────────────
export default function Purchases({ pushToast }) {
  const { t } = useTranslation();
  // Órdenes de compra + catálogos (proveedores/sucursales/productos) desde el backend.
  const { items: apiOrders, loading, reload: reloadOrders } = usePurchaseOrders();
  const { items: SUPPLIERS } = useSuppliers();
  const { items: BRANCHES } = useBranches();
  const { items: PRODUCTS, reload: reloadProducts } = useProducts();
  const [tab, setTab]             = useState('lista');
  const [search, setSearch]       = useState('');
  const [statusFilter, setStatus] = useState('all');
  const [supplierFilter, setSupplier] = useState('all');
  const [selected, setSelected]   = useState(null);
  const [showNew, setShowNew]     = useState(false);
  const [showReceive, setReceive] = useState(false);
  const [facturando, setFacturando] = useState(false);
  const [saving, setSaving]       = useState(false);
  // La lista es siempre la del backend: no se mantiene copia local editable.
  const orders = useMemo(() => apiOrders.map(mapOrder), [apiOrders]);

  const filtered = useMemo(() => {
    let o = orders;
    if (statusFilter !== 'all') o = o.filter(x => x.status === statusFilter);
    if (supplierFilter !== 'all') o = o.filter(x => x.supplierId === supplierFilter);
    if (search) {
      const q = search.toLowerCase();
      o = o.filter(x => x.id.toLowerCase().includes(q) || x.supplier.toLowerCase().includes(q));
    }
    return o;
  }, [orders, statusFilter, supplierFilter, search]);

  const isPending = (o) => o.status === 'pending' || o.status === 'partial';
  // Contador global del tab y KPIs: no depende de los filtros de la barra.
  const pendingOrders = useMemo(() => orders.filter(isPending), [orders]);
  // Filas que realmente se muestran: los filtros de la barra aplican en ambos tabs.
  const visibleRows = useMemo(
    () => (tab === 'pendientes' ? filtered.filter(isPending) : filtered),
    [tab, filtered]
  );

  // «Del mes» es por la fecha de la orden, sin las canceladas.
  const delMes = orders.filter((o) => o.date.startsWith(hoyISO().slice(0, 7)));
  const vigentesDelMes = delMes.filter((o) => o.status !== 'cancelled');
  const totalThisMonth = vigentesDelMes.reduce((s, o) => s + o.total, 0);
  const totalPending   = pendingOrders.reduce((s, o) => s + o.total, 0);

  // ── Columnas (estándar <DataTable>) ──────────────────────────────────────
  const colOC = { key: 'id', header: t('purchases.headers.po', 'OC'), sortable: true, mono: true, card: 'title',
    render: (oc) => <span className="nm">{oc.id}</span> };
  const colDate = { key: 'date', header: t('purchases.headers.date', 'Fecha'), sortable: true, mono: true, hideOnTablet: true,
    className: 'muted' };
  const colSupplier = { key: 'supplier', header: t('purchases.headers.supplier', 'Proveedor'), sortable: true, card: 'subtitle',
    render: (oc) => oc.supplier || <span className="muted">{t('purchases.unassigned', 'Sin asignar')}</span> };
  const colBranch = { key: 'branch', header: t('common.branch', 'Sucursal'), sortable: true, className: 'muted', hideOnTablet: true };
  const colTotal = { key: 'total', header: t('purchases.headers.total', 'Total'), align: 'right', sortable: true, card: 'amount',
    render: (oc) => fmt(oc.total) };
  const colStatus = { key: 'status', header: t('purchases.headers.status', 'Estado'), sortable: true, card: 'badge',
    sortValue: (oc) => estadoDe('ordenCompra', oc.status, t).label,
    render: (oc) => { const s = estadoDe('ordenCompra', oc.status, t); return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>; } };

  const pctOf = (oc) => {
    const ord = oc.items.reduce((a, i) => a + i.qtyOrdered, 0);
    const rec = oc.items.reduce((a, i) => a + i.qtyReceived, 0);
    return ord > 0 ? Math.round((rec / ord) * 100) : 0;
  };
  const missingOf = (oc) => oc.items.reduce((a, i) => a + (i.qtyOrdered - i.qtyReceived), 0);

  const listaColumns = [
    colOC, colDate, colSupplier, colBranch,
    { key: 'items', header: t('purchases.headers.items', 'Ítems'), align: 'right', sortable: true, hideOnTablet: true,
      sortValue: (oc) => oc.items.length, render: (oc) => oc.items.length },
    colTotal, colStatus,
    { key: 'reception', header: t('purchases.reception', 'Recepción'), sortable: true, sortValue: pctOf,
      render: (oc) => {
        if (oc.status === 'cancelled') return null;
        const pct = pctOf(oc);
        return (
          <div className="po-progress">
            <div className="po-progress-track">
              <div className={`po-progress-fill${pct === 100 ? ' is-done' : ''}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="po-progress-pct">{pct}%</span>
          </div>
        );
      } },
  ];

  const pendientesColumns = [
    colOC, colDate, colSupplier, colBranch,
    { key: 'missing', header: t('purchases.missing', 'Faltante'), align: 'right', sortable: true,
      sortValue: missingOf,
      render: (oc) => <span className="po-missing">{missingOf(oc)} {t('purchases.units', 'unid.')}</span> },
    colTotal, colStatus,
  ];

  const handleNewOC = async ({ supplierId, branchId, projectId, notes, items }) => {
    setSaving(true);
    try {
      const po = await createPurchaseOrder(payloadOrden({ supplierId, branchId, projectId, notes, items }));
      await reloadOrders();
      setShowNew(false);
      pushToast?.(t('purchases.ocCreadaCorrectamente', 'OC {{valor}} creada correctamente', { valor: po.docNumber || po.id }), 'success');
    } catch (err) {
      pushToast?.(t('purchases.noSePudoCrearLaOc', 'No se pudo crear la OC:') + ' ' + err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleReceive = async (received) => {
    setSaving(true);
    try {
      // El backend espera `quantity`; el modal trabaja con `qty`.
      const po = await receivePurchaseOrder(selected.poId, {
        items: received.map((r) => ({ itemId: r.itemId, quantity: Number(r.qty), lots: r.lots })),
      });
      await Promise.all([reloadOrders(), reloadProducts()]);
      setSelected(mapOrder(po));
      setReceive(false);
      pushToast?.(t('purchases.recepcionRegistradaStockActualizado', 'Recepción registrada · stock actualizado'), 'success');
    } catch (err) {
      pushToast?.(t('purchases.noSePudoRegistrarLaRecepcion', 'No se pudo registrar la recepción:') + ' ' + err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    setSaving(true);
    try {
      const po = await cancelPurchaseOrder(selected.poId);
      await reloadOrders();
      setSelected(mapOrder(po));
      pushToast?.(t('purchases.ocCancelada', 'OC {{id}} cancelada', { id: selected.id }), 'success');
    } catch (err) {
      // 409 cuando la orden ya tiene mercancía recibida o ya estaba cancelada.
      pushToast?.(t('purchases.noSePudoCancelar', 'No se pudo cancelar:') + ' ' + err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const selectedOrder = selected ? orders.find(o => o.id === selected.id) || selected : null;

  // Para el recorrido guiado (tours/purchases.js); la orden y la recepción publican lo suyo desde su diálogo.
  useTourScreen({
    busy: showNew || showReceive || facturando || Boolean(selected),
    creando: showNew,
    porRecibir: Boolean(selectedOrder) && isPending(selectedOrder),
    recibiendo: showReceive,
    nuevaOrden: () => setShowNew(true),
    cancelarOrden: () => setShowNew(false),
    quitarFiltros: () => { setTab('lista'); setSearch(''); setStatus('all'); setSupplier('all'); },
    abrirPendiente: () => setSelected(pendingOrders[0] ?? null),
    cerrarOrden: () => setSelected(null),
    recibir: () => setReceive(true),
    cancelarRecibir: () => setReceive(false),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('purchases.title', 'Compras y Órdenes de compra')}</h1>
          <div className="page-subtitle">{orders.length} {t('purchases.registeredOCs', 'OCs registradas')} · {pendingOrders.length} {t('purchases.pendingReception', 'pendientes de recepción')}</div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" onClick={() => setShowNew(true)} data-tour="pur-new">{t('purchases.newPO', 'Nueva OC')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="pur-figures">
        <StatCard
          icon="receipt" tone="pri"
          label={t('purchases.totalOCsMonth', 'Total OCs (mes)')}
          value={vigentesDelMes.length}
          foot={<>{delMes.length - vigentesDelMes.length} {t('purchases.cancelledPlural', 'canceladas')}</>}
        />
        <StatCard
          icon="cash" tone="ter"
          label={t('purchases.purchasedValueMonth', 'Valor comprado (mes)')}
          value={fmt(totalThisMonth)}
          foot={t('purchases.withoutCancelled', 'Sin contar las canceladas')}
        />
        <StatCard
          icon="clock" tone="sec"
          label={t('purchases.pendingToReceive', 'Pendiente de recibir')}
          valueColor={pendingOrders.length > 0 ? 'var(--warning)' : undefined}
          value={pendingOrders.length}
          foot={fmt(totalPending)}
        />
        <StatCard
          icon="supplier" tone="err"
          label={t('purchases.activeSuppliers', 'Proveedores activos')}
          value={SUPPLIERS.length}
          foot={<>{t('purchases.inBranches', 'en')} {BRANCHES.length} {t('purchases.branchesWord', 'sucursales')}</>}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'lista' ? 'active' : ''}`} onClick={() => setTab('lista')}>
          {t('purchases.allOCs', 'Todas las OCs')} <span className="count">{orders.length}</span>
        </div>
        <div className={`tab ${tab === 'pendientes' ? 'active' : ''}`} onClick={() => setTab('pendientes')}>
          {t('purchases.pendingReceptionTab', 'Pendientes de recepción')} <span className="count">{pendingOrders.length}</span>
        </div>
        <SlideIndicator />
      </div>

      {/* Filtros */}
      <div className="toolbar">
        <div className="search-wrap filterbar-grow">
          <Icon name="search" className="icon" size={13} />
          <input className="search-input" placeholder={t('purchases.searchPlaceholder', 'Buscar por OC o proveedor…')}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Autocomplete value={statusFilter}
          onChange={(id) => setStatus(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('purchases.allStatuses', 'Todos los estados') }, { id: 'pending', name: t('common.pending', 'Pendiente') }, { id: 'partial', name: t('purchases.partial', 'Parcial') }, { id: 'received', name: t('purchases.receivedStatus', 'Recibida') }, { id: 'cancelled', name: t('purchases.cancelledOne', 'Cancelada') }]}
          allowClear={false}
          emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('purchases.headers.status', 'Estado')} />
        <Autocomplete value={supplierFilter}
          onChange={(id) => setSupplier(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('purchases.allSuppliers', 'Todos los proveedores') },
            ...SUPPLIERS.map((s2) => ({ id: s2.id, name: s2.name }))]}
          allowClear={false}
          emptyText={t('purchases.noSuppliers', 'Sin proveedores')}
          aria-label={t('common.supplier', 'Proveedor')} />
        <span className="filterbar-count">{t('common.results', { count: visibleRows.length })}</span>
      </div>

      {tab === 'lista' && (
        <DataTable
          data-tour="pur-list"
          columns={listaColumns}
          rows={visibleRows}
          rowKey={(oc) => oc.id}
          loading={loading}
          pageSize={25}
          defaultSort={{ key: 'date', dir: 'desc' }}
          onRowClick={setSelected}
          onRefresh={reloadOrders}
          empty={t('common.noResults', 'Sin resultados')}
          emptyIcon="truck"
          totals={{
            items: visibleRows.reduce((a, oc) => a + oc.items.length, 0),
            total: fmt(visibleRows.reduce((a, oc) => a + oc.total, 0)),
          }}
        />
      )}

      {tab === 'pendientes' && (
        <DataTable
          columns={pendientesColumns}
          rows={visibleRows}
          rowKey={(oc) => oc.id}
          loading={loading}
          pageSize={25}
          defaultSort={{ key: 'date', dir: 'asc' }}
          onRowClick={setSelected}
          onRefresh={reloadOrders}
          empty={t('purchases.noPendingOCs', 'No hay OCs pendientes de recepción')}
          emptyIcon="clock"
          totals={{
            missing: visibleRows.reduce((a, oc) => a + missingOf(oc), 0),
            total: fmt(visibleRows.reduce((a, oc) => a + oc.total, 0)),
          }}
          actions={(oc) => (
            <Button icon="truck" variant="accent" size="sm" onClick={() => { setSelected(oc); setReceive(true); }}>{t('purchases.receive', 'Recibir')}
            </Button>
          )}
        />
      )}

      {/* Panel detalle OC */}
      {selectedOrder && !showReceive && (
        <div className="drawer-overlay"
          /* Solo cierra si el clic cayo en el fondo: sin esta guarda,
             un clic dentro del panel burbujea hasta aqui y lo cierra. */
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <PODetail
            po={selectedOrder}
            onClose={() => setSelected(null)}
            onReceive={() => setReceive(true)}
            onCancel={handleCancel}
            onInvoice={() => setFacturando(true)}
          />
        </div>
      )}

      {/* Modal recibir */}
      {showReceive && selectedOrder && (
        <ReceiveModal po={selectedOrder} onSave={handleReceive} onClose={() => setReceive(false)} />
      )}

      {/* La factura que mandó el proveedor por esta orden */}
      {facturando && selectedOrder && (
        <SupplierInvoiceDialog
          orden={{ id: selectedOrder.poId, docNumber: selectedOrder.id, supplierId: selectedOrder.supplierId }}
          pushToast={pushToast}
          onClose={() => setFacturando(false)}
          onDone={() => setFacturando(false)}
        />
      )}

      {/* Modal nueva OC */}
      {showNew && (
        <PurchaseOrderModal
          busy={saving}
          suppliers={SUPPLIERS}
          branches={BRANCHES}
          products={PRODUCTS}
          onSave={handleNewOC}
          onClose={() => setShowNew(false)}
        />
      )}
    </div>
  );
}
