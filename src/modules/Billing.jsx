// Stackline — Facturación (ventas y FEL · SAT unificados)
//
// Antes eran dos pantallas sobre lo mismo: Facturación veía la venta y FEL ·
// SAT su documento fiscal, cada una con media información y con «anular» y
// «libro de ventas» repetidos (y sin funcionar). Aquí cada venta trae su flag
// FEL; al abrirla se ve la venta, su ticket y su DTE juntos, con todas las
// acciones: reimprimir, PDF, correo, certificar, registrar la entrega y anular
// de punta a punta (DTE, partida, inventario y caja).
//
// Las pestañas de FEL que no son de una venta (anulaciones, libro de ventas y
// certificador) viven aquí también; sin el módulo FEL en el plan se ocultan.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import HistorialParcial from '../components/HistorialParcial.jsx';
import FelFlag from '../components/FelFlag.jsx';
import SaleFelCard from '../components/SaleFelCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  SaleTicketActions, SaleTicketPaper, TicketPlaceholder, printSaleTicketById, useSaleTicket,
} from '../components/SaleTicket.jsx';
import { deliverSale, listSales, voidSale } from '../api/pos.js';
import { getFelSettings, listFelDocuments } from '../api/fel.js';
import { listSettings } from '../api/wave2.js';
import { primeras, todasLasPaginas } from '../api/pages.js';
import { TRAMO } from '../hooks/useHistorial.js';
import { razonSocial } from '../lib/encabezado.js';
import { nombreDelRegimen } from '../lib/regimen.js';
import { screenEnabled } from '../lib/modules.js';
import { hojaDe, nombreTipo } from '../lib/saleTicket.js';
import {
  certificadosEl, diaDte, fechaCorta, filtrarVentas, indicadores, bloqueLibro, libroDeVentas, mesesConDte, unirVentasYFel,
} from '../lib/billing.js';
import { estadoDe } from '../lib/estados.js';
import { mesEscrito } from '../lib/encabezado.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const filas = (r) => (Array.isArray(r) ? r : r?.content || []);
const fechaLarga = (iso) => (iso ? new Date(iso).toLocaleString('es-GT') : '—');

/** Ventas, sus DTE y la configuración FEL. Sin el módulo FEL no pide /api/fel (respondería 403). */
function useBillingData(felEnabled) {
  const [state, setState] = useState({ sales: [], totalSales: 0, felDocs: [], settings: {}, certificador: null, loading: true, error: null });
  const [tope, setTope] = useState(TRAMO);
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const [sales, felDocs, settings, certificador] = await Promise.all([
        primeras(listSales, tope),
        // Los DTE van completos: de ellos sale el libro de ventas, y una venta sin el suyo se vería «Sin FEL».
        felEnabled ? todasLasPaginas(listFelDocuments) : Promise.resolve([]),
        listSettings().catch(() => []),
        // El certificador lo asigna la consola de Stackline: aquí solo se muestra.
        felEnabled ? getFelSettings().catch(() => null) : Promise.resolve(null),
      ]);
      setState({
        sales: sales.items,
        totalSales: sales.total,
        felDocs,
        settings: Object.fromEntries(filas(settings).map((r) => [r.settingKey, r.settingValue])),
        certificador,
        loading: false,
        error: null,
      });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, [felEnabled, tope]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload, cargarMas: () => setTope((n) => n + TRAMO) };
}

/** Estado del documento: anulado, nota de crédito, o venta pagada o al crédito. */
function EstadoVenta({ row }) {
  const { t } = useTranslation();
  if (row.cancelled) return <StatusBadge tone="danger">{t('billing.status.void', 'Anulada')}</StatusBadge>;
  if (row.nota) return <StatusBadge tone="info" title={t('billing.status.creditNote', 'Nota de crédito')}>{t('billing.status.creditNoteShort', 'N. crédito')}</StatusBadge>;
  if (row.credit) return <StatusBadge tone="warning">{t('billing.status.credit', 'Crédito')}</StatusBadge>;
  return <StatusBadge tone="success">{t('billing.status.paid', 'Pagada')}</StatusBadge>;
}

/**
 * Confirmar la anulación: dice qué va a pasar y pide el motivo. Anular deshace
 * el DTE, la partida, el inventario y la caja; no es un cambio de estado.
 */
function VoidSaleDialog({ row, pushToast, onClose, onVoided }) {
  const { t } = useTranslation();
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const valido = motivo.trim().length >= 5;
  const titulo = row.nota ? t('billing.void.titleNote', 'Anular nota de crédito') : t('billing.void.title', 'Anular venta');

  const anular = async (e) => {
    e?.preventDefault();
    if (!valido || enviando) return;
    setEnviando(true);
    try {
      await voidSale(row.saleId, motivo.trim());
      pushToast?.(row.nota
        ? t('billing.void.doneNote', 'Nota de crédito {{doc}} anulada', { doc: row.id })
        : t('billing.void.done', 'Venta {{doc}} anulada', { doc: row.id }), 'success');
      onVoided?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
      setEnviando(false);
    }
  };

  useTourScreen({
    conMotivo: valido,
    escribirMotivo: () => setMotivo(t('tour.billing.sampleReason', 'El cliente desistió de la compra')),
    confirmarAnular: anular,
  });

  return (
    <div className="modal-overlay" onClick={() => !enviando && onClose()}>
      <form className="modal void-dialog" role="dialog" aria-modal="true"
        aria-label={titulo} onClick={(e) => e.stopPropagation()} onSubmit={anular}>
        <div className="modal-head">
          <h3>{titulo} {row.id}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body">
          <p className="void-lead">{row.nota
            ? t('billing.void.leadNote', 'Anular deshace la devolución en todo el sistema:')
            : t('billing.void.lead', 'Anular deshace la venta en todo el sistema:')}</p>
          <ul className="void-effects">
            {row.felState === 'certified' && <li>{t('billing.void.effectFel', 'Se anula su DTE ante la SAT.')}{' '}
              {row.fel.mode && row.fel.mode !== 'simulado' && t('billing.void.effectFelFirst', 'Va primero: si la SAT no lo permite, no se anula nada.')}</li>}
            {row.felState === 'rejected' && <li>{t('billing.void.effectFelDiscard', 'Su factura no llegó a emitirse: ya no se envía.')}</li>}
            {row.nota ? (
              <>
                <li>{t('billing.void.effectPostingNote', 'Se registra la contrapartida de su partida contable.')}</li>
                <li>{t('billing.void.effectStockNote', 'Lo devuelto vuelve a salir del inventario.')}</li>
                {!row.credit && <li>{t('billing.void.effectCashNote', 'Si su turno de caja sigue abierto, el dinero vuelve a contar en él.')}</li>}
                <li>{t('billing.void.effectReportsNote', 'La venta vuelve a contar completa en reportes y en el saldo del cliente.')}</li>
              </>
            ) : (
              <>
                <li>{t('billing.void.effectPosting', 'Se registra la contrapartida de su partida contable; la partida de la venta se conserva.')}</li>
                <li>{t('billing.void.effectStock', 'Lo vendido vuelve al inventario.')}</li>
                {!row.credit && <li>{t('billing.void.effectCash', 'Si su turno de caja sigue abierto, sale de sus totales.')}</li>}
                <li>{t('billing.void.effectReports', 'Deja de contar en reportes, tablero y saldo del cliente.')}</li>
              </>
            )}
          </ul>
          <div data-tour="billing-reason">
            <label className="field-label" htmlFor="void-reason">{t('billing.void.reason', 'Motivo de la anulación')} *</label>
            <textarea id="void-reason" className="field-input" rows={3} maxLength={300} autoFocus value={motivo}
              placeholder={t('billing.void.reasonPlaceholder', 'Ej: error en el precio, el cliente desistió…')}
              onChange={(e) => setMotivo(e.target.value)} />
            <div className="cfg-hint">{t('billing.void.reasonHint', 'Al menos 5 caracteres. Queda registrado con tu usuario.')}</div>
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose} disabled={enviando}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" data-tour="billing-confirm" variant="danger" icon="x" disabled={!valido || enviando}>
            {enviando ? t('billing.void.voiding', 'Anulando…') : titulo}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** El detalle de una venta: su ticket, sus datos, su DTE y todas sus acciones. */
function SaleDetail({ row, felEnabled, pushToast, onClose, onChanged }) {
  const { t } = useTranslation();
  const ticket = useSaleTicket(row.saleId);
  const [anular, setAnular] = useState(false);

  const refrescar = async () => { await onChanged?.(); ticket.reload(); };

  useTourScreen({ anulando: anular, pedirAnular: () => setAnular(true), cerrarAnular: () => setAnular(false) });

  // Entrega del impreso original. Se pregunta quién lo recibe porque casi
  // nunca es el cliente en persona —va un mensajero, o alguien de compras—
  // y esa es justo la constancia que sirve si después lo reclaman.
  const entregar = async () => {
    const who = window.prompt(t('billing.deliverPrompt', '¿Quién recibe el original? (opcional)'), '');
    if (who === null) return;
    try {
      await deliverSale(row.saleId, who);
      pushToast?.(t('billing.delivered', 'Entrega registrada'), 'success');
      await refrescar();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    }
  };

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <div className={`drawer billing-drawer${hojaDe(ticket.paper) ? ' is-sheet' : ''}`} role="dialog" aria-label={`${nombreTipo(row.docType)} ${row.id}`}>
        <div className="drawer-head">
          <div>
            <div className="code muted">{nombreTipo(row.docType)}</div>
            <h3 className="billing-drawer-title">{row.id}</h3>
            <div className="row gap-6 billing-drawer-flags"><EstadoVenta row={row} />{felEnabled && <FelFlag row={row} />}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="drawer-body billing-detail">
          {ticket.ticket
            ? <SaleTicketPaper html={ticket.html} paper={ticket.paper} />
            : <TicketPlaceholder error={ticket.error} loading={ticket.loading} onRetry={ticket.reload} />}
          <div className="billing-side">
            <div className="card">
              <div className="card-head"><h3>{row.nota ? t('billing.status.creditNote', 'Nota de crédito') : t('billing.saleInfo', 'Venta')}</h3></div>
              <div className="card-body kv-grid billing-kv">
                <div className="muted">{t('common.date', 'Fecha')}</div><div>{fechaLarga(row.saleDate)}</div>
                <div className="muted">{t('common.client', 'Cliente')}</div><div>{row.client}</div>
                <div className="muted">NIT</div><div className="code">{row.nit}</div>
                <div className="muted">{t('billing.headers.branch', 'Sucursal')}</div><div>{row.branch}</div>
                <div className="muted">{t('billing.headers.payment', 'Pago')}</div><div>{etiquetaMetodoPago(row.pay, t)}</div>
                <div className="muted">{t('common.total', 'Total')}</div><div className="nm">{Q(row.total)}</div>
                {row.interno && (
                  <>
                    <div className="muted">{t('billing.internalNumber', 'Correlativo interno')}</div><div className="code">{row.interno}</div>
                  </>
                )}
                {row.credit && !row.nota && (
                  <>
                    <div className="muted">{t('billing.delivery', 'Original')}</div>
                    <div>{row.deliveredAt
                      ? `${t('billing.deliveredOn', 'Entregado')} ${fechaLarga(row.deliveredAt)}${row.deliveredTo ? ` · ${row.deliveredTo}` : ''}`
                      : t('billing.held', 'Retenido: aún no se entrega')}</div>
                  </>
                )}
                {row.cancelled && (
                  <>
                    <div className="muted">{t('billing.voidedAt', 'Anulada')}</div><div>{fechaLarga(row.voidedAt)}</div>
                    <div className="muted">{t('billing.voidReason', 'Motivo')}</div><div>{row.voidReason || '—'}</div>
                  </>
                )}
              </div>
            </div>

            {felEnabled && <SaleFelCard row={row} pushToast={pushToast} onChanged={refrescar} />}

            {/* Las mismas acciones del ticket que al terminar la venta en el POS. */}
            <div data-tour="billing-ticket">
              <SaleTicketActions saleId={row.saleId} ticket={ticket.ticket} html={ticket.html} pushToast={pushToast} variant="inline" />
            </div>
            {row.credit && !row.nota && !row.deliveredAt && !row.cancelled && (
              <Button icon="check" onClick={entregar}>{t('billing.deliver', 'Registrar entrega del original')}</Button>
            )}
            {!row.cancelled && (
              <Button icon="x" variant="danger" data-tour="billing-void" onClick={() => setAnular(true)}>
                {row.nota ? t('billing.void.titleNote', 'Anular nota de crédito') : t('billing.void.title', 'Anular venta')}
              </Button>
            )}
          </div>
        </div>
      </div>
      {anular && (
        <VoidSaleDialog row={row} pushToast={pushToast} onClose={() => setAnular(false)}
          onVoided={async () => { setAnular(false); await refrescar(); }} />
      )}
    </>
  );
}

const SIN_FILTROS = { search: '', estado: 'all', fel: 'all', pago: 'all', sucursal: '' };

function BillingModule({ pushToast }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const felEnabled = screenEnabled('fel');
  const datos = useBillingData(felEnabled);
  const [tab, setTab] = useState('ventas');
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const [seleccion, setSeleccion] = useState(null);   // saleId del detalle abierto
  const [mes, setMes] = useState(null);

  // Sin el dato (un ERP anterior) es lo de siempre: simulado.
  const modo = datos.certificador?.mode || 'simulado';
  const ventas = useMemo(() => unirVentasYFel(datos.sales, datos.felDocs, modo), [datos.sales, datos.felDocs, modo]);
  const visibles = useMemo(() => filtrarVentas(ventas, filtros), [ventas, filtros]);
  const kpi = useMemo(() => indicadores(ventas), [ventas]);
  const anuladas = useMemo(() => ventas.filter((r) => r.cancelled), [ventas]);
  const sucursales = useMemo(() => [...new Set(ventas.map((r) => r.branch).filter((b) => b && b !== '—'))].sort(), [ventas]);
  const meses = useMemo(() => mesesConDte(datos.felDocs), [datos.felDocs]);
  const mesLibro = mes || meses[0] || null;
  const libro = useMemo(() => libroDeVentas(datos.felDocs, mesLibro), [datos.felDocs, mesLibro]);
  // La fila del detalle sale de los datos: se actualiza sola al anular o certificar.
  const abierta = ventas.find((r) => r.saleId === seleccion) || null;
  const set = (k, v) => setFiltros((f) => ({ ...f, [k]: v }));

  // Para el recorrido guiado (tours/billing.js); el detalle y su anulación publican lo suyo.
  useTourScreen({
    busy: seleccion != null,
    conFel: felEnabled,
    conDetalle: abierta != null,
    mostrarVentas: () => { if (!visibles.length) setFiltros(SIN_FILTROS); },
    abrirVenta: () => setSeleccion((visibles[0] ?? ventas[0])?.saleId ?? null),
    cerrarVenta: () => setSeleccion(null),
    verLibro: () => { setSeleccion(null); setTab('libro'); },
  });

  const columns = [
    { key: 'id', header: t('billing.headers.invoice', 'Documento'), sortable: true, mono: true, card: 'title',
      render: (r) => (
        <>
          <span className="billing-doc">{r.id}</span>
          {r.interno && <span className="sku billing-internal">{r.interno}</span>}
          {/* Solo importa en las de crédito: una de contado se entrega en el mostrador. */}
          {r.credit && !r.nota && !r.deliveredAt && !r.cancelled && (
            <span className="badge-m3 accent billing-held" title={t('billing.heldHint', 'El original no se ha entregado al cliente')}>
              {t('billing.heldShort', 'retenida')}
            </span>
          )}
        </>
      ) },
    { key: 'date', header: t('billing.headers.dateTime', 'Fecha y hora'), sortable: true, mono: true },
    { key: 'client', header: t('billing.headers.clientNit', 'Cliente · NIT'), sortable: true, card: 'subtitle',
      render: (r) => (
        <div className="cell-stack">
          <span className="nm">{r.client}</span>
          <span className="sku">NIT {r.nit}</span>
        </div>
      ) },
    { key: 'branch', header: t('billing.headers.branch', 'Sucursal'), sortable: true, hideOnTablet: true, hideOnLaptop: true },
    { key: 'pay', header: t('billing.headers.payment', 'Pago'), sortable: true, hideOnTablet: true,
      render: (r) => <span className="badge-m3">{etiquetaMetodoPago(r.pay, t)}</span> },
    { key: 'total', header: t('billing.headers.total', 'Total'), align: 'right', sortable: true, card: 'amount',
      render: (r) => <span className={r.cancelled ? 'billing-void-amount' : r.nota ? 'nm nc-amount' : 'nm'}>{Q(r.total)}</span> },
    { key: 'status', header: t('billing.headers.status', 'Estado'), sortable: true, card: 'badge',
      sortValue: (r) => (r.cancelled ? 3 : r.nota ? 2 : r.credit ? 1 : 0), render: (r) => <EstadoVenta row={r} /> },
    ...(felEnabled ? [{ key: 'felState', header: 'FEL', sortable: true, render: (r) => <FelFlag row={r} /> }] : []),
  ];

  const anuladasColumns = [
    { key: 'id', header: t('billing.headers.invoice', 'Documento'), mono: true, card: 'title', sortable: true },
    { key: 'voidedAt', header: t('billing.voidedAt', 'Anulada'), mono: true, sortable: true, render: (r) => fechaCorta(r.voidedAt) || '—' },
    { key: 'client', header: t('common.client', 'Cliente'), card: 'subtitle', sortable: true },
    { key: 'total', header: t('common.total', 'Total'), align: 'right', card: 'amount', sortable: true,
      render: (r) => <span className="billing-void-amount">{Q(r.total)}</span> },
    { key: 'voidReason', header: t('billing.voidReason', 'Motivo'), className: 'muted', render: (r) => r.voidReason || '—' },
    ...(felEnabled ? [{ key: 'felState', header: 'FEL', render: (r) => <FelFlag row={r} /> }] : []),
  ];

  const libroColumns = [
    { key: 'no', header: 'No.', mono: true, width: 64, card: 'hide', hideOnTablet: true, render: (_d, i) => String(i + 1).padStart(3, '0') },
    { key: 'issuedAt', header: t('common.date', 'Fecha'), mono: true, render: (d) => diaDte(d) },
    { key: 'number', header: t('billing.book.seriesNumber', 'Serie-Número'), mono: true, card: 'title', render: (d) => `${d.series}-${d.number}` },
    { key: 'dteType', header: t('common.type', 'Tipo'), mono: true, card: 'badge', render: (d) => d.dteType || 'FACT' },
    { key: 'uuid', header: 'UUID', mono: true, card: 'hide', hideOnTablet: true, render: (d) => (d.uuid ? `${d.uuid.slice(0, 8)}…` : '—') },
    { key: 'receptorNit', header: t('billing.book.nit', 'NIT receptor'), mono: true, hideOnTablet: true },
    { key: 'receptorName', header: t('billing.receptor', 'Receptor'), card: 'subtitle' },
    { key: 'taxableAmount', header: t('billing.book.taxable', 'Afecto'), align: 'right', render: (d) => Q(d.taxableAmount) },
    { key: 'tax', header: 'IVA', align: 'right', render: (d) => Q(d.tax) },
    { key: 'total', header: t('common.total', 'Total'), align: 'right', card: 'amount', render: (d) => Q(d.total) },
  ];

  const ajustes = datos.settings;
  const certificadosHoy = certificadosEl(datos.felDocs);
  const plazo = ajustes['fel.annul_max_hours'];

  const tabs = [
    { id: 'ventas', label: t('billing.tabs.sales', 'Ventas'), count: ventas.length },
    { id: 'anulaciones', label: t('billing.tabs.voids', 'Anulaciones'), count: anuladas.length },
    ...(felEnabled ? [
      { id: 'libro', label: t('billing.tabs.book', 'Libro de ventas') },
      { id: 'certificador', label: t('billing.tabs.certifier', 'Certificador y emisor') },
    ] : []),
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('billing.title', 'Facturación')}</h1>
          <div className="page-subtitle">
            {t('billing.subtitle', 'Ventas, su documento FEL y sus acciones en un solo lugar')}
          </div>
        </div>
      </div>

      <div className="stat-grid" data-tour="billing-figures">
        <StatCard icon="cash" label={t('billing.kpis.invoiced', 'Facturado')} value={Q(kpi.facturado)}
          foot={<>{t('common.iva', 'IVA')} {Q(kpi.iva)}</>} />
        <StatCard icon="receipt" label={t('billing.kpis.sales', 'Ventas vigentes')} value={kpi.vigentes}
          foot={<>{kpi.total} {t('billing.kpis.inTotal', 'en total')}{kpi.notas > 0 && <> · {t('billing.kpis.creditNotes', 'notas de crédito: {{n}}', { n: kpi.notas })}</>}</>} />
        {felEnabled && (
          <StatCard icon="shield" label={t('billing.kpis.withFel', 'Con FEL')} value={`${kpi.conFel}/${kpi.documentos}`}
            foot={kpi.porCertificar > 0
              ? <button type="button" className="kpi-link" onClick={() => { setTab('ventas'); setFiltros({ ...SIN_FILTROS, fel: 'por' }); }}>
                  {kpi.rechazadas > 0 ? t('billing.kpis.rejected', 'rechazadas: {{n}}', { n: kpi.rechazadas }) : t('billing.kpis.toCertify', 'por certificar: {{n}}', { n: kpi.porCertificar })}
                </button>
              : kpi.sinFel > 0 ? <>{kpi.sinFel} {t('billing.kpis.withoutFel', 'sin DTE')}</> : t('billing.kpis.allFel', 'Todas certificadas')} />
        )}
        <StatCard icon="return" label={t('billing.kpis.voided', 'Anuladas')} value={kpi.anuladas}
          valueColor={kpi.anuladas ? 'var(--danger)' : undefined} foot={Q(kpi.montoAnulado)} />
      </div>

      {datos.error && <div className="cfg-note warn billing-error">{datos.error}</div>}
      <HistorialParcial mostrados={datos.sales.length} total={datos.totalSales} loading={datos.loading} onMas={datos.cargarMas} />

      <div className="tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id}
            className={`tab ${tab === x.id ? 'active' : ''}`} onClick={() => setTab(x.id)}>
            {x.label}{x.count != null && <span className="count">{x.count}</span>}
          </button>
        ))}
        <SlideIndicator />
      </div>

      {tab === 'ventas' && (
        <>
          <div className="filterbar" data-tour="billing-filters">
            <div className="filterbar-search">
              <Icon name="search" size={12} />
              <input className="input" placeholder={t('billing.searchPlaceholder', 'Documento, cliente, NIT o UUID…')}
                value={filtros.search} onChange={(e) => set('search', e.target.value)} />
            </div>
            <Autocomplete value={filtros.sucursal} onChange={(id) => set('sucursal', id || '')}
              options={sucursales.map((b) => ({ id: b, name: b }))}
              placeholder={t('billing.allBranches', 'Todas las sucursales')}
              emptyText={t('common.noBranches', 'Sin sucursales')} aria-label={t('billing.headers.branch', 'Sucursal')} />
            <div className="row gap-6" role="group" aria-label={t('billing.headers.status', 'Estado')}>
              {[['all', t('common.allFem', 'Todas')], ['vigentes', t('billing.filters.current', 'Vigentes')], ['anuladas', t('billing.filters.void', 'Anuladas')]].map(([id, lbl]) => (
                <button key={id} type="button" className={`chip ${filtros.estado === id ? 'active' : ''}`} onClick={() => set('estado', id)}>{lbl}</button>
              ))}
            </div>
            {felEnabled && (
              <div className="row gap-6" role="group" aria-label="FEL">
                {[['all', t('billing.filters.anyFel', 'FEL: todas')], ['con', t('billing.filters.withFel', 'Con FEL')], ['sin', t('billing.filters.withoutFel', 'Sin FEL')],
                  // Solo aparece cuando hay alguna: de lo contrario es un botón que no encuentra nada.
                  ...(kpi.porCertificar > 0 || filtros.fel === 'por' ? [['por', t('billing.filters.toCertify', 'Por certificar')]] : [])].map(([id, lbl]) => (
                  <button key={id} type="button" className={`chip ${filtros.fel === id ? 'active' : ''}`} onClick={() => set('fel', id)}>{lbl}</button>
                ))}
              </div>
            )}
            <div className="row gap-6" role="group" aria-label={t('billing.headers.payment', 'Pago')}>
              {[['all', t('billing.filters.anyPay', 'Pago: todos')], ['efectivo', t('billing.efectivo', 'Efectivo')], ['tarjeta', t('billing.tarjeta', 'Tarjeta')], ['transferencia', t('billing.transferencia', 'Transferencia')], ['credito', t('billing.status.credit', 'Crédito')]].map(([id, lbl]) => (
                <button key={id} type="button" className={`chip ${filtros.pago === id ? 'active' : ''}`} onClick={() => set('pago', id)}>{lbl}</button>
              ))}
            </div>
          </div>

          <DataTable
            data-tour="billing-sales"
            cards="tablet"
            columns={columns}
            rows={visibles}
            rowKey={(r) => r.saleId}
            loading={datos.loading && ventas.length === 0}
            density="compact"
            pageSize={25}
            defaultSort={{ key: 'date', dir: 'desc' }}
            onRowClick={(r) => setSeleccion(r.saleId)}
            onRefresh={datos.reload}
            empty={t('billing.empty', 'Sin ventas que coincidan con los filtros')}
            emptyIcon="receipt"
            totals={{ total: Q(visibles.filter((r) => !r.cancelled).reduce((a, r) => a + r.total, 0)) }}
            actions={(r) => (
              <Button variant="icon" icon="print" title={t('saleTicket.reprint', 'Reimprimir')}
                aria-label={t('saleTicket.reprint', 'Reimprimir')}
                onClick={() => printSaleTicketById(r.saleId, { pushToast, t })} />
            )}
          />
        </>
      )}

      {tab === 'anulaciones' && (
        <>
          <div className="cfg-note info billing-note">
            {plazo
              ? t('billing.void.deadline', 'Plazo configurado para anular: {{h}} horas desde la emisión.', { h: plazo })
              : t('billing.void.noDeadline', 'Sin plazo de anulación configurado. Se define en Configuración → FEL / SAT.')}
            {' '}{t('billing.void.howTo', 'Para anular, abre la venta en la pestaña Ventas.')}
          </div>
          <DataTable
            columns={anuladasColumns}
            rows={anuladas}
            rowKey={(r) => r.saleId}
            loading={datos.loading && ventas.length === 0}
            pageSize={25}
            defaultSort={{ key: 'voidedAt', dir: 'desc' }}
            onRowClick={(r) => setSeleccion(r.saleId)}
            empty={t('billing.void.empty', 'Sin ventas anuladas')}
            emptyIcon="x"
          />
        </>
      )}

      {tab === 'libro' && felEnabled && (
        <>
          <div className="filterbar" data-tour="billing-book">
            <Autocomplete value={mesLibro || ''} onChange={(id) => setMes(id || null)}
              options={meses.map((m) => ({ id: m, name: m }))} allowClear={false}
              placeholder={t('billing.book.month', 'Mes')} emptyText={t('billing.book.noMonths', 'Sin DTE')}
              aria-label={t('billing.book.month', 'Mes')} />
            <span className="muted">{t('billing.book.hint', 'DTE autorizados del mes. Las notas de crédito restan.')}</span>
            <div className="grow" />
            <ExportMenu disabled={libro.length === 0} nombre={`Libro-de-ventas-${mesLibro || 'todo'}`} titulo={t('billing.tabs.book', 'Libro de ventas')}
              filtros={[[t('billing.book.month', 'Mes'), mesEscrito(mesLibro)]]} nota={t('billing.book.hint', 'DTE autorizados del mes. Las notas de crédito restan.')}
              bloques={() => [bloqueLibro(libro, t)]} pushToast={pushToast} />
          </div>
          <DataTable
            columns={libroColumns}
            rows={libro}
            rowKey={(d) => d.id}
            loading={datos.loading && datos.felDocs.length === 0}
            pageSize={50}
            empty={t('billing.book.empty', 'Sin documentos en el período')}
            emptyIcon="chart"
            totals={{
              no: 'TOTALES',
              taxableAmount: Q(libro.reduce((a, d) => a + Number(d.taxableAmount || 0), 0)),
              tax: Q(libro.reduce((a, d) => a + Number(d.tax || 0), 0)),
              total: Q(libro.reduce((a, d) => a + Number(d.total || 0), 0)),
            }}
          />
        </>
      )}

      {tab === 'certificador' && felEnabled && (
        <>
          {modo === 'simulado' && (
            <div className="cfg-note warn billing-note">
              {t('billing.certifier.simulated', 'La certificación y la anulación están en modo simulado: todavía no se envían a la SAT y la autorización la genera el sistema.')}
            </div>
          )}
          {modo === 'pruebas' && (
            <div className="cfg-note warn billing-note">{t('shell.felTestHint', 'Las facturas se certifican en el ambiente de pruebas: no tienen validez fiscal.')}</div>
          )}
          <div className="fel-grid">
            <div className="fel-card">
              <div className="fel-panel-head">
                <div className="fel-panel-title">{t('billing.certifier.title', 'Certificador')}</div>
                <Button icon="settings" size="sm" onClick={() => navigate('/config')}>{t('fel.editInConfig', 'Editar en Configuración')}</Button>
              </div>
              <div className="fel-kv compact">
                {[
                  [t('billing.certifier.provider', 'Proveedor'), datos.certificador
                    && (datos.certificador.providerName || t('billing.certifier.noProvider', 'Sin certificador (simulado)'))],
                  [t('billing.certifier.environment', 'Ambiente'), datos.certificador?.environment && (
                    datos.certificador.environment === 'produccion'
                      ? t('config.fel.production', 'Producción') : t('config.fel.sandbox', 'Pruebas (sandbox)'))],
                  // Certificando de verdad, la serie y el número los pone la SAT en cada factura.
                  ...(modo === 'simulado' ? [
                    [t('billing.certifier.series', 'Serie activa'), ajustes['fel.series']],
                    [t('billing.certifier.resolution', 'Resolución SAT'), ajustes['fel.resolution']],
                  ] : []),
                  [t('billing.certifier.deadline', 'Plazo para anular'), plazo ? `${plazo} h` : t('billing.certifier.noDeadline', 'Sin plazo')],
                ].map(([k, v]) => (
                  <div key={k} className="fel-kv-row"><div className="fel-kv-k">{k}</div><div className="fel-kv-v mono">{v || '—'}</div></div>
                ))}
              </div>
              <div className="body-small muted mt-12">
                {t('billing.certifier.assigned', 'El proveedor y el ambiente los asigna Stackline. Lo demás se edita en Configuración.')}
              </div>
            </div>
            <div className="fel-card">
              <div className="fel-panel-title">{t('billing.certifier.activity', 'Actividad')}</div>
              <div className="fel-mini-grid">
                {[
                  [t('billing.certifier.today', 'Certificados hoy'), certificadosHoy, 'ok'],
                  [t('billing.certifier.voided', 'DTE anulados'), datos.felDocs.filter((d) => d.annulledAt || d.status === 'anulado').length, 'err'],
                  modo === 'simulado' ? [t('billing.certifier.pending', 'Ventas sin DTE'), kpi.sinFel, '']
                    : [t('billing.filters.toCertify', 'Por certificar'), kpi.porCertificar, kpi.rechazadas ? 'err' : ''],
                  [t('billing.certifier.total', 'DTE en total'), datos.felDocs.length, ''],
                ].map(([k, v, tone]) => (
                  <div key={k} className="fel-mini"><div className="k">{k}</div><div className={`v ${tone}`}>{v}</div></div>
                ))}
              </div>
              {datos.felDocs.slice(0, 8).map((d) => (
                <div key={d.id} className="fel-log-row">
                  <StatusBadge tone={estadoDe('dte', d.status, t).tone || 'danger'}>{estadoDe('dte', d.status, t).label}</StatusBadge>
                  <div className="fel-log-main">
                    <div className="fel-log-ref">{d.number ? `${d.series}-${d.number}` : t('billing.fel.noNumber', 'Sin número')} · {d.dteType}</div>
                    <div className="fel-log-ts">{fechaCorta(d.certifiedAt || d.issuedAt)}</div>
                  </div>
                  <div className="fel-log-amt">{Q(d.total)}</div>
                </div>
              ))}
            </div>
            <div className="fel-card span-all">
              <div className="fel-panel-title">{t('billing.certifier.issuer', 'Datos del emisor (SAT)')}</div>
              <div className="fel-kv cols">
                {(datos.certificador?.issuerNit ? [
                  // Con lo que de verdad salen las facturas: lo configura Stackline.
                  ['NIT', datos.certificador.issuerNit],
                  [t('billing.certifier.issuerName', 'Nombre ante la SAT'), datos.certificador.issuerName],
                  [t('billing.certifier.establishment', 'Establecimiento'), datos.certificador.establishment],
                  [t('billing.certifier.phrases', 'Frases de la factura'), datos.certificador.phrases],
                ] : [
                  ['NIT', ajustes['company.nit']],
                  [t('billing.certifier.name', 'Empresa'), razonSocial(ajustes)],
                  [t('billing.certifier.address', 'Dirección fiscal'), ajustes['company.address']],
                  [t('billing.certifier.regime', 'Régimen fiscal'), nombreDelRegimen(ajustes['tax.regime'])],
                  [t('billing.certifier.category', 'Categoría SAT'), ajustes['fel.sat_category']],
                  [t('billing.certifier.establishment', 'Establecimiento'), ajustes['fel.establishment']],
                ]).map(([k, v]) => (
                  <div key={k} className="fel-kv-row"><div className="fel-kv-k">{k}</div><div className="fel-kv-v">{v || '—'}</div></div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {abierta && (
        <SaleDetail row={abierta} felEnabled={felEnabled} pushToast={pushToast}
          onClose={() => setSeleccion(null)} onChanged={datos.reload} />
      )}
    </div>
  );
}

export default BillingModule;
