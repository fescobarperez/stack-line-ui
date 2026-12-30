// Stackline — Módulo de Cierre de Caja
// Data-driven: /api/cash-registers (open/close). El backend calcula ventas/efectivo/
// tarjeta/diferencia a partir de las ventas de la caja.
import React, { useState, useMemo, useEffect } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import DataTable from '../components/DataTable.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Button from '../components/Button.jsx';
import CashCount from '../components/CashCount.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Switch from '../components/Switch.jsx';
import { useCashRegisters, useCashPoints, usePendingRegisters } from '../hooks/useOperations.js';
import { useBranches } from '../hooks/useMasters.js';
import { openCashRegister, closeCashRegister, getCashRegisterDetail } from '../api/pos.js';
import { listSettings } from '../api/wave2.js';
import { sessionUser } from '../api/auth.js';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { esAnulada } from '../lib/billing.js';
import { conteoGuardado, conteoParaGuardar, denominacionesDe, sumaDelConteo } from '../lib/conteo.js';
import { filtrarCortes } from '../lib/cortes.js';
import { estadoDe } from '../lib/estados.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

function fmt(n) { return `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

function pad(n) { return String(n).padStart(2, '0'); }
function fmtDateTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Backend CashRegister.Response → forma de la UI.
function mapRegister(r, user) {
  // userName ya viene del backend; el fallback cubre turnos sin usuario asignado.
  const cashier = r.userName || (user && user.id === r.userId ? user.name : (r.userId ? i18n.t('cash.usuario', 'Usuario {{userId}}', { userId: r.userId }) : '—'));
  return {
    id: r.id,
    branchId: r.branchId,
    branch: r.branchName || '—',
    cashPoint: r.cashPointCode ? `${r.cashPointCode} — ${r.cashPointName || ''}`.trim() : '—',
    businessDate: r.businessDate || null,
    cashier,
    openedAt: fmtDateTime(r.openedAt) || '',
    // El instante crudo: recalcular desde el texto formateado pierde el día
    // y rompe cualquier turno que cruce la medianoche.
    openedAtISO: r.openedAt || null,
    closedAt: fmtDateTime(r.closedAt),
    openingAmount: Number(r.openingAmount || 0),
    closingAmount: r.closingAmount != null ? Number(r.closingAmount) : null,
    status: r.status,
    salesTotal: Number(r.salesTotal || 0),
    salesCash: Number(r.salesCash || 0),
    salesCard: Number(r.salesCard || 0),
    // Lo vendido al crédito: un dato aparte, no entró dinero. No está en salesTotal.
    salesCredit: Number(r.salesCredit || 0),
    refunds: Number(r.refunds || 0),
    diff: r.difference != null ? Number(r.difference) : null,
    // Los billetes y monedas con que se cerró, si se contó así.
    cashCount: r.cashCount?.length ? r.cashCount : null,
  };
}

// ── Modal: Apertura de caja ──────────────────────────────────────────────────
// Se elige la CAJA, no la sucursal: una sucursal tiene N cajas y cada una la
// ocupa un cajero a la vez. Las tomadas (openSessionId) no se ofrecen.
export function OpenModal({ cashPoints, onSave, onClose }) {
  const { t } = useTranslation();
  const [cashPointId, setCashPointId] = useState('');
  const [openingAmount, setOpening]   = useState('500.00');

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!cashPointId) return;
    onSave({ cashPointId: Number(cashPointId), openingAmount: parseFloat(openingAmount) || 0 });
  };

  const free  = cashPoints.filter(c => c.status === 'active' && !c.openSessionId);
  const taken = cashPoints.filter(c => c.openSessionId);

  useTourScreen({
    conCaja: cashPointId !== '',
    elegirCaja: () => { if (free[0]) setCashPointId(String(free[0].id)); },
    abrirCaja: handleSubmit,
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('cash.open', 'Abrir caja')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" data-tour="cash-fund">
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">{t('cash.cashPoint', 'Caja')} *</label>
              <Autocomplete value={cashPointId} onChange={(id) => setCashPointId(id == null ? '' : String(id))}
                options={free.map((c) => ({ id: c.id, name: `${c.branchName} · ${c.code} — ${c.name}` }))}
                placeholder={t('cash.selectCashPoint', 'Seleccionar caja…')}
                emptyText={t('cash.noCashPoints', 'Sin cajas libres')}
                aria-label={t('cash.cashPoint', 'Caja')} />
              {free.length === 0 && (
                <div className="alert" style={{ marginTop: 8 }}>
                  <Icon name="alert" size={16} />
                  {t('cash.noFreeCashPoint', 'No hay cajas libres en este momento.')}
                </div>
              )}
            </div>
            {taken.length > 0 && (
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label">{t('cash.inUse', 'En uso ahora')}</label>
                {taken.map(c => (
                  <div key={c.id} className="detail-row">
                    <span>{c.branchName} · {c.code}</span>
                    <span className="muted">{c.openUserName || t('cash.otherUser', 'otro usuario')}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="field">
              <label className="field-label">{t('cash.openingAmount', 'Fondo inicial (Q)')}</label>
              <input className="field-input mono" type="number" min="0" step="0.01"
                value={openingAmount} onChange={e => setOpening(e.target.value)} />
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="cash" variant="accent" type="submit" data-tour="cash-start">{t('cash.open', 'Abrir caja')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: Cierre de caja ────────────────────────────────────────────────────
// Los centavos se redondean: 500 + 0.1 − 0.3 en coma flotante deja un residuo
// que pintaba «Sobrante» en un cierre cuadrado.
const centavos = (n) => Math.round(n * 100) / 100 || 0;

/** Lo que debería haber en la gaveta. */
const esperadoDe = (r) => centavos(r.openingAmount + r.salesCash - r.refunds);

/** Lo que se vendió en el turno, por medio de pago, y el efectivo que debería haber. */
function ResumenTurno({ register }) {
  const { t } = useTranslation();
  // Con su signo: una nota de crédito a tarjeta deja negativas las ventas con tarjeta.
  const filas = [
    [t('cash.opening', 'Fondo de apertura'), register.openingAmount],
    [t('cash.salesCash', 'Efectivo en ventas'), register.salesCash],
    [t('cash.salesCard', 'Tarjeta'), register.salesCard, 'accent'],
    // Lo que entró por otro medio (transferencia, cheque, depósito) está en el total y en ninguno de los dos.
    [t('cash.otherMethods', 'Transferencia y otros'), centavos(register.salesTotal - register.salesCash - register.salesCard), 'accent'],
    [t('cash.refunds', 'Devoluciones en efectivo'), -register.refunds, 'danger'],
  ];
  return (
    <div className="cierre-resumen">
      <div className="cierre-titulo">{t('cash.shiftSummary', 'RESUMEN DEL TURNO')}</div>
      {filas.map(([rotulo, monto, tono]) => (
        <div key={rotulo} className="cierre-linea">
          <span>{rotulo}</span>
          <span className={`mono${tono ? ` ${tono}` : ''}`}>{fmt(monto || 0)}</span>
        </div>
      ))}
      <div className="cierre-linea total">
        <span>{t('cash.totalSales', 'Total ventas')}</span>
        <span className="mono">{fmt(register.salesTotal)}</span>
      </div>
      <div className="cierre-linea menor">
        <span>{t('cash.expectedCash', 'Efectivo esperado en caja')}</span>
        <span className="mono">{fmt(esperadoDe(register))}</span>
      </div>
      {Boolean(register.salesCredit) && (
        <div className="turno-credito">
          <span>{t('cash.soldOnCredit', 'Vendido al crédito')}</span>
          <span className="mono">{fmt(register.salesCredit)}</span>
          <small>{t('cash.soldOnCreditHint', 'Aparte: no es dinero en la gaveta ni está en el total.')}</small>
        </div>
      )}
    </div>
  );
}

/** Lo contado menos lo esperado: verde si sobró, rojo si faltó. */
function Diferencia({ valor }) {
  const { t } = useTranslation();
  return (
    <div className={`cierre-diferencia${valor > 0 ? ' sobra' : valor < 0 ? ' falta' : ''}`}>
      <span>{t('cash.difference', 'Diferencia')}</span>
      <span className="mono">{valor >= 0 ? '+' : ''}{fmt(valor)}</span>
    </div>
  );
}

export function CloseModal({ register, denominaciones = denominacionesDe(), onSave, onClose }) {
  const { t } = useTranslation();
  const expectedCash = esperadoDe(register);
  // Si salió más de lo que había, lo esperado es negativo; en la gaveta no puede haber menos de cero.
  const [counted, setCounted] = useState(Math.max(0, expectedCash).toFixed(2));
  // Contar por billete y moneda: el efectivo contado sale de ahí en vez de escribirse.
  const [porDenominacion, setPorDenominacion] = useState(false);
  const [cantidades, setCantidades] = useState({});
  const sinContar = porDenominacion && !Object.values(cantidades).some((c) => c !== '');
  const countedNum = porDenominacion ? sumaDelConteo(denominaciones, cantidades) : parseFloat(counted) || 0;
  const diff = centavos(countedNum - expectedCash);

  const cambiarModo = (activo) => {
    // Al apagarlo queda lo que se contó, para corregirlo a mano sin empezar de nuevo.
    if (!activo && !sinContar) setCounted(countedNum.toFixed(2));
    setPorDenominacion(activo);
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    // Sin contar nada cerraría en cero, y todo el efectivo se iría a Contabilidad como faltante.
    if (sinContar) return;
    onSave({ closingAmount: countedNum, diff, cashCount: porDenominacion ? conteoParaGuardar(denominaciones, cantidades) : undefined });
  };

  useTourScreen({ cerrarCaja: handleSubmit });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal cierre${porDenominacion ? ' cierre--conteo' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('cash.close', 'Cerrar caja')}</h3>
            <div className="muted" style={{ fontSize: 12 }}>{register.branch} · {register.cashPoint} · {register.cashier}</div>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body cierre-body" data-tour="cash-count">
            <ResumenTurno register={register} />

            {/* Enter en el interruptor enviaría el formulario: cerraría la caja sin haber contado. */}
            <Switch className="cierre-modo" checked={porDenominacion} onChange={cambiarModo}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}>
              {t('cash.countSwitch', 'Contar billetes y monedas')}
            </Switch>

            {porDenominacion && (
              <div className="cierre-conteo">
                <CashCount denominaciones={denominaciones} cantidades={cantidades} onChange={setCantidades} />
              </div>
            )}

            <div className="cierre-total">
              {/* Efectivo contado */}
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label" htmlFor="efectivo-contado">{t('cash.countedCash', 'Efectivo contado (Q)')} *</label>
                <input id="efectivo-contado" className="field-input mono" type="number" min="0" step="0.01"
                  value={porDenominacion ? countedNum.toFixed(2) : counted} readOnly={porDenominacion}
                  onChange={e => setCounted(e.target.value)} required autoFocus
                  style={{ fontSize: 22, padding: '10px 12px' }} />
              </div>

              {/* Diferencia */}
              {sinContar ? (
                <div className="cierre-aviso">{t('cash.countHint', 'Escribe cuántos hay de cada uno; aquí se suma solo.')}</div>
              ) : (<>
                <Diferencia valor={diff} />
                {diff !== 0 && (
                  <div className="cierre-nota">
                    {diff > 0
                      ? t('cash.surplus', 'Sobrante: revisa si faltó registrar una venta. Al cerrar entra a Caja en Contabilidad.')
                      : t('cash.shortage', 'Faltante: al cerrar sale de Caja en Contabilidad.')}
                  </div>
                )}
              </>)}
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={sinContar} data-tour="cash-confirm">{t('cash.close', 'Cerrar caja')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Un corte ya hecho: lo vendido, lo contado, si sobró o faltó y, si se contó así, con qué billetes y monedas. */
export function CorteModal({ register, onClose }) {
  const { t } = useTranslation();
  const conteo = register.cashCount && conteoGuardado(register.cashCount);
  const titulo = t('cash.cutTitle', 'Corte de caja');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal cierre corte${conteo ? ' cierre--conteo' : ''}`} role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{titulo}</h3>
            <div className="muted body-small">{register.branch} · {register.cashPoint} · {register.cashier}</div>
            <div className="muted body-small">{t('cash.cutFromTo', 'Del {{desde}} al {{hasta}}', { desde: register.openedAt || '—', hasta: register.closedAt || '—' })}</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body cierre-body">
          <ResumenTurno register={register} />
          {conteo && <div className="cierre-conteo"><CashCount denominaciones={conteo.denominaciones} cantidades={conteo.cantidades} /></div>}
          <div className="cierre-total">
            <div className="cierre-contado">
              <span>{t('cash.countedCashShort', 'Efectivo contado')}</span>
              <span className="mono">{register.closingAmount != null ? fmt(register.closingAmount) : '—'}</span>
            </div>
            {register.diff != null && (<>
              <Diferencia valor={register.diff} />
              <div className="cierre-nota">
                {register.diff > 0 ? t('cash.wasOver', 'Sobró efectivo: se contó más de lo esperado.')
                  : register.diff < 0 ? t('cash.wasShort', 'Faltó efectivo: se contó menos de lo esperado.')
                    : t('cash.wasExact', 'Cuadró: no sobró ni faltó.')}
              </div>
            </>)}
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Detalle de un turno abierto.
 *
 * Lo que un supervisor quiere saber sin ir al POS: cuánto lleva vendido, por
 * qué medio entró, cuánto debería haber en la gaveta si cerrara ahora y qué
 * ventas lo componen.
 */
export function TurnoDrawer({ register, onClose, onCerrar }) {
  const { t } = useTranslation();
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    getCashRegisterDetail(register.id)
      .then((d) => { if (vigente) setDatos(d); })
      .catch(() => { if (vigente) setDatos(null); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [register.id]);

  const r = datos?.register;
  const ventas = datos?.lastSales || [];
  // Los tickets que se ven: ni las anuladas ni las notas de crédito (en negativo) cuentan en `ticketCount`.
  const tickets = ventas.filter((v) => !esAnulada(v.status) && Number(v.total) >= 0).length;
  const cifra = (etiqueta, valor, tono) => (
    <div className="turno-cifra">
      <span>{etiqueta}</span>
      <strong className="mono" style={tono ? { color: tono } : undefined}>{valor}</strong>
    </div>
  );

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <div className="drawer drawer--wide">
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{register.branch} · {register.cashPoint}</div>
            <div className="muted body-small">
              {register.cashier} · {t('cash.since', 'desde')} {register.openedAt}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}>
            <Icon name="close" />
          </button>
        </div>

        <div className="drawer-body">
          {cargando && <div className="muted body-small">{t('common.loading', 'Cargando…')}</div>}

          {!cargando && !datos && (
            <div className="empty" style={{ padding: 20 }}>
              {t('cash.detailFailed', 'No se pudo cargar el detalle del turno.')}
            </div>
          )}

          {!cargando && datos && (<>
            <div className="turno-grid">
              {cifra(t('cash.opening', 'Fondo de apertura'), fmt(r.openingAmount))}
              {cifra(t('cash.shiftSales', 'Ventas del turno'), fmt(r.salesTotal))}
              {Number(r.salesCredit || 0) !== 0 && cifra(t('cash.soldOnCredit', 'Vendido al crédito'), fmt(r.salesCredit))}
              {cifra(t('cash.tickets', 'Tickets'), datos.ticketCount)}
              {cifra(t('cash.avgTicket', 'Ticket promedio'), fmt(datos.averageTicket))}
            </div>

            <div className="quote-subsection-title" style={{ marginTop: 18 }}>
              {t('cash.byMethod', 'Por medio de pago')}
            </div>
            <div className="turno-grid">
              {cifra(t('cash.cash', 'Efectivo'), fmt(r.salesCash))}
              {cifra(t('cash.card', 'Tarjeta'), fmt(r.salesCard))}
              {cifra(t('cash.otherMethods', 'Transferencia y otros'), fmt(datos.otherTotal))}
              {cifra(t('cash.refunds', 'Devoluciones en efectivo'), fmt(r.refunds))}
            </div>

            {/* La cifra que de verdad importa al cerrar: contra esto se compara
                el dinero contado en la gaveta. */}
            <div className="turno-esperado">
              <div>
                <span>{t('cash.expectedCash', 'Efectivo esperado en caja')}</span>
                <small>
                  {t('cash.expectedHint', 'Fondo de apertura + efectivo vendido − devoluciones')}
                </small>
              </div>
              <strong className="mono">{fmt(datos.expectedCash)}</strong>
            </div>

            <div className="cfg-hint" style={{ marginTop: 12 }}>
              {t('cash.creditHint', 'Las ventas al crédito no entran: de esas no ingresó dinero a la gaveta. Se contarán cuando se cobren, con su propio recibo.')}
            </div>

            <div className="quote-subsection-title" style={{ marginTop: 18 }}>
              {t('cash.lastSales', 'Últimas ventas')}
            </div>
            <table className="mtable tbl-stack">
              <thead><tr>
                <th>{t('cash.doc', 'Documento')}</th>
                <th>{t('common.date', 'Fecha')}</th>
                <th>{t('projects.method', 'Método')}</th>
                <th className="r">{t('projects.amount', 'Monto')}</th>
              </tr></thead>
              <tbody>
                {ventas.length === 0 && (
                  <tr><td colSpan={4}><div className="empty" style={{ padding: 16 }}>
                    {t('cash.noSales', 'Sin ventas en este turno')}
                  </div></td></tr>
                )}
                {ventas.map((v) => (
                  <tr key={v.id}>
                    <td className="stack-title">
                      <div className="row gap-6 billing-drawer-flags">
                        <span className="sku">{v.docNumber}</span>
                        {esAnulada(v.status) && <StatusBadge tone="danger">{estadoDe('venta', 'cancelled', t).label}</StatusBadge>}
                      </div>
                    </td>
                    <td className="muted" data-label={t('common.date', 'Fecha')}>{fmtDateTime(v.createdAt)}</td>
                    <td data-label={t('projects.method', 'Método')}><span className="badge-m3">{etiquetaMetodoPago(v.paymentMethod, t)}</span></td>
                    <td className="r num" data-label={t('projects.amount', 'Monto')}>
                      <span className={esAnulada(v.status) ? 'billing-void-amount' : undefined}>{fmt(v.total)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {datos.ticketCount > tickets && (
              <div className="muted body-small" style={{ marginTop: 8 }}>
                {t('cash.showingLast', 'Mostrando las últimas')} {tickets} {t('common.of', 'de')} {datos.ticketCount}.
              </div>
            )}
          </>)}
        </div>

        <div className="drawer-foot">
          <Button onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
          <Button icon="x" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
            onClick={() => { onClose(); onCerrar(register); }}>
            {t('cash.close', 'Cerrar caja')}
          </Button>
        </div>
      </div>
    </>
  );
}

// ── Tarjeta de caja abierta ──────────────────────────────────────────────────
function CajaCard({ register, onClose, onOpenDetail }) {
  const { t } = useTranslation();
  // El transcurrido se recalcula solo. Antes se computaba una vez al renderizar
  // y se quedaba congelado en «0 min» hasta que algo más provocara otro render.
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  /**
   * Antes salía de la hora del TEXTO ya formateado y solo con hora y minuto:
   * un turno abierto a las 22:00 y visto a las 08:00 daba −840 min. Ahora se
   * calcula sobre el instante real que manda el backend.
   */
  const elapsed = (() => {
    if (!register.openedAtISO) return null;
    const inicio = new Date(register.openedAtISO).getTime();
    if (Number.isNaN(inicio)) return null;
    const min = Math.max(0, Math.floor((ahora - inicio) / 60000));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    return h < 24 ? `${h} h ${min % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
  })();

  // La tarjeta entera abre el detalle; el botón de cerrar caja detiene la
  // propagación para que un solo clic no haga las dos cosas.
  return (
    <div
      className="stat-card caja-card--click"
      style={{ position: 'relative' }}
      role="button"
      tabIndex={0}
      onClick={() => onOpenDetail(register)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(register); } }}
    >
      <div className="caja-card-head">
        <div className="caja-card-title">
          <div className="nombre" title={`${register.branch} · ${register.cashPoint}`}>
            {register.branch} · {register.cashPoint}
          </div>
          <div className="detalle">
            {register.cashier} · {t('cash.since', 'desde')} {register.openedAt.split(' ')[1] || register.openedAt}
          </div>
        </div>
        <StatusBadge tone="success">{t('cash.openState', 'Abierta')}{elapsed ? ` · ${elapsed}` : ''}</StatusBadge>
      </div>
      <div className="caja-card-cifras" data-tour="cash-shift">
        <div>
          <div className="label" style={{ fontSize: 11 }}>{t('cash.shiftSalesShort', 'Ventas turno')}</div>
          <div className="mono" style={{ fontWeight: 400, fontSize: 22 }}>{fmt(register.salesTotal)}</div>
        </div>
        <div>
          <div className="label" style={{ fontSize: 11 }}>{t('cash.cash', 'Efectivo')}</div>
          <div className="mono" style={{ fontSize: 16 }}>{fmt(register.salesCash)}</div>
        </div>
        <div>
          <div className="label" style={{ fontSize: 11 }}>{t('cash.card', 'Tarjeta')}</div>
          <div className="mono" style={{ fontSize: 16 }}>{fmt(register.salesCard)}</div>
        </div>
      </div>
      <div className="caja-card-pie">
        <div className="caja-card-barra">
          <span style={{ width: `${Math.max(0, Math.min(100, (register.salesTotal / 20000) * 100))}%` }} />
        </div>
        <Button icon="x" data-tour="cash-close" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={(e) => { e.stopPropagation(); onClose(register); }}>{t('cash.close', 'Cerrar caja')}
        </Button>
      </div>
    </div>
  );
}

// ── Módulo principal ─────────────────────────────────────────────────────────
const SIN_FILTROS = { texto: '', apertura: '', cierre: '' };

export default function CashRegister({ pushToast }) {
  const { t } = useTranslation();
  const { items: registersRaw, reload } = useCashRegisters();
  const { items: cashPoints, reload: reloadPoints } = useCashPoints();
  const { items: pending, reload: reloadPending } = usePendingRegisters();
  const { items: BRANCHES } = useBranches();
  const user = useMemo(() => sessionUser(), []);
  const registers = useMemo(() => registersRaw.map((r) => mapRegister(r, user)), [registersRaw, user]);
  const [tab, setTab]             = useState('turno');
  const [showOpen, setShowOpen]   = useState(false);
  const [closing, setClosing]     = useState(null);
  const [detalle, setDetalle]     = useState(null);
  const [corte, setCorte]         = useState(null);
  const [filtros, setFiltros]     = useState(SIN_FILTROS);
  const filtrar = (campo, valor) => setFiltros((f) => ({ ...f, [campo]: valor }));
  const filtrando = Object.values(filtros).some(Boolean);
  // Qué billetes y monedas cuenta esta empresa (Configuración → Punto de venta).
  const [denominaciones, setDenominaciones] = useState(() => denominacionesDe());
  useEffect(() => { listSettings().then((filas) => setDenominaciones(denominacionesDe(filas))).catch(() => {}); }, []);

  const openRegisters  = useMemo(() => registers.filter(r => r.status === 'open'), [registers]);
  const closedRegisters = useMemo(() => registers.filter((r) => r.status === 'closed').sort((a, b) => b.id - a.id), [registers]);
  // Lo que se ve en el historial. Las tarjetas de arriba siguen contando todos los cortes.
  const cortes = useMemo(() => filtrarCortes(closedRegisters, filtros), [closedRegisters, filtros]);

  // Para el recorrido guiado (tours/cash.js); abrir y cerrar publican lo suyo desde su diálogo.
  useTourScreen({
    busy: showOpen || closing != null || detalle != null || corte != null,
    abriendo: showOpen,
    cerrando: closing != null,
    pedirAbrir: () => setShowOpen(true),
    cancelarAbrir: () => setShowOpen(false),
    pedirCerrar: () => setClosing(openRegisters[0] ?? null),
    cancelarCerrar: () => setClosing(null),
    verHistorial: () => { setFiltros(SIN_FILTROS); setTab('historial'); },
  });

  const handleOpen = async ({ cashPointId, openingAmount }) => {
    const cp = cashPoints.find(c => c.id === cashPointId);
    try {
      await openCashRegister({ cashPointId, userId: user?.id ?? null, openingAmount });
      await Promise.all([reload(), reloadPoints(), reloadPending()]);
      setShowOpen(false);
      pushToast?.(t('cash.cajaAbiertaEn', 'Caja {{valor}} abierta en {{valor2}}', { valor: cp?.code || '', valor2: cp?.branchName || '' }), 'success');
    } catch (err) {
      // El backend devuelve 409 con el motivo: caja ocupada, turno de ayer
      // sin cerrar, o el cajero ya tiene otra caja abierta.
      pushToast?.(err.message, 'danger');
    }
  };

  const handleClose = async ({ closingAmount, cashCount }) => {
    try {
      await closeCashRegister(closing.id, { closingAmount, cashCount });
      await reload();
      setClosing(null);
      pushToast?.(t('cash.closedSuccess', 'Caja cerrada correctamente'), 'success');
    } catch (err) {
      pushToast?.(t('cash.noSePudoCerrarLaCaja', 'No se pudo cerrar la caja:') + ' ' + err.message, 'danger');
    }
  };

  const totalSalesOpen = openRegisters.reduce((s, r) => s + r.salesTotal, 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('cash.title', 'Caja & Cortes')}</h1>
          <div className="page-subtitle">
            {openRegisters.length}{' '}
            {openRegisters.length === 1
              ? t('cash.openRegisterOne', 'caja abierta')
              : t('cash.openRegisterMany', 'cajas abiertas')}
            {' · '}{t('cash.activeShiftTotal', 'Total turno activo')}{' '}
            <span className="mono">{fmt(totalSalesOpen)}</span>
          </div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" data-tour="cash-open" onClick={() => setShowOpen(true)}>{t('cash.open', 'Abrir caja')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      {pending.length > 0 && (
        <div className="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={18} />
          <div>
            <strong>
              {pending.length === 1
                ? t('cash.pendingOne', 'Hay un turno de un día anterior sin cerrar')
                : t('cash.pendingMany', 'Hay turnos de días anteriores sin cerrar')}
            </strong>
            <div className="body-small">
              {pending.map(p => `${p.cashPointCode || '—'} · ${p.businessDate} · ${p.userName || '—'}`).join(' | ')}
              {' — '}
              {t('cash.pendingHint', 'Esas cajas no se pueden reabrir hasta cuadrar el arqueo de su día.')}
            </div>
          </div>
        </div>
      )}

      <div className="stat-grid" data-tour="cash-figures">
        <StatCard
          icon="cash" tone="pri"
          label={t('cash.openRegisters', 'Cajas abiertas')}
          value={openRegisters.length}
          foot={t('cash.ofActiveBranches', 'de {{count}} sucursales activas', { count: BRANCHES.filter(b => b.status === 'active').length })}
        />
        <StatCard
          icon="chart" tone="ter"
          label={t('cash.activeShiftSales', 'Ventas turno activo')}
          value={fmt(totalSalesOpen)}
          foot={openRegisters.reduce((s, r) => s + r.salesCash, 0) > 0 ? `${fmt(openRegisters.reduce((s, r) => s + r.salesCash, 0))} ${t('cash.cashLower', 'efectivo')}` : '—'}
        />
        <StatCard
          icon="receipt" tone="sec"
          label={t('cash.closuresToday', 'Cortes hoy')}
          value={closedRegisters.filter(r => r.closedAt?.startsWith(hoyISO())).length}
          foot={t('cash.dayClosures', 'Cierres del día')}
        />
        <StatCard
          icon="alert" tone="err"
          label={t('cash.detectedDiffs', 'Diferencias detectadas')}
          valueColor={closedRegisters.some(r => r.diff && r.diff !== 0) ? 'var(--warning)' : undefined}
          value={closedRegisters.filter(r => r.diff && r.diff !== 0).length}
          foot={t('cash.inLastClosures', 'En los últimos cortes')}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'turno' ? 'active' : ''}`} onClick={() => setTab('turno')}>
          {t('cash.tabs.current', 'Turno actual')} <span className="count">{openRegisters.length}</span>
        </div>
        <div className={`tab ${tab === 'historial' ? 'active' : ''}`} onClick={() => setTab('historial')}>
          {t('cash.historyTab', 'Historial de cortes')} <span className="count">{closedRegisters.length}</span>
        </div>
        <SlideIndicator />
      </div>

      {tab === 'turno' && (
        <>
          {openRegisters.length === 0 ? (
            <div className="empty" style={{ padding: '60px 20px' }}>
              <Icon name="cash" size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
              <div style={{ fontWeight: 500, marginBottom: 4 }}>{t('cash.noOpenRegisters', 'No hay cajas abiertas')}</div>
              <div className="muted" style={{ fontSize: 14, marginBottom: 20 }}>{t('cash.noOpenRegistersHint', 'Abre una caja para comenzar a registrar ventas')}</div>
              <Button icon="plus" variant="accent" onClick={() => setShowOpen(true)}>{t('cash.open', 'Abrir caja')}
              </Button>
            </div>
          ) : (
            <div className="cash-registers-grid">
              {openRegisters.map(r => (
                <CajaCard key={r.id} register={r} onClose={setClosing} onOpenDetail={setDetalle} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'historial' && (
        <>
          <div className="filterbar">
            <div className="filterbar-search">
              <Icon name="search" size={12} />
              <input className="input" placeholder={t('cash.searchPlaceholder', 'Sucursal, caja, cajero o fecha…')}
                aria-label={t('cash.searchCuts', 'Buscar cortes')}
                value={filtros.texto} onChange={(e) => filtrar('texto', e.target.value)} />
            </div>
            {[['apertura', t('cash.openingShort', 'Apertura')], ['cierre', t('cash.closing', 'Cierre')]].map(([campo, rotulo]) => (
              <div key={campo} className="filterbar-date">
                <span>{rotulo}</span>
                <DatePicker value={filtros[campo]} onChange={(v) => filtrar(campo, v || '')} max={hoyISO()} aria-label={rotulo} />
              </div>
            ))}
            {filtrando && <Button icon="x" size="sm" onClick={() => setFiltros(SIN_FILTROS)}>{t('users.clearFilters', 'Limpiar')}</Button>}
            <div className="grow" />
            <span className="muted body-small">{t('cash.cutCount', '{{count}} cortes', { count: cortes.length })}</span>
          </div>
          <DataTable
            data-tour="cash-history"
            cards="tablet"
            rowKey={(r) => r.id}
            rows={cortes}
            pageSize={12}
            resetKey={filtros}
            empty={filtrando ? t('common.noMatches', 'Sin coincidencias') : t('cash.noCuts', 'Sin cortes registrados')}
            emptyIcon="cash"
            onRowClick={setCorte}
            onView={setCorte}
            columns={[
              { key: 'branch', header: t('common.branch', 'Sucursal'), card: 'title', sortable: true,
                render: (r) => <span style={{ fontWeight: 500 }}>{r.branch}</span> },
              { key: 'cashPoint', header: t('cash.cashPoint', 'Caja'), card: 'subtitle', sortable: true },
              { key: 'cashier', header: t('cash.cashier', 'Cajero'), className: 'muted', sortable: true },
              { key: 'openedAt', header: t('cash.openingShort', 'Apertura'), mono: true, className: 'muted', hideOnTablet: true, sortable: true },
              { key: 'closedAt', header: t('cash.closing', 'Cierre'), mono: true, className: 'muted', sortable: true, render: (r) => r.closedAt || '—' },
              { key: 'openingAmount', header: t('cash.openingAmountShort', 'Fondo inicial'), align: 'right', mono: true, hideOnTablet: true, render: (r) => fmt(r.openingAmount) },
              { key: 'salesTotal', header: t('cash.salesTotal', 'Ventas totales'), align: 'right', mono: true, card: 'amount', sortable: true,
                render: (r) => (r.salesCredit ? <>{fmt(r.salesTotal)}<div className="muted body-small">{t('cash.plusCredit', '+ {{amount}} al crédito', { amount: fmt(r.salesCredit) })}</div></> : fmt(r.salesTotal)) },
              { key: 'closingAmount', header: t('cash.countedCashShort', 'Efectivo contado'), align: 'right', mono: true, hideOnTablet: true,
                render: (r) => (r.closingAmount != null ? fmt(r.closingAmount) : '—') },
              { key: 'diff', header: t('cash.difference', 'Diferencia'), align: 'right', card: 'badge', sortable: true,
                render: (r) => (r.diff != null ? (
                  <span className="mono" style={{ color: r.diff > 0 ? 'var(--success)' : r.diff < 0 ? 'var(--danger)' : 'var(--muted)', fontWeight: 500 }}>
                    {r.diff >= 0 ? '+' : ''}{fmt(r.diff)}
                  </span>
                ) : '—') },
            ]}
          />
        </>
      )}

      {showOpen && (
        <OpenModal cashPoints={cashPoints} onSave={handleOpen} onClose={() => setShowOpen(false)} />
      )}

      {detalle && (
        <TurnoDrawer register={detalle} onClose={() => setDetalle(null)} onCerrar={setClosing} />
      )}

      {corte && <CorteModal register={corte} onClose={() => setCorte(null)} />}

      {closing && (
        <CloseModal register={closing} denominaciones={denominaciones} onSave={handleClose} onClose={() => setClosing(null)} />
      )}
    </div>
  );
}
