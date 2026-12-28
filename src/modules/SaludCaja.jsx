// Stackline Salud — Caja de la clínica (fase 2b de insumos clínicos).
//
// A la izquierda, las citas atendidas que faltan por cobrar (lo atrasado
// arriba). Se marcan una o varias —la mamá con tres hijos— y a la derecha
// sale la cuenta: la consulta (o el paquete que la cubre), los insumos que el
// médico registró en cada cita y los servicios extra que se agreguen aquí. Se
// factura por defecto al responsable de pago y se puede cambiar. La factura
// sale en el turno de caja de quien cobra; si no lo tiene abierto, lo abre
// aquí mismo. Lo puede usar el médico o la recepción: lo decide el permiso
// `salud_billing`, no la pantalla.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/Button.jsx';
import Switch from '../components/Switch.jsx';
import Icon from '../components/Icon.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import DataTable from '../components/DataTable.jsx';
import DatePicker from '../components/DatePicker.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { OpenModal } from './CashRegister.jsx';
import { chargeCaja, getCajaQueue, listProfessionals, previewCaja } from '../api/salud.js';
import { listClients } from '../api/partners.js';
import { openCashRegister } from '../api/pos.js';
import { sessionUser } from '../api/auth.js';
import { useCashPoints } from '../hooks/useOperations.js';
import { useProductSearch } from '../hooks/useProductSearch.js';
import { addDays, gtDate, gtTime, todayGt } from '../lib/agenda.js';
import { PAYMENT_METHODS, Q } from '../lib/caja.js';
import { hasPerm } from '../lib/patients.js';
import { SUPPLY_STATUS } from '../lib/supplies.js';
import { useUltimoPedido } from '../hooks/useUltimoPedido.js';
import { useTourScreen } from '../tours/TourContext.js';
import {
  MAX_PAYMENTS, addPayment, amountDue, billToKey, blockers, cashDue, change, creditApplicable, creditApplied, grandTotal, initialForm,
  lineTotals, payload, sameFamily,
} from '../lib/cajaClinica.js';

const fecha = (iso) => { const [a, m, d] = gtDate(iso).split('-'); return `${d}/${m}/${a}`; };
const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

/** Servicios extra de una cita: productos sin existencias. */
function Extras({ line, onLine, canEdit }) {
  const { t } = useTranslation();
  const busqueda = useProductSearch([]);
  const extras = line.extras ?? [];
  const set = (i, k, v) => onLine({ ...line, extras: extras.map((e, j) => (j === i ? { ...e, [k]: v } : e)) });
  const agregar = (id) => {
    const p = busqueda.remember(id);
    if (!p) return;
    onLine({ ...line, extras: [...extras, { productId: p.id, name: p.name, quantity: '1', unitPrice: String(p.price ?? 0), priceEdited: false }] });
    busqueda.remember(null);
  };
  return (
    <div className="caja-extras">
      {extras.map((e, i) => (
        <div key={`${e.productId}-${i}`} className="caja-extra-row">
          <span className="ag-grow">{e.name}</span>
          <input type="number" min="0" step="any" className="field-input mono caja-qty" value={e.quantity}
            aria-label={t('cajaClinica.quantity', 'Cantidad')} onChange={(ev) => set(i, 'quantity', ev.target.value)} />
          {canEdit ? (
            <input type="number" min="0" step="0.01" className="field-input mono caja-price" value={e.unitPrice}
              aria-label={t('cajaClinica.unitPrice', 'Precio')}
              onChange={(ev) => onLine({ ...line, extras: extras.map((x, j) => (j === i ? { ...x, unitPrice: ev.target.value, priceEdited: true } : x)) })} />
          ) : <span className="mono caja-price">{Q(e.unitPrice)}</span>}
          <button type="button" className="icon-btn" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
            onClick={() => onLine({ ...line, extras: extras.filter((_, j) => j !== i) })}><Icon name="trash" size={16} /></button>
        </div>
      ))}
      <Autocomplete value="" onChange={agregar} onQueryChange={busqueda.setQuery}
        options={busqueda.candidates.filter((p) => p.tracksStock === false).map((p) => ({ id: p.id, name: `${p.name} · ${Q(p.price)}` }))}
        placeholder={t('cajaClinica.addExtra', 'Agregar servicio extra…')}
        emptyText={t('cajaClinica.extraEmpty', 'Escribe para buscar servicios')}
        aria-label={t('cajaClinica.addExtra', 'Agregar servicio extra…')} />
    </div>
  );
}

/** La cuenta de una cita: consulta o paquete, insumos y extras. */
function AppointmentBlock({ appt, line, onLine, canEdit }) {
  const { t } = useTranslation();
  const totales = lineTotals(appt, line);
  const st = SUPPLY_STATUS[appt.suppliesStatus] || SUPPLY_STATUS.pendiente;
  const paquetes = [
    { id: '', name: appt.price != null
      ? t('cajaClinica.chargeVisit', 'Cobrar la consulta ({{price}})', { price: Q(appt.price) })
      : t('cajaClinica.chargeVisitNoPrice', 'Cobrar la consulta') },
    ...(appt.packages ?? []).map((p) => ({ id: String(p.id), name: t('cajaClinica.usePackage', 'Paquete {{name}} · quedan {{n}}', { name: p.name, n: p.sessionsLeft }) })),
  ];
  return (
    <div className="caja-appt">
      <div className="caja-appt-head">
        <div className="ag-grow">
          <strong>{appt.patientName}</strong>
          <div className="muted body-small">{appt.typeName} · {fecha(appt.startsAt)} {gtTime(appt.startsAt)} · {appt.professionalName}</div>
        </div>
        <span className={`badge-m3 ${appt.suppliesReady ? st.badge : 'danger'}`}>
          <Icon name={appt.suppliesReady ? st.icon : 'alert'} size={14} />{t(`supplies.status.${appt.suppliesStatus}`, st.label)}
        </span>
      </div>
      {!appt.suppliesReady && (
        <p className="caja-warn body-small"><Icon name="alert" size={14} />
          {t('cajaClinica.suppliesPendingHint', 'El médico todavía no registra los insumos de esta cita (o que no se usaron). Se registran en el detalle de la cita, en la agenda.')}
        </p>
      )}

      <div className="caja-line">
        <div className="ag-grow">
          {paquetes.length > 1 ? (
            <Autocomplete value={line.packageId ?? ''} allowClear={false} options={paquetes}
              onChange={(id) => onLine({ ...line, packageId: id == null ? '' : String(id) })}
              aria-label={t('cajaClinica.visit', 'Consulta')} />
          ) : <span>{t('cajaClinica.visit', 'Consulta')}</span>}
        </div>
        <strong className="mono">{line.packageId ? t('cajaClinica.covered', 'Cubierta') : Q(totales.service)}</strong>
      </div>
      {!line.packageId && canEdit && (
        <div className="caja-edit-row">
          <div className="field-group">
            <label className="field-label">{t('cajaClinica.price', 'Precio')}</label>
            <input type="number" min="0" step="0.01" className="field-input mono" placeholder={appt.price != null ? String(appt.price) : '0.00'}
              value={line.price ?? ''} onChange={(e) => onLine({ ...line, price: e.target.value })} />
          </div>
          <div className="field-group">
            <label className="field-label">{t('cajaClinica.discount', 'Descuento')}</label>
            <input type="number" min="0" step="0.01" className="field-input mono" placeholder="0.00"
              value={line.discount ?? ''} onChange={(e) => onLine({ ...line, discount: e.target.value })} />
          </div>
        </div>
      )}

      {(appt.supplies ?? []).map((s) => (
        <div key={s.productId} className="caja-line">
          <div className="ag-grow">
            <div>{s.name}</div>
            <div className="muted body-small">{num(s.quantity)} {s.unit || ''} × {Q(s.unitPrice)}</div>
          </div>
          <span className="mono">{Q(s.total)}</span>
        </div>
      ))}
      {appt.suppliesStatus === 'sin_insumos' && (
        <p className="muted body-small">{t('supplies.noneUsed', 'En esta cita no se usaron insumos.')}</p>
      )}

      <Extras line={line} onLine={onLine} canEdit={canEdit} />

      <div className="caja-subtotal">
        <span className="muted">{t('cajaClinica.subtotal', 'Subtotal de la cita')}</span>
        <strong className="mono">{Q(totales.total)}</strong>
      </div>
    </div>
  );
}

export default function SaludCaja({ pushToast }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const user = sessionUser();
  const hoy = todayGt();
  const [desde, setDesde] = useState(addDays(hoy, -30));
  const [hasta, setHasta] = useState(hoy);
  const [profs, setProfs] = useState([]);
  const [profId, setProfId] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [cola, setCola] = useState({ items: [], loading: true, error: null });
  const [selected, setSelected] = useState(() => (location.state?.appointmentId ? [location.state.appointmentId] : []));
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [showOpen, setShowOpen] = useState(false);
  const [clientes, setClientes] = useState([]);
  const { items: cashPoints, reload: reloadPoints } = useCashPoints();

  // Un médico ve primero «mis citas»; puede quitar el filtro.
  useEffect(() => {
    listProfessionals().then((rows) => {
      const lista = Array.isArray(rows) ? rows.filter((p) => p.configured !== false) : [];
      setProfs(lista);
      if (user?.id && lista.some((p) => String(p.userId) === String(user.id)) && !location.state?.appointmentId) setProfId(user.id);
    }).catch(() => setProfs([]));
    // Al llegar desde la agenda, la cita ya viene elegida; no se vuelve a elegir al recargar.
    if (location.state?.appointmentId) navigate(location.pathname, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const nuevoPedido = useUltimoPedido();
  const cargarCola = useCallback(() => {
    const vale = nuevoPedido();
    setCola((c) => ({ ...c, loading: true }));
    return getCajaQueue({ from: desde, to: hasta, professionalId: profId })
      .then((rows) => vale() && setCola({ items: Array.isArray(rows) ? rows : [], loading: false, error: null }))
      .catch((e) => vale() && setCola({ items: [], loading: false, error: e }));
  }, [desde, hasta, profId, nuevoPedido]);
  useEffect(() => { cargarCola(); }, [cargarCola]);

  // La cuenta de lo elegido.
  const clave = selected.join(',');
  useEffect(() => {
    if (!selected.length) { setAccount(null); setForm(null); return undefined; }
    let vivo = true;
    previewCaja(selected)
      .then((a) => { if (vivo) { setAccount(a); setForm(initialForm(a)); setResult(null); } })
      .catch((err) => { if (vivo) { pushToast?.(err.message, 'danger'); setAccount(null); setForm(null); } });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtrada = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    if (!q) return cola.items;
    return cola.items.filter((c) => `${c.patientName} ${c.recordNumber} ${c.payerName || ''}`.toLowerCase().includes(q));
  }, [cola.items, buscar]);

  const familia = useMemo(() => sameFamily(cola.items, selected), [cola.items, selected]);
  const total = account && form ? grandTotal(account, form) : 0;
  // Lo que paga el saldo a favor y lo que queda por facturar.
  const credito = account && form ? creditApplied(account, form) : 0;
  const aplicable = account && form ? creditApplicable(account, form) : 0;
  const aPagar = account && form ? amountDue(account, form) : 0;
  const frenos = account && form ? blockers(account, form) : [];
  const efectivo = form ? cashDue(form, aPagar) : 0;
  const vuelto = change(efectivo, form?.received);
  const setPago = (i, k, v) => setForm((f) => ({ ...f, payments: f.payments.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));

  const columns = [
    { key: 'startsAt', header: t('cajaClinica.when', 'Cita'), sortable: true, mono: true, card: 'subtitle',
      render: (c) => `${fecha(c.startsAt)} ${gtTime(c.startsAt)}` },
    { key: 'patientName', header: t('cajaClinica.patient', 'Paciente'), sortable: true, card: 'title',
      render: (c) => (
        <div>
          <div>{c.patientName}</div>
          {c.payerName && <div className="muted body-small">{t('cajaClinica.payer', 'Paga: {{name}}', { name: c.payerName })}</div>}
        </div>
      ) },
    { key: 'typeName', header: t('cajaClinica.type', 'Tipo'), hideOnTablet: true, hideOnLaptop: true,
      render: (c) => (
        <div>
          <div>{c.typeName}</div>
          <div className="muted body-small">{c.professionalName}</div>
        </div>
      ) },
    { key: 'suppliesStatus', header: t('supplies.title', 'Insumos usados'), card: 'badge',
      render: (c) => {
        const st = SUPPLY_STATUS[c.suppliesStatus] || SUPPLY_STATUS.pendiente;
        return <StatusBadge tone={c.suppliesReady ? st.badge : 'danger'}>{t(`supplies.status.${c.suppliesStatus}`, st.label)}</StatusBadge>;
      } },
    { key: 'price', header: t('cajaClinica.price', 'Precio'), align: 'right', mono: true, card: 'amount', sortable: true,
      render: (c) => (c.price != null ? Q(c.price) : '—') },
  ];

  const setLine = (id, l) => setForm((f) => ({ ...f, lines: { ...f.lines, [id]: l } }));

  const buscarClientes = useCallback((q) => {
    if (!q || q.trim().length < 2) return;
    listClients({ search: q.trim(), size: 20 })
      .then((r) => setClientes(Array.isArray(r) ? r : (r?.content ?? [])))
      .catch(() => setClientes([]));
  }, []);

  const abrirTurno = async ({ cashPointId, openingAmount }) => {
    try {
      await openCashRegister({ cashPointId, userId: user?.id ?? null, openingAmount });
      setShowOpen(false);
      await reloadPoints();
      pushToast?.(t('cajaClinica.shiftOpened', 'Turno de caja abierto'), 'success');
      setAccount(await previewCaja(selected));
    } catch (err) {
      pushToast?.(err.message, 'danger');
    }
  };

  const facturar = async () => {
    setBusy(true);
    try {
      const r = await chargeCaja(payload(account, form));
      setResult(r);
      setSelected([]);
      pushToast?.(r.saleNumber
        ? t('cajaClinica.invoiced', 'Factura {{number}} emitida', { number: r.saleNumber })
        : t('cajaClinica.chargedNoInvoice', 'Cobro registrado sin factura'), 'success');
      await cargarCola();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Lo que falta para cobrar, si la persona no lo puso.
  const ponerPago = () => {
    const payments = frenos.length ? initialForm(account).payments : form.payments;
    setForm((f) => ({ ...f, payments, received: String(Math.ceil(cashDue({ payments }, aPagar) / 50) * 50) }));
  };
  useTourScreen({
    busy: selected.length > 0 || showOpen,
    puedeFacturar: hasPerm(user?.perms ?? ['*'], 'salud_billing', 'crear'),
    conCuenta: Boolean(account && form),
    conNombre: Boolean(form && (form.billTo !== 'otro' || form.other)),
    conPago: Boolean(form) && !frenos.length && (efectivo <= 0 || vuelto != null),
    listaParaFacturar: !frenos.length,
    marcarCita: () => { if (filtrada[0]) setSelected([filtrada[0].appointmentId]); },
    soltarCitas: () => setSelected([]),
    ponerNombre: () => setForm((f) => ({ ...f, billTo: billToKey(account.billTo), other: null })),
    ponerPago,
    facturarCitas: facturar,
  });

  const mensajeFreno = (b) => ({
    suppliesPending: t('cajaClinica.block.suppliesPending', 'Faltan los insumos de la cita de {{patient}}', { patient: b.patient }),
    noPrice: t('cajaClinica.block.noPrice', '«{{type}}» no tiene precio: indícalo', { type: b.type }),
    discountTooHigh: t('cajaClinica.block.discountTooHigh', 'El descuento de {{patient}} es mayor que el precio', { patient: b.patient }),
    chooseClient: t('cajaClinica.block.chooseClient', 'Elige el cliente al que se factura'),
    paymentsShort: t('cajaClinica.block.paymentsShort', 'Faltan {{amount}} por asignar a una forma de pago', { amount: Q(b.amount) }),
    paymentsOver: t('cajaClinica.block.paymentsOver', 'Las formas de pago pasan el total por {{amount}} (el vuelto no es un pago)', { amount: Q(b.amount) }),
    paymentZero: t('cajaClinica.block.paymentZero', 'Cada forma de pago necesita un monto'),
    cashClosed: t('cajaClinica.block.cashClosed', 'Abre tu turno de caja para facturar'),
    creditTooHigh: t('cajaClinica.block.creditTooHigh', 'Del saldo a favor se pueden aplicar hasta {{amount}}: el de cada paciente paga solo sus citas', { amount: Q(b.amount) }),
    creditNegative: t('cajaClinica.block.creditNegative', 'El saldo a favor que se aplica no puede ser negativo'),
  }[b.key] || b.key);

  const kindLabel = (k) => ({
    responsable: t('cajaClinica.kind.responsable', 'responsable de pago'),
    paciente: t('cajaClinica.kind.paciente', 'paciente'),
    cf: t('cajaClinica.kind.cf', 'consumidor final'),
  }[k] || k);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('cajaClinica.title', 'Caja de la clínica')}</h1>
          <div className="page-subtitle">{t('cajaClinica.subtitle', 'Cobra una o varias citas con una sola factura: consulta, insumos y servicios extra')}</div>
        </div>
      </div>

      <div className="caja-layout">
        <section className="caja-queue">
          <div className="filterbar">
            <div className="field-group">
              <label className="field-label">{t('cajaClinica.from', 'Desde')}</label>
              <DatePicker value={desde} onChange={(v) => setDesde(v || addDays(hoy, -30))} />
            </div>
            <div className="field-group">
              <label className="field-label">{t('cajaClinica.to', 'Hasta')}</label>
              <DatePicker value={hasta} onChange={(v) => setHasta(v || hoy)} />
            </div>
            <div className="field-group caja-prof">
              <label className="field-label">{t('cajaClinica.professional', 'Profesional')}</label>
              <Autocomplete value={profId ?? 'all'} allowClear={false}
                onChange={(id) => setProfId(id == null || id === 'all' ? null : id)}
                options={[{ id: 'all', name: t('cajaClinica.allProfessionals', 'Todos') }, ...profs.map((p) => ({ id: p.userId, name: p.name }))]}
                aria-label={t('cajaClinica.professional', 'Profesional')} />
            </div>
            <div className="field-group caja-search">
              <label className="field-label">{t('cajaClinica.search', 'Paciente')}</label>
              <input className="field-input" value={buscar} placeholder={t('cajaClinica.searchPlaceholder', 'Nombre, expediente o responsable…')}
                onChange={(e) => setBuscar(e.target.value)} />
            </div>
          </div>
          <p className="muted body-small caja-hint" data-tour="cob-hint">
            {t('cajaClinica.queueHint', 'Marca una o varias citas para cobrarlas juntas. Lo atrasado sale primero.')}
            {familia.length > 0 && (
              <Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => setSelected((s) => [...s, ...familia])}>
                {t('cajaClinica.addFamily', 'Juntar {{n}} del mismo paciente o responsable', { n: familia.length })}
              </Button>
            )}
          </p>
          {cola.error ? (
            <div className="card"><p className="muted lots-empty">{t('cajaClinica.queueError', 'No se pudo cargar la cola.')}</p></div>
          ) : (
            <DataTable rowKey={(c) => c.appointmentId} columns={columns} rows={filtrada} loading={cola.loading}
              selectable selected={selected} onSelectedChange={(keys) => setSelected(keys.map(Number))}
              density="compact" cards="tablet" pageSize={25} onRefresh={cargarCola} data-tour="cob-queue"
              empty={t('cajaClinica.queueEmpty', 'No hay citas por cobrar en estas fechas.')} emptyIcon="check" />
          )}
        </section>

        <section className="caja-account card">
          {result ? (
            <div className="caja-result" data-tour="cob-result">
              <Icon name="check" size={28} />
              <h3>{result.saleNumber
                ? t('cajaClinica.resultInvoice', 'Factura {{number}} por {{total}}', { number: result.saleNumber, total: Q(Number(result.total) - Number(result.creditApplied || 0)) })
                : t('cajaClinica.resultNoInvoice', 'Cobro registrado sin factura')}</h3>
              <p className="muted">{t('cajaClinica.resultTo', 'A nombre de {{name}} · {{n}} cita(s)', { name: result.billToName, n: result.charges?.length ?? 0 })}</p>
              {Number(result.creditApplied) > 0 && (
                <p className="muted body-small">{t('cajaClinica.resultCredit', 'Saldo a favor aplicado: {{amount}}', { amount: Q(result.creditApplied) })}</p>
              )}
              {result.payments?.length > 1 && (
                <p className="muted body-small">{t('cajaClinica.paidWith', 'Pagado: {{detail}}', {
                  detail: result.payments.map((p) => `${t(`caja.pay.${p.method}`, p.method)} ${Q(p.amount)}`).join(' · '),
                })}</p>
              )}
              <div className="salud-inline-actions">
                {result.saleNumber && (
                  <Button type="button" variant="ghost" icon="receipt" onClick={() => navigate('/billing')}>{t('cajaClinica.goBilling', 'Ver en Facturación')}</Button>
                )}
                <Button type="button" variant="tonal" onClick={() => setResult(null)}>{t('cajaClinica.next', 'Cobrar otra')}</Button>
              </div>
            </div>
          ) : !account || !form ? (
            <div className="caja-empty muted">
              <Icon name="cash" size={28} />
              <p>{selected.length ? t('common.loading', 'Cargando…') : t('cajaClinica.pick', 'Elige una cita de la cola para ver su cuenta.')}</p>
            </div>
          ) : (
            <div className="salud-stack">
              {!account.cashRegisterOpen && aPagar > 0 && (
                <div className="caja-shift">
                  <Icon name="cash" size={18} />
                  <span className="ag-grow">{t('cajaClinica.shiftClosed', 'No tienes un turno de caja abierto. El dinero de este cobro cuenta en tu arqueo.')}</span>
                  <Button type="button" variant="tonal" onClick={() => setShowOpen(true)}>{t('cajaClinica.openShift', 'Abrir turno')}</Button>
                </div>
              )}

              <div className="salud-stack" data-tour="cob-visit">
                {account.appointments.map((a) => (
                  <AppointmentBlock key={a.appointmentId} appt={a} line={form.lines[a.appointmentId] ?? {}}
                    onLine={(l) => setLine(a.appointmentId, l)} canEdit={account.canEditPrices} />
                ))}
              </div>

              <div className="form-grid">
                <div className="span-2 salud-stack" data-tour="cob-name">
                  <div className="field-group">
                    <label className="field-label">{t('cajaClinica.billTo', 'Facturar a')}</label>
                    <Autocomplete value={form.billTo} allowClear={false}
                      onChange={(id) => setForm((f) => ({ ...f, billTo: id == null ? billToKey(account.billTo) : String(id), other: null }))}
                      options={[
                        ...account.billToOptions.map((b) => ({ id: billToKey(b), name: `${b.name}${b.nit ? ` · NIT ${b.nit}` : ''} (${kindLabel(b.kind)})` })),
                        { id: 'otro', name: t('cajaClinica.otherClient', 'Otro cliente…') },
                      ]}
                      aria-label={t('cajaClinica.billTo', 'Facturar a')} />
                  </div>
                  {form.billTo === 'otro' && (
                    <div className="field-group">
                      <label className="field-label">{t('cajaClinica.client', 'Cliente')}</label>
                      <Autocomplete value={form.other?.id ?? ''} onQueryChange={buscarClientes}
                        onChange={(id) => {
                          const c = clientes.find((x) => String(x.id) === String(id));
                          setForm((f) => ({ ...f, other: c ? { id: c.id, name: c.name } : null }));
                        }}
                        options={clientes.map((c) => ({ id: c.id, name: `${c.name}${c.nit ? ` · NIT ${c.nit}` : ''}` }))}
                        placeholder={t('cajaClinica.clientPlaceholder', 'Buscar por nombre o NIT…')}
                        emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('cajaClinica.client', 'Cliente')} />
                    </div>
                  )}
                </div>
                {account.credits?.length > 0 && total > 0 && (
                  <div className="field-group span-2 caja-credit">
                    <Switch checked={form.useCredit} onChange={(v) => setForm((f) => ({ ...f, useCredit: v, creditAmount: '' }))}>
                      {t('cajaClinica.useCredit', 'Pagar con saldo a favor')}
                    </Switch>
                    <ul className="caja-credit-list body-small muted">
                      {account.credits.map((c) => (
                        <li key={c.patientId}>{t('cajaClinica.creditOf', '{{patient}} tiene {{amount}} a favor', { patient: c.patientName, amount: Q(c.balance) })}</li>
                      ))}
                    </ul>
                    {form.useCredit && (
                      <div className="caja-credit-amount">
                        <label className="field-label" htmlFor="caja-credit-amount">{t('cajaClinica.creditAmount', 'Se aplica')}</label>
                        <input id="caja-credit-amount" type="number" min="0" step="0.01" className="field-input mono caja-price"
                          value={form.creditAmount} placeholder={String(aplicable)}
                          onChange={(e) => setForm((f) => ({ ...f, creditAmount: e.target.value }))} />
                        <span className="body-small muted">{t('cajaClinica.creditMax', 'hasta {{amount}}', { amount: Q(aplicable) })}</span>
                      </div>
                    )}
                  </div>
                )}
                {aPagar > 0 && (
                  <div className="field-group span-2" data-tour="cob-pay">
                    <label className="field-label">{t('cajaClinica.paymentMethod', 'Forma de pago')}</label>
                    <div className="caja-pays">
                      {form.payments.map((p, i) => (
                        <div key={i} className="caja-pay-row">
                          <div className="caja-pay-method">
                            <Autocomplete value={p.method} allowClear={false}
                              onChange={(id) => setPago(i, 'method', id || 'efectivo')}
                              options={PAYMENT_METHODS.map((m) => ({ id: m.id, name: t(`caja.pay.${m.id}`, m.label) }))}
                              aria-label={t('cajaClinica.paymentMethod', 'Forma de pago')} />
                          </div>
                          {form.payments.length > 1 ? (
                            <input type="number" min="0" step="0.01" className="field-input mono caja-price" value={p.amount}
                              aria-label={t('cajaClinica.amount', 'Monto')} onChange={(e) => setPago(i, 'amount', e.target.value)} />
                          ) : <span className="mono caja-pay-amount">{Q(aPagar)}</span>}
                          {p.method !== 'efectivo' && (
                            <input className="field-input caja-pay-ref" maxLength={60} value={p.reference || ''}
                              placeholder={t('cajaClinica.reference', 'Autorización o referencia')}
                              aria-label={t('cajaClinica.reference', 'Autorización o referencia')}
                              onChange={(e) => setPago(i, 'reference', e.target.value)} />
                          )}
                          {form.payments.length > 1 && (
                            <button type="button" className="icon-btn" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
                              onClick={() => setForm((f) => ({ ...f, payments: f.payments.filter((_, j) => j !== i) }))}>
                              <Icon name="trash" size={16} />
                            </button>
                          )}
                        </div>
                      ))}
                      {form.payments.length < MAX_PAYMENTS && (
                        <Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => setForm((f) => addPayment(f, aPagar))}>
                          {form.payments.length === 1 ? t('cajaClinica.splitPayment', 'Dividir el pago') : t('cajaClinica.addPayment', 'Otra forma de pago')}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                {aPagar > 0 && efectivo > 0 && (
                  <>
                    <div className="field-group">
                      <label className="field-label">{t('cajaClinica.received', 'Recibido')}</label>
                      <input type="number" min="0" step="0.01" className="field-input mono" value={form.received}
                        onChange={(e) => setForm((f) => ({ ...f, received: e.target.value }))} />
                    </div>
                    <div className="field-group" data-tour="cob-change">
                      <label className="field-label">{t('cajaClinica.change', 'Vuelto')}</label>
                      <div className="caja-change mono">{vuelto != null ? Q(vuelto) : '—'}</div>
                    </div>
                  </>
                )}
                <div className="field-group span-2">
                  <label className="field-label">{t('cajaClinica.notes', 'Notas')}</label>
                  <input className="field-input" maxLength={300} value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
                </div>
              </div>

              {frenos.length > 0 && (
                <ul className="caja-blockers body-small">
                  {frenos.map((b, i) => <li key={i}><Icon name="alert" size={14} />{mensajeFreno(b)}</li>)}
                </ul>
              )}

              <div className="caja-foot">
                <div>
                  <div className="muted body-small">{t('cajaClinica.total', 'Total')}</div>
                  <div className="caja-total mono">{Q(total)}</div>
                  {credito > 0 && (
                    <div className="body-small muted mono">
                      {t('cajaClinica.creditLine', 'Saldo a favor −{{credit}} · por facturar {{due}}', { credit: Q(credito), due: Q(aPagar) })}
                    </div>
                  )}
                </div>
                <Button type="button" variant="accent" icon="receipt" disabled={busy || frenos.length > 0} onClick={facturar} data-tour="cob-charge">
                  {aPagar > 0
                    ? t('cajaClinica.invoice', 'Facturar {{total}}', { total: Q(aPagar) })
                    : credito > 0
                      ? t('cajaClinica.payWithCredit', 'Cobrar con saldo a favor')
                      : t('cajaClinica.register', 'Registrar cobro')}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      {showOpen && <OpenModal cashPoints={cashPoints} onSave={abrirTurno} onClose={() => setShowOpen(false)} />}
    </div>
  );
}
