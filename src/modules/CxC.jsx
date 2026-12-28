// Stackline — Cuentas por Cobrar (CxC) · antigüedad de saldos
// Data-driven: /api/receivables/aging (hook useAging) + /api/payments (usePayments).
import React, { useState } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import ReceivablePaymentDialog from '../components/ReceivablePaymentDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useAging, usePayments } from '../hooks/useOperations.js';
import { printReceipt } from '../lib/receipt.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { useTourScreen } from '../tours/TourContext.js';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const BUCKET_ORDER = ['current', '1-30', '31-60', '61-90', '90+'];
const BUCKET_CLASS = { current: 'success', '1-30': 'warning', '31-60': 'warning', '61-90': 'danger', '90+': 'danger' };
const BUCKET_LABEL = { get current() { return i18n.t('cxc.porVencer', 'Por vencer'); }, get '1-30'() { return i18n.t('cxc.n130Dias', '1–30 días'); }, get '31-60'() { return i18n.t('cxc.n3160Dias', '31–60 días'); }, get '61-90'() { return i18n.t('cxc.n6190Dias', '61–90 días'); }, get '90+'() { return i18n.t('cxc.n90Dias', '90+ días'); } };
// Icono de la tarjeta de cada rango: su color sube con la gravedad (al día → ámbar → naranja).
const BUCKET_ICON = { current: 'check', '1-30': 'clock', '31-60': 'clock', '61-90': 'alert', '90+': 'alert' };
const STATUS_LABEL = { get open() { return i18n.t('cxc.abierta', 'Abierta'); }, get partial() { return i18n.t('cxc.parcial', 'Parcial'); }, get overdue() { return i18n.t('cxc.vencida', 'Vencida'); } };
const STATUS_CLASS = { open: 'info', partial: 'warning', overdue: 'danger' };

const invStatus = (i) => (i.daysOverdue > 0 ? 'overdue' : Number(i.paid) > 0 || Number(i.credited) > 0 ? 'partial' : 'open');

export default function CxC({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('aging');
  const [search, setSearch] = useState('');
  const [payModal, setPayModal] = useState(null); // invoice
  const { data: aging, source, reload: reloadAging } = useAging();
  const { items: payments, reload: reloadPayments } = usePayments();

  const summary = {};
  (aging.summary || []).forEach((b) => { summary[b.bucket] = b; });
  const invoices = aging.invoices || [];
  const clientAging = aging.byClient || [];

  const q = search.trim().toLowerCase();
  const filtered = invoices.filter((i) =>
    !q || i.clientName?.toLowerCase().includes(q) || i.docNumber?.toLowerCase().includes(q));

  const cobrado = payments.reduce((s, p) => s + Number(p.amount || 0), 0);

  useTourScreen({
    busy: Boolean(payModal),
    cobrando: Boolean(payModal),
    verPestana: setTab,
    cobrarDocumento: () => setPayModal(filtered[0] ?? null),
    cerrarCobro: () => setPayModal(null),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('cxc.title', 'Cuentas por Cobrar')}</h1>
          <div className="page-subtitle">
            {t('cxc.carteraDeCreditoAntiguedadCobros', 'Cartera de crédito · antigüedad · cobros')}
            {source === 'mock' && <span className="badge-m3" style={{ marginLeft: 8 }}>demo</span>}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid stats-row con-montos" data-tour="cxc-figures">
        <StatCard
          icon="card" tone="pri"
          label={t('cxc.totalCxc', 'Total CxC')}
          value={Q(aging.totalReceivable)}
          foot={<>{aging.openCount} {t('cxc.documentosAbiertos', 'documentos abiertos')}</>}
        />
        <StatCard
          icon="alert" tone="ter"
          label={t('cxc.carteraVencida', 'Cartera vencida')}
          valueColor={'var(--danger)'}
          value={Q(aging.overdue)}
          foot={t('cxc.saldoConPlazoExpirado', 'Saldo con plazo expirado')}
        />
        <StatCard
          icon="clock" tone="sec"
          label={t('cxc.critico60Dias', 'Crítico (+60 días)')}
          valueColor={aging.criticalCount > 0 ? 'var(--danger)' : undefined}
          value={aging.criticalCount}
          foot={t('cxc.documentosEnRiesgo', 'Documentos en riesgo')}
        />
        <StatCard
          icon="cash" tone="err"
          label={t('cxc.cobrado', 'Cobrado')}
          valueColor={'var(--success)'}
          value={Q(cobrado)}
          foot={t('cxc.abonosRegistrados', 'Abonos registrados')}
        />
        {/* Los anticipos NO se restan del total: uno es lo que te deben, el otro
            dinero del cliente que tienes. Netearlos en un solo número escondería
            las dos cosas. `netReceivable` es la diferencia y cuadra con el saldo
            de Clientes; se muestra al pie para que se vea de dónde sale. */}
        <StatCard
          icon="card" tone="sec"
          label={t('cxc.saldosAFavor', 'Anticipos y saldos a favor')}
          value={Q(aging.unapplied)}
          foot={<>{t('cxc.netoPorCobrar', 'Neto por cobrar')} {Q(aging.netReceivable)}</>}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        {[['aging', t('cxc.antiguedadPorCliente', 'Antigüedad por cliente')], ['invoices', t('cxc.documentos', 'Documentos')], ['payments', t('cxc.cobrosRegistrados', 'Cobros registrados')]].map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
        <SlideIndicator />
      </div>

      {tab === 'aging' && (
        <>
          <div className="aging-buckets" data-tour="cxc-aging">
            {BUCKET_ORDER.map((b) => (
              <StatCard key={b} icon={BUCKET_ICON[b]} label={BUCKET_LABEL[b]}
                value={Q(summary[b]?.total || 0)} foot={t('cxc.doc', '{{valor}} doc.', { valor: summary[b]?.count || 0 })} />
            ))}
          </div>

          <DataTable
            rowKey={(row) => row.clientId}
            rows={clientAging}
            empty={t('cxc.noBalances', 'Sin saldos por cobrar')}
            emptyIcon="card"
            columns={[
              { key: 'clientName', header: t('common.client', 'Cliente'), card: 'title', render: (row) => <span style={{ fontWeight: 500 }}>{row.clientName}</span> },
              ...BUCKET_ORDER.map((b) => ({
                key: b, header: BUCKET_LABEL[b], align: 'right',
                render: (row) => (row.buckets?.[b]
                  ? <span style={{ color: b === 'current' ? 'inherit' : `var(--${BUCKET_CLASS[b]})`, fontWeight: b !== 'current' ? 600 : 400 }}>{Q(row.buckets[b])}</span>
                  : <span className="muted">—</span>),
              })),
              { key: 'total', header: t('common.total', 'Total'), align: 'right', card: 'amount',
                render: (row) => (
                  <>
                    <span style={{ fontWeight: 500 }}>{Q(row.total)}</span>
                    {/* Sin esto la fila no suma: el total ya trae restado lo que el cliente tiene a favor. */}
                    {Number(row.unapplied) > 0 && Object.keys(row.buckets || {}).length > 0 && (
                      <div className="body-small muted">{t('cxc.menosAFavor', '−{{monto}} a favor', { monto: Q(row.unapplied) })}</div>
                    )}
                  </>
                ) },
            ]}
          />
        </>
      )}

      {tab === 'invoices' && (
        <>
          <div className="filterbar">
            <div className="search-wrap filterbar-grow">
              <Icon name="search" className="icon" size={13} />
              <input className="search-input" placeholder={t('cxc.searchPlaceholder', 'Buscar cliente o documento…')} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          <DataTable data-tour="cxc-documents"
            rowKey={(inv) => inv.saleId}
            rows={filtered}
            empty={t('cxc.sinDocumentos', 'Sin documentos')}
            emptyIcon="receipt"
            columns={[
              { key: 'docNumber', header: t('cxc.documento', 'Documento'), mono: true, card: 'title', sortable: true },
              { key: 'clientName', header: t('common.client', 'Cliente'), card: 'subtitle', sortable: true },
              { key: 'saleDate', header: t('common.date', 'Fecha'), className: 'muted', hideOnTablet: true, sortable: true },
              { key: 'dueDate', header: t('cxc.vencimiento', 'Vencimiento'), sortable: true, hideOnTablet: true,
                render: (inv) => <span style={{ color: inv.daysOverdue > 0 ? 'var(--danger)' : 'inherit' }}>{inv.dueDate}</span> },
              { key: 'amount', header: t('common.amount', 'Monto'), align: 'right', hideOnTablet: true, render: (inv) => Q(inv.amount) },
              { key: 'credited', header: t('cxc.notasCredito', 'Notas de crédito'), align: 'right', hideOnTablet: true, hideOnLaptop: true,
                render: (inv) => (Number(inv.credited) > 0 ? `−${Q(inv.credited)}` : '—') },
              { key: 'outstanding', header: t('common.pending', 'Pendiente'), align: 'right', card: 'amount', sortable: true,
                render: (inv) => <span style={{ fontWeight: 500 }}>{Q(inv.outstanding)}</span> },
              { key: 'bucket', header: t('cxc.antiguedad', 'Antigüedad'), hideOnTablet: true,
                render: (inv) => <span className={`badge-m3 ${BUCKET_CLASS[inv.bucket]}`}>{inv.bucket === 'current' ? t('cxc.alDia', 'Al día') : t('cxc.dias', '{{bucket}} días', { bucket: inv.bucket })}</span> },
              { key: 'status', header: t('common.status', 'Estado'), card: 'badge',
                render: (inv) => { const st = invStatus(inv); return <StatusBadge tone={STATUS_CLASS[st]}>{STATUS_LABEL[st]}</StatusBadge>; } },
            ]}
            actions={(inv) => <Button size="sm" onClick={() => setPayModal(inv)}>{t('cxc.cobrar', 'Cobrar')}</Button>}
          />
        </>
      )}

      {tab === 'payments' && (
        <DataTable data-tour="cxc-payments"
          rowKey={(p) => p.id}
          rows={payments}
          empty={t('cxc.noPayments', 'Sin cobros registrados')}
          emptyIcon="cash"
          columns={[
            { key: 'receiptNumber', header: t('cxc.receipt', 'Recibo'), mono: true, card: 'title', render: (p) => p.receiptNumber || '—' },
            { key: 'clientName', header: t('common.client', 'Cliente'), card: 'subtitle', render: (p) => p.clientName || p.clientId },
            { key: 'paymentDate', header: t('common.date', 'Fecha'), mono: true, render: (p) => p.paymentDate || p.date },
            { key: 'method', header: t('cxc.metodo', 'Método'), card: 'badge', render: (p) => <span className="badge-m3">{etiquetaMetodoPago(p.method || p.paymentMethod, t)}</span> },
            { key: 'reference', header: t('common.reference', 'Referencia'), className: 'muted', hideOnTablet: true, render: (p) => p.reference || '—' },
            { key: 'amount', header: t('common.amount', 'Monto'), align: 'right', card: 'amount',
              render: (p) => <span style={{ fontWeight: 500 }}>{Q(p.amount)}</span> },
          ]}
          actions={(p) => (<>
            {/* El reloj distingue el recibo ya entregado del que nunca se
                imprimió: reimprimir se permite, pero conviene saberlo. */}
            {p.receiptPrintedAt && (
              <Icon name="clock" size={14} title={t('cxc.printedAt', 'Ya impreso')}
                style={{ opacity: .45, marginRight: 4, alignSelf: 'center' }} />
            )}
            <Button variant="icon" icon="print" title={t('cxc.printReceipt', 'Imprimir recibo')} onClick={() => printReceipt(p)} />
          </>)}
        />
      )}

      {payModal && (
        <ReceivablePaymentDialog
          cliente={{ id: payModal.clientId, name: payModal.clientName }}
          documento={{ saleId: payModal.saleId, docNumber: payModal.docNumber }}
          pendiente={payModal.outstanding} pushToast={pushToast}
          onDone={() => { setPayModal(null); reloadAging(); reloadPayments(); }}
          onClose={() => setPayModal(null)}
        />
      )}
    </div>
  );
}
