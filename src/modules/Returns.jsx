// Stackline — Devoluciones · Notas de Crédito FEL
import React, { useState, useMemo } from 'react';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import { useTranslation } from 'react-i18next';
import CreditNoteDialog, { etiquetaDevolucion } from '../components/CreditNoteDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { cuentan, useCreditNotes } from '../hooks/useReturns.js';
import { mesActual } from '../lib/fechas.js';
import { esPieza, nombreDeUnidad } from '../lib/unidades.js';
import { retryCreditNoteFel } from '../api/wave2.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = v => `Q ${v.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TYPE_LABEL = { get anulacion() { return i18n.t('returns.typeAnulacion', 'Anulación total'); }, get devolucion() { return i18n.t('returns.typeDevolucion', 'Devolución'); }, get descuento() { return i18n.t('returns.typeDescuento', 'Descuento post-venta'); } };
const TYPE_CLASS = { anulacion: 'danger', devolucion: 'warning', descuento: 'info' };
const FEL_LABEL  = { get autorizada() { return i18n.t('returns.autorizada', 'Autorizada'); }, get pendiente() { return i18n.t('returns.pendienteFel', 'Pendiente FEL'); }, get rechazada() { return i18n.t('returns.rechazada', 'Rechazada'); } };
const FEL_CLASS  = { autorizada: 'success', pendiente: 'warning', rechazada: 'danger' };

export default function Returns({ pushToast }) {
  const { t } = useTranslation();
  const { items: notes, reload: reloadNotes } = useCreditNotes();
  const [search, setSearch]         = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterFel, setFilterFel]   = useState('all');
  const [selected, setSelected]     = useState(null);
  const [createModal, setCreateModal] = useState(false);

  // Indicadores: solo lo que de verdad movió saldos (ver `cuentan`).
  const vigentes  = notes.filter(n => !n.cancelled);
  const delMes    = cuentan(notes).filter(n => n.date.startsWith(mesActual()));
  const totalMes  = delMes.reduce((s, n) => s + n.amount, 0);
  const ivaMes    = delMes.reduce((s, n) => s + (n.tax || 0), 0);
  const pending   = vigentes.filter(n => n.felStatus === 'pendiente').length;
  const rejected  = vigentes.filter(n => n.felStatus === 'rechazada').length;
  const authorized = vigentes.filter(n => n.felStatus === 'autorizada').length;

  const filtered = useMemo(() => notes.filter(n => {
    if (filterType !== 'all' && n.type      !== filterType) return false;
    if (filterFel  !== 'all' && n.felStatus !== filterFel)  return false;
    if (search) {
      const q = search.toLowerCase();
      if (!n.id.toLowerCase().includes(q) &&
          !n.ticketId.toLowerCase().includes(q) &&
          !n.clientName.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [notes, search, filterType, filterFel]);

  // Para el recorrido guiado (tours/returns.js); el diálogo de la nota publica lo suyo.
  useTourScreen({
    busy: createModal || selected != null,
    creando: createModal,
    nuevaNota: () => setCreateModal(true),
    cerrarNota: () => setCreateModal(false),
  });

  async function retryFel(note) {
    try {
      const r = await retryCreditNoteFel(note.backendId, { felStatus: 'autorizada' });
      if (r?.felStatus === 'rechazada') pushToast(`${t('billing.fel.rejectedTitle', 'La SAT no la aceptó:')} ${r.felError || ''}`.trim(), 'danger');
      else if (r?.felStatus === 'pendiente') pushToast(t('billing.fel.stillPending', 'La SAT todavía no contesta. Se seguirá enviando sola.'));
      else pushToast(t('returns.retrySent', 'NC re-enviada — autorizada por SAT'), 'success');
      reloadNotes();
    } catch (err) {
      pushToast(t('returns.noSePudoReintentarElEnvio', 'No se pudo reintentar el envío FEL:') + ' ' + err.message, 'danger');
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('returns.title', 'Devoluciones')} · {t('returns.creditNotes', 'Notas de Crédito')}</h1>
          <div className="page-subtitle">{t('returns.subtitle', 'Anulaciones, devoluciones y ajustes post-venta · FEL Guatemala')}</div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" data-tour="returns-new" onClick={() => setCreateModal(true)}>{t('returns.newCreditNote', 'Nueva nota de crédito')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="returns-figures">
        <StatCard
          icon="return" tone="pri"
          label={t('returns.issuedMonth', 'NCs emitidas este mes')}
          value={delMes.length}
          foot={<>{notes.length} {t('returns.inTotal', 'en total')}</>}
        />
        <StatCard
          icon="cash" tone="ter"
          label={t('returns.amountMonth', 'Monto devuelto este mes')}
          valueColor={'var(--danger)'}
          value={<>−{Q(totalMes)}</>}
          foot={<>{t('returns.vatDown', 'IVA débito que baja')}: −{Q(ivaMes)}</>}
        />
        <StatCard
          icon="clock" tone="sec"
          label={t('returns.pendingFel', 'Pendientes FEL')}
          valueColor={pending > 0 ? 'var(--warning)' : undefined}
          value={pending}
          foot={t('returns.waitingSat', 'Esperando respuesta SAT')}
        />
        <StatCard
          icon="check" tone="err"
          label={t('returns.authorizedSat', 'Autorizadas SAT')}
          valueColor={'var(--success)'}
          value={authorized}
          foot={rejected > 0 ? t('returns.rejectedNeedAttention', '{{count}} rechazadas — requieren atención', { count: rejected }) : t('returns.noRejections', 'Sin rechazos')}
        />
      </div>

      {/* Filtros */}
      <div className="filterbar">
        <div className="search-wrap filterbar-grow">
          <Icon name="search" className="icon" size={13} />
          <input
            className="search-input"
            placeholder={t('returns.searchCreditNote', 'Buscar NC, ticket, cliente…')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Autocomplete value={filterType}
          onChange={(id) => setFilterType(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('returns.allTypes', 'Todos los tipos') }, { id: 'anulacion', name: t('returns.typeAnulacion', 'Anulación total') }, { id: 'devolucion', name: t('returns.typeDevolucion', 'Devolución') }, { id: 'descuento', name: t('returns.typeDescuento', 'Descuento post-venta') }]}
          allowClear={false}
          emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('common.type', 'Tipo')} />
        <Autocomplete value={filterFel}
          onChange={(id) => setFilterFel(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('returns.allFelStatus', 'Todo estado FEL') }, { id: 'autorizada', name: t('returns.felAuthorized', 'Autorizadas') }, { id: 'pendiente', name: t('returns.felPending', 'Pendientes') }, { id: 'rechazada', name: t('returns.felRejected', 'Rechazadas') }]}
          allowClear={false}
          emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('returns.felStatus', 'Estado FEL')} />
      </div>

      {/* Tabla */}
      <DataTable
        data-tour="returns-list"
        cards="tablet"
        rowKey={(n) => n.id}
        rows={filtered}
        onRowClick={setSelected}
        empty={t('returns.noResults', 'Sin notas de crédito con los filtros aplicados')}
        emptyIcon="return"
        columns={[
          { key: 'id', header: t('returns.creditNote', 'Nota de Crédito'), mono: true, sortable: true, card: 'title',
            render: (n) => (
              <div className="cell-stack">
                <span className="nm">{n.id}</span>
                {n.ticketId && <span className="sku">{n.ticketId}</span>}
                {n.documentId == null && <span className="body-small muted">{t('returns.legacyShort', 'Registro anterior')}</span>}
              </div>
            ) },
          { key: 'clientName', header: t('common.client', 'Cliente'), sortable: true, card: 'subtitle',
            render: (n) => (<>
              <div>{n.clientName}</div>
              <div className="sku">{n.clientNit}</div>
            </>) },
          { key: 'date', header: t('common.date', 'Fecha'), className: 'muted', sortable: true },
          { key: 'type', header: t('common.type', 'Tipo'), hideOnTablet: true,
            render: (n) => <span className={`badge-m3 ${TYPE_CLASS[n.type]}`}>{TYPE_LABEL[n.type]}</span> },
          { key: 'amount', header: t('common.amount', 'Monto'), align: 'right', sortable: true, card: 'amount',
            render: (n) => <span className={n.cancelled ? 'billing-void-amount' : 'nm nc-amount'}>−{Q(n.amount)}</span> },
          { key: 'felStatus', header: t('returns.felStatus', 'Estado FEL'), card: 'badge',
            render: (n) => <EstadoNota note={n} /> },
          { key: 'cashier', header: t('returns.cashierHeader', 'Cajero'), className: 'muted', hideOnTablet: true, card: 'hide',
            render: (n) => (
              <div className="cell-stack"><span>{n.cashier || '—'}</span><span className="sku">{n.branch}</span></div>
            ) },
        ]}
        actions={(n) => (seReenvia(n) ? (
          <Button size="sm" style={{ color: 'var(--warning)', borderColor: 'var(--warning)' }} onClick={() => retryFel(n)}>
            {t('returns.retry', 'Reintentar')}
          </Button>
        ) : null)}
      />

      {/* Drawer detalle */}
      {selected && (
        <div className="drawer-overlay" onClick={() => setSelected(null)}>
          <div className="drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{selected.id}</div>
                <div className="muted body-small">{[selected.ticketId, selected.branch].filter(Boolean).join(' · ')}</div>
              </div>
              <button className="icon-btn" onClick={() => setSelected(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {selected.documentId == null && (
                <div className="cfg-note info nc-note"><Icon name="info" size={16} />
                  {t('returns.legacy', 'Registro anterior: no generó partida ni cambió saldos, IVA o caja.')}
                </div>
              )}
              {/* Info principal */}
              <div className="detail-grid">
                <Row label={t('returns.creditNoteShort', 'NC')}             value={selected.id} mono />
                <Row label={t('returns.originTicket', 'Ticket origen')}  value={selected.ticketId} mono />
                <Row label={t('common.client', 'Cliente')}        value={`${selected.clientName} · NIT ${selected.clientNit}`} />
                <Row label={t('common.date', 'Fecha')}          value={selected.date} />
                <Row label={t('returns.cashierHeader', 'Cajero')}         value={[selected.cashier, selected.branch].filter(Boolean).join(' · ') || '—'} />
                <Row label={t('common.type', 'Tipo')}           value={TYPE_LABEL[selected.type]} />
                <Row label={t('returns.reason', 'Motivo')}           value={selected.reason} />
                <Row label={t('returns.refundMethod', 'Cómo se devuelve')} value={selected.refundMethod ? etiquetaDevolucion(selected.refundMethod, t) : '—'} />
                {selected.adjustment > 0 && (
                  <Row label={t('returns.alreadyDiscounted', 'Ya se había descontado')} value={Q(selected.adjustment)} />
                )}
                <Row label={t('returns.ncAmount', 'Monto NC')}       value={`−${Q(selected.amount)}`} bold />
                {selected.tax != null && <Row label={t('returns.ivaDebit', 'IVA débito')} value={`−${Q(selected.tax)}`} />}
              </div>

              {/* Estado FEL */}
              <div style={{ marginTop: 16, marginBottom: 8 }}>
                <div className="detail-label" style={{ marginBottom: 8 }}>{t('returns.felStatus', 'Estado FEL')}</div>
                <EstadoNota note={selected} />
                {selected.felUuid && (
                  <div className="mono muted body-small nc-uuid">
                    {t('returns.uuid', 'UUID:')} {selected.felUuid}
                  </div>
                )}
                {selected.felError && (
                  <div className="body-small nc-bad nc-uuid">
                    {t('returns.satError', 'Error SAT')}: {selected.felError}
                  </div>
                )}
              </div>

              {/* Items */}
              <div style={{ marginTop: 12 }}>
                <div className="detail-label" style={{ marginBottom: 8 }}>{t('returns.items', 'Artículos')}</div>
                <div className="tbl-wrap" style={{ borderRadius: 'var(--r-md)' }}>
                  <table className="tbl tbl-stack">
                    <thead>
                      <tr>
                        <th>{t('common.product', 'Producto')}</th>
                        <th style={{ textAlign: 'right' }}>{t('returns.qty', 'Cant.')}</th>
                        <th style={{ textAlign: 'right' }}>{t('returns.unitPrice', 'P. Unit.')}</th>
                        <th style={{ textAlign: 'right' }}>{t('common.total', 'Total')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.items.map((item, i) => (
                        <tr key={i}>
                          <td className="stack-title">{item.name}</td>
                          <td data-label={t('returns.qty', 'Cant.')} style={{ textAlign: 'right' }}>{item.qty}{!esPieza(item.unit) && ` ${nombreDeUnidad(item.unit, t)}`}</td>
                          <td data-label={t('returns.unitPrice', 'P. Unit.')} style={{ textAlign: 'right' }}>{Q(item.unitPrice)}</td>
                          <td data-label={t('common.total', 'Total')} style={{ textAlign: 'right', fontWeight: 500 }}>{Q(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selected.documentId != null && !selected.cancelled && (
                <div className="cfg-hint nc-uuid">{t('returns.howToVoid', 'Para anular esta nota, ábrela en Facturación.')}</div>
              )}

              {selected.felStatus === 'rechazada' && selected.documentId != null && !selected.cancelled && (
                <div className="cfg-hint nc-uuid">{t('returns.fixInBilling', 'Si hay que corregir el NIT o el nombre, ábrela en Facturación.')}</div>
              )}
              {seReenvia(selected) && (
                <div style={{ marginTop: 16 }}>
                  <Button icon="return" style={{ width: '100%', justifyContent: 'center', color: 'var(--warning)', borderColor: 'var(--warning)' }} onClick={() => { retryFel(selected); setSelected(null); }}>{t('returns.retryFel', 'Reintentar envío FEL')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal nueva NC */}
      {createModal && (
        <CreditNoteDialog
          pushToast={pushToast}
          onClose={() => setCreateModal(false)}
          onCreated={() => { setCreateModal(false); reloadNotes(); }}
        />
      )}
    </div>
  );
}

/** Le falta la autorización de la SAT y todavía cuenta. Un registro anterior no tiene documento que enviar. */
const seReenvia = (n) => !n.cancelled && (n.felStatus === 'rechazada' || (n.felStatus === 'pendiente' && n.documentId != null));

/** El estado que importa: anulada, o cómo va ante la SAT. */
function EstadoNota({ note }) {
  const { t } = useTranslation();
  if (note.cancelled) return <StatusBadge tone="danger">{t('billing.status.void', 'Anulada')}</StatusBadge>;
  return <StatusBadge tone={FEL_CLASS[note.felStatus]}>{FEL_LABEL[note.felStatus]}</StatusBadge>;
}

function Row({ label, value, mono, bold }) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={`nc-value ${mono ? 'mono' : ''} ${bold ? 'nm' : ''}`}>{value}</span>
    </div>
  );
}
