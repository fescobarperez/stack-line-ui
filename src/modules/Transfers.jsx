// Stackline — Módulo de Transferencias entre Sucursales
import React, { useState, useMemo } from 'react';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useTransfers } from '../hooks/useOperations.js';
import { useBranches } from '../hooks/useMasters.js';
import { useProducts } from '../hooks/useCatalog.js';
import { createTransfer, dispatchTransfer, receiveTransfer } from '../api/transfers.js';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

// Backend Transfer.Response → forma de la UI. Si ya es shape de UI (fallback mock), lo deja igual.
function mapTransfer(r) {
  if (r.fromBranch !== undefined) return r;
  return {
    id: r.docNumber || String(r.id),
    apiId: r.id,
    date: r.transferDate,
    fromBranch: r.fromBranchName,
    toBranch: r.toBranchName,
    transporter: r.transporter,
    status: r.status,
    items: (r.items || []).map(i => ({ name: i.productName, sku: '', qty: Number(i.quantity), qtyReceived: Number(i.qtyReceived || 0) })),
  };
}

const STATUS_LABEL = { get draft() { return i18n.t('common.draft', 'Borrador'); }, get in_transit() { return i18n.t('transfers.enTransito', 'En tránsito'); }, get completed() { return i18n.t('transfers.completada', 'Completada'); }, get cancelled() { return i18n.t('transfers.cancelada', 'Cancelada'); } };
const STATUS_CLASS  = { draft: 'neutral', in_transit: 'warning', completed: 'success', cancelled: 'neutral' };
const FLOW = ['draft', 'in_transit', 'completed'];

function fmt(n) { return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

// ── Modal: Nueva transferencia ────────────────────────────────────────────────
function NewTransferModal({ branches, products, onSave, onClose }) {
  const { t } = useTranslation();
  const [fromBranch, setFrom]   = useState('');
  const [toBranch, setTo]       = useState('');
  const [transporter, setTrans] = useState('');
  const [items, setItems]       = useState([{ sku: '', name: '', qty: 1 }]);
  const [search, setSearch]     = useState('');

  const addItem = () => setItems(prev => [...prev, { sku: '', name: '', qty: 1 }]);
  const removeItem = (idx) => setItems(prev => prev.filter((_, i) => i !== idx));
  const setItem = (idx, k, v) => setItems(prev => prev.map((it, i) => i === idx ? { ...it, [k]: v } : it));

  const matched = search.length > 1
    ? products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.includes(search)).slice(0, 8)
    : [];

  const selectProduct = (idx, p) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, sku: p.sku, name: p.name } : it));
    setSearch('');
  };

  const valid = fromBranch && toBranch && fromBranch !== toBranch && items.some(i => i.sku && parseInt(i.qty) > 0);

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!valid) return;
    onSave({ fromBranch, toBranch, transporter, items: items.filter(i => i.sku) });
  };

  useTourScreen({
    conSucursales: Boolean(fromBranch && toBranch && fromBranch !== toBranch),
    conProductos: items.some((i) => i.sku && parseInt(i.qty) > 0),
    ponerSucursales: () => {
      const [una, otra] = branches.filter((b) => b.status === 'active');
      if (otra) { setFrom(una.name); setTo(otra.name); }
    },
    ponerProducto: () => {
      if (!products[0]) return;
      selectProduct(items.length - 1, products[0]);
      setItem(items.length - 1, 'qty', 6);
    },
    crearTraslado: handleSubmit,
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('transfers.newTransfer', 'Nueva transferencia')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'end', marginBottom: 16 }} data-tour="tra-branches">
              <div className="field">
                <label className="field-label">{t('transfers.sucursalOrigen', 'Sucursal origen *')}</label>
                <Autocomplete value={fromBranch} onChange={(id) => setFrom(id == null ? '' : String(id))}
                  options={branches.filter((b) => b.status === 'active').map((b) => ({ id: b.name, name: b.name }))}
                  placeholder={t('transfers.seleccionar', 'Seleccionar...')}
                  emptyText={t('common.noBranches', 'Sin sucursales')}
                  aria-label={t('transfers.from', 'Sucursal origen')} />
              </div>
              <div style={{ textAlign: 'center', color: 'var(--accent)', paddingBottom: 8 }}>
                <Icon name="transfer" size={20} />
              </div>
              <div className="field">
                <label className="field-label">{t('transfers.sucursalDestino', 'Sucursal destino *')}</label>
                <Autocomplete value={toBranch} onChange={(id) => setTo(id == null ? '' : String(id))}
                  options={branches.filter((b) => b.status === 'active' && b.name !== fromBranch).map((b) => ({ id: b.name, name: b.name }))}
                  placeholder={t('transfers.seleccionar', 'Seleccionar...')}
                  emptyText={t('common.noBranches', 'Sin sucursales')}
                  aria-label={t('transfers.to', 'Sucursal destino')} />
              </div>
            </div>

            <div className="field" style={{ marginBottom: 16 }}>
              <label className="field-label">{t('inventory.transfer.carrier', 'Transportista / chofer')}</label>
              <input className="field-input" value={transporter} onChange={e => setTrans(e.target.value)} placeholder={t('transfers.driverPlaceholder', 'Nombre del conductor o mensajero…')} />
            </div>

            <div style={{ fontWeight: 500, fontSize: 12, marginBottom: 8 }}>{t('transfers.productosATransferir', 'Productos a transferir')}</div>

            <div style={{ position: 'relative', marginBottom: 12 }} data-tour="tra-search">
              <div className="search-wrap">
                <Icon name="search" className="icon" size={13} />
                <input className="search-input" placeholder={t('transfers.searchProduct', 'Buscar producto para agregar…')} value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              {matched.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--shape-sm)', boxShadow: 'var(--shadow-md)', zIndex: 50, maxHeight: 200, overflowY: 'auto' }}>
                  {matched.map(p => (
                    <div key={p.sku} style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: 14 }}
                      onClick={() => selectProduct(items.length - 1, p)}>
                      <span style={{ fontWeight: 500 }}>{p.name}</span>
                      <span className="mono muted" style={{ fontSize: 11, marginLeft: 8 }}>{p.sku}</span>
                      <span className="mono" style={{ float: 'right', color: 'var(--muted)', fontSize: 11 }}>{t('transfers.stock', 'Stock:')} {p.stock}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <table className="data-table tbl-stack" style={{ marginBottom: 8 }} data-tour="tra-items">
              <thead>
                <tr>
                  <th>{t('common.product', 'Producto')}</th>
                  <th className="right" style={{ width: 100 }}>{t('common.quantity', 'Cantidad')}</th>
                  <th style={{ width: 36 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      {item.name ? (
                        <div>
                          <div style={{ fontWeight: 500, fontSize: 14 }}>{item.name}</div>
                          <div className="mono muted" style={{ fontSize: 11 }}>{item.sku}</div>
                        </div>
                      ) : (
                        <input className="field-input" style={{ fontSize: 12 }} placeholder={t('transfers.skuOSeleccionarArriba', 'SKU o seleccionar arriba...')}
                          value={item.sku} onChange={e => setItem(idx, 'sku', e.target.value)} />
                      )}
                    </td>
                    <td>
                      <input type="number" min="1" className="field-input mono" style={{ width: 90, textAlign: 'right', padding: '4px 8px' }}
                        value={item.qty} onChange={e => setItem(idx, 'qty', e.target.value)} />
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
            </table>
            <Button size="sm" icon="plus" type="button" onClick={addItem}>{t('transfers.agregarLinea', 'Agregar línea')}
            </Button>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={!valid} data-tour="tra-create">{t('inventory.transfer.create', 'Crear transferencia')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Panel detalle ─────────────────────────────────────────────────────────────
function TransferDetail({ transfer, onClose, onDispatch, onReceive }) {
  const { t } = useTranslation();
  const canDispatch = transfer.status === 'draft';
  const canReceive  = transfer.status === 'in_transit';
  const currentStep = FLOW.indexOf(transfer.status);

  return (
    <div className="drawer">
      <div className="drawer-head">
        <div>
          <div className="drawer-title">{transfer.id}</div>
          <div className="muted" style={{ fontSize: 12 }}>{transfer.date} · {transfer.fromBranch} → {transfer.toBranch}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canDispatch && <Button icon="truck" variant="accent" onClick={() => onDispatch(transfer)}>{t('transfers.despachar', 'Despachar')}</Button>}
          {canReceive  && <Button icon="check" variant="accent" onClick={() => onReceive(transfer)}>{t('transfers.recibir', 'Recibir')}</Button>}
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
      </div>

      <div className="drawer-body" style={{ overflowY: 'auto' }}>
        {/* Flujo de estados */}
        {transfer.status !== 'cancelled' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginBottom: 20 }}>
            {FLOW.map((s, i) => (
              <React.Fragment key={s}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: i <= currentStep ? 'var(--accent)' : 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                    {i < currentStep ? <Icon name="check" size={12} style={{ color: 'var(--md-sys-color-on-primary)' }} /> :
                     i === currentStep ? <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--md-sys-color-on-primary)' }} /> : null}
                  </div>
                  <div style={{ fontSize: 11, color: i <= currentStep ? 'var(--accent)' : 'var(--muted)', fontWeight: i === currentStep ? 600 : 400, textAlign: 'center' }}>
                    {STATUS_LABEL[s]}
                  </div>
                </div>
                {i < FLOW.length - 1 && (
                  <div style={{ flex: 2, height: 2, background: i < currentStep ? 'var(--accent)' : 'var(--border)', marginBottom: 20 }} />
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        <div className="detail-grid" style={{ marginBottom: 16 }}>
          <div className="detail-row">
            <span className="detail-label">{t('transfers.origin', 'Origen')}</span>
            <span style={{ fontWeight: 500 }}>{transfer.fromBranch}</span>
          </div>
          <div className="detail-row">
            <span className="detail-label">{t('transfers.destino', 'Destino')}</span>
            <span style={{ fontWeight: 500 }}>{transfer.toBranch}</span>
          </div>
          {transfer.transporter && (
            <div className="detail-row">
              <span className="detail-label">{t('inventory.transfer.carrier', 'Transportista / chofer')}</span>
              <span>{transfer.transporter}</span>
            </div>
          )}
          <div className="detail-row">
            <span className="detail-label">{t('common.status', 'Estado')}</span>
            <StatusBadge tone={STATUS_CLASS[transfer.status]}>{STATUS_LABEL[transfer.status]}</StatusBadge>
          </div>
        </div>

        <table className="data-table tbl-stack">
          <thead>
            <tr>
              <th>{t('common.product', 'Producto')}</th>
              <th className="right">{t('common.quantity', 'Cantidad')}</th>
              {transfer.status === 'completed' && <th className="right">{t('transfers.recibido', 'Recibido')}</th>}
            </tr>
          </thead>
          <tbody>
            {transfer.items.map((item, idx) => (
              <tr key={idx}>
                <td>
                  <div style={{ fontWeight: 500, fontSize: 14 }}>{item.name}</div>
                  <div className="mono muted" style={{ fontSize: 11 }}>{item.sku}</div>
                </td>
                <td className="right mono">{item.qty}</td>
                {transfer.status === 'completed' && (
                  <td className="right">
                    <span className={`badge-m3 ${item.qtyReceived === item.qty ? 'success' : 'warning'}`}>
                      {item.qtyReceived}/{item.qty}
                    </span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Módulo principal ──────────────────────────────────────────────────────────
export default function Transfers({ pushToast }) {
  const { t } = useTranslation();
  const { items: transfersRaw, reload } = useTransfers();
  const { items: BRANCHES } = useBranches();
  const { items: PRODUCTS } = useProducts();
  const transfers = useMemo(() => transfersRaw.map(mapTransfer), [transfersRaw]);
  const [selected, setSelected]     = useState(null);
  const [showNew, setShowNew]       = useState(false);
  const [statusFilter, setStatus]   = useState('all');
  const [branchFilter, setBranch]   = useState('all');
  const [search, setSearch]         = useState('');

  const filtered = useMemo(() => {
    let t = transfers;
    if (statusFilter !== 'all') t = t.filter(x => x.status === statusFilter);
    if (branchFilter !== 'all') t = t.filter(x => x.fromBranch === branchFilter || x.toBranch === branchFilter);
    if (search) {
      const q = search.toLowerCase();
      t = t.filter(x => x.id.toLowerCase().includes(q) || x.fromBranch.toLowerCase().includes(q) || x.toBranch.toLowerCase().includes(q));
    }
    return t;
  }, [transfers, statusFilter, branchFilter, search]);

  const inTransit  = transfers.filter(t => t.status === 'in_transit');
  const drafts     = transfers.filter(t => t.status === 'draft');

  const handleNew = async ({ fromBranch, toBranch, transporter, items }) => {
    const fromBranchId = BRANCHES.find(b => b.name === fromBranch)?.id;
    const toBranchId = BRANCHES.find(b => b.name === toBranch)?.id;
    const lines = items
      .map(i => ({ productId: PRODUCTS.find(p => p.sku === i.sku)?.id, quantity: Number(i.qty) }))
      .filter(l => l.productId && l.quantity > 0);
    if (!fromBranchId || !toBranchId || lines.length === 0) {
      pushToast?.(t('transfers.datosIncompletosParaElTraslado', 'Datos incompletos para el traslado'), 'danger');
      return;
    }
    try {
      await createTransfer({
        fromBranchId, toBranchId, transporter: transporter || null,
        transferDate: hoyISO(), items: lines,
      });
      await reload();
      setShowNew(false);
      pushToast?.(t('transfers.transferenciaCreada', 'Transferencia creada'), 'success');
    } catch (err) {
      pushToast?.(t('transfers.noSePudoCrearElTraslado', 'No se pudo crear el traslado:') + ' ' + err.message, 'danger');
    }
  };

  const handleDispatch = async (transfer) => {
    try {
      await dispatchTransfer(transfer.apiId);
      await reload();
      setSelected(null);
      pushToast?.(t('transfers.despachada', '{{id}} despachada', { id: transfer.id }), 'success');
    } catch (err) {
      pushToast?.(t('transfers.noSePudoDespachar', 'No se pudo despachar:') + ' ' + err.message, 'danger');
    }
  };

  const handleReceive = async (transfer) => {
    try {
      await receiveTransfer(transfer.apiId);
      await reload();
      setSelected(null);
      pushToast?.(t('transfers.recibidaYStockActualizado', '{{id}} recibida y stock actualizado', { id: transfer.id }), 'success');
    } catch (err) {
      pushToast?.(t('transfers.noSePudoRecibir', 'No se pudo recibir:') + ' ' + err.message, 'danger');
    }
  };

  const selectedTransfer = selected ? transfers.find(t => t.id === selected.id) : null;

  // Para el recorrido guiado (tours/transfers.js); la nueva publica lo suyo desde su diálogo.
  useTourScreen({
    busy: showNew || Boolean(selected),
    creando: showNew,
    nuevoTraslado: () => setShowNew(true),
    cancelarTraslado: () => setShowNew(false),
    quitarFiltros: () => { setSelected(null); setStatus('all'); setBranch('all'); setSearch(''); },
    despachar: () => { if (drafts[0]) handleDispatch(drafts[0]); },
    recibir: () => { if (inTransit[0]) handleReceive(inTransit[0]); },
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('transfers.title', 'Transferencias entre sucursales')}</h1>
          <div className="page-subtitle">{transfers.length} {t('transfers.transferencias', 'transferencias ·')} {inTransit.length} {t('transfers.enTransito2', 'en tránsito')}</div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" onClick={() => setShowNew(true)} data-tour="tra-new">{t('transfers.newTransfer', 'Nueva transferencia')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="tra-figures">
        <StatCard
          icon="transfer" tone="pri"
          label={t('transfers.totalTransferencias', 'Total transferencias')}
          value={transfers.length}
          foot={<>{transfers.filter(t => t.status === 'completed').length} {t('transfers.completadas', 'completadas')}</>}
        />
        <StatCard
          icon="truck" tone="ter"
          label={t('transfers.enTransito', 'En tránsito')}
          valueColor={inTransit.length > 0 ? 'var(--warning)' : undefined}
          value={inTransit.length}
          foot={t('transfers.pendienteDeConfirmacionEnDestino', 'Pendiente de confirmación en destino')}
        />
        <StatCard
          icon="edit" tone="sec"
          label={t('transfers.borradores', 'Borradores')}
          value={drafts.length}
          foot={t('transfers.sinDespacharAun', 'Sin despachar aún')}
        />
        <StatCard
          icon="branch" tone="err"
          label={t('transfers.sucursalesActivas', 'Sucursales activas')}
          value={BRANCHES.filter(b => b.status === 'active').length}
          foot={<>{t('common.of', 'de')} {BRANCHES.length} {t('transfers.totales', 'totales')}</>}
        />
      </div>

      {/* Filtros */}
      <div className="toolbar">
        <div className="search-wrap filterbar-grow">
          <Icon name="search" className="icon" size={13} />
          <input className="search-input" placeholder={t('transfers.searchPlaceholder', 'No. transferencia, sucursal…')}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Autocomplete value={statusFilter}
          onChange={(id) => setStatus(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('transfers.losEstados', 'Todos los estados') }, { id: 'draft', name: t('common.draft', 'Borrador') }, { id: 'in_transit', name: t('transfers.enTransito', 'En tránsito') }, { id: 'completed', name: t('common.completed', 'Completado') }, { id: 'cancelled', name: t('common.cancelled', 'Cancelado') }]}
          allowClear={false}
          emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('common.status', 'Estado')} />
        <Autocomplete value={branchFilter}
          onChange={(id) => setBranch(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('transfers.lasSucursales', 'Todas las sucursales') },
            ...BRANCHES.map((b) => ({ id: b.name, name: b.name }))]}
          allowClear={false}
          emptyText={t('common.noBranches', 'Sin sucursales')}
          aria-label={t('common.branch', 'Sucursal')} />
        <span className="muted" style={{ fontSize: 12 }}>{t('common.results', '{{count}} resultados', { count: filtered.length })}</span>
      </div>

      <div className="table-wrap" data-tour="tra-list">
        <table className="data-table tbl-stack">
          <thead>
            <tr>
              <th>ID</th>
              <th>{t('common.date', 'Fecha')}</th>
              <th>{t('transfers.origin', 'Origen')}</th>
              <th>{t('transfers.destino', 'Destino')}</th>
              <th className="hide-tablet">{t('inventory.transfer.carrier', 'Transportista / chofer')}</th>
              <th className="right hide-tablet">{t('transfers.items', 'Ítems')}</th>
              <th>{t('common.status', 'Estado')}</th>
              <th>{t('common.actions', 'Acciones')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="empty">{t('common.noResults', 'Sin resultados')}</td></tr>
            ) : filtered.map((tr) => (
              <tr key={tr.id} className="clickable" onClick={() => setSelected(tr)}>
                <td className="mono" style={{ fontWeight: 500 }}>{tr.id}</td>
                <td className="mono muted">{tr.date}</td>
                <td>{tr.fromBranch}</td>
                <td>{tr.toBranch}</td>
                <td className="muted hide-tablet">{tr.transporter || '—'}</td>
                <td className="right mono hide-tablet">{tr.items.length}</td>
                <td><StatusBadge tone={STATUS_CLASS[tr.status]}>{STATUS_LABEL[tr.status]}</StatusBadge></td>
                <td className="stack-actions">
                  {tr.status === 'draft' && (
                    <Button size="sm" icon="truck" data-tour="tra-dispatch" onClick={e => { e.stopPropagation(); setSelected(tr); handleDispatch(tr); }}>{t('transfers.despachar', 'Despachar')}
                    </Button>
                  )}
                  {tr.status === 'in_transit' && (
                    <Button size="sm" icon="check" variant="accent" data-tour="tra-receive" onClick={e => { e.stopPropagation(); setSelected(tr); handleReceive(tr); }}>{t('transfers.recibir', 'Recibir')}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Panel detalle */}
      {selectedTransfer && (
        <div className="drawer-overlay"
          /* Solo cierra si el clic cayo en el fondo: sin esta guarda,
             un clic dentro del panel burbujea hasta aqui y lo cierra. */
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <TransferDetail
            transfer={selectedTransfer}
            onClose={() => setSelected(null)}
            onDispatch={handleDispatch}
            onReceive={handleReceive}
          />
        </div>
      )}

      {/* Modal nueva transferencia */}
      {showNew && (
        <NewTransferModal branches={BRANCHES} products={PRODUCTS} onSave={handleNew} onClose={() => setShowNew(false)} />
      )}
    </div>
  );
}
