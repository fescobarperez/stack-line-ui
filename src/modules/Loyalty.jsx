// Stackline — Fidelización / Puntos
//
// Los puntos se ganan y se canjean solos al vender (POS y Facturación); aquí se
// ven los miembros, se corrigen saldos y se definen las reglas.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import LoyaltyMemberDialog from '../components/LoyaltyMemberDialog.jsx';
import LoyaltyProgramForm from '../components/LoyaltyProgramForm.jsx';
import { useLoyalty } from '../hooks/useLoyalty.js';
import { hoyISO, mesActual } from '../lib/fechas.js';
import { colorDeNivel, nivelDe, siguienteNivel, tiposDeMovimiento, valorDePuntos } from '../lib/loyalty.js';
import { addLoyaltyMovement, loyaltyMovements } from '../api/wave3.js';
import { filtroBusqueda } from '../lib/encabezado.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (n) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const entero = (n) => Number(n || 0).toLocaleString('es-GT');
const conSigno = (n) => `${n > 0 ? '+' : ''}${entero(n)}`;
const colorPuntos = (n) => ({ color: n > 0 ? 'var(--success)' : 'var(--danger)' });

export default function Loyalty({ pushToast }) {
  const { t } = useTranslation();
  const { programa, miembros, movimientos, totalMovimientos, loading, error, reload, cargarMas } = useLoyalty();
  const [tab, setTab] = useState('resumen');
  const [search, setSearch] = useState('');
  const [nivelFiltro, setNivelFiltro] = useState('todos');
  const [tipoFiltro, setTipoFiltro] = useState('todos');
  const [abierto, setAbierto] = useState(null);     // id del miembro en el panel
  const [ajustando, setAjustando] = useState(null); // miembro
  const [inscribiendo, setInscribiendo] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  const TIPOS = tiposDeMovimiento(t);
  const tipoDe = (m) => TIPOS[m.movementType] ?? { label: m.movementType, color: 'neutral' };
  const nombres = useMemo(() => new Map(miembros.map((m) => [m.id, m.name])), [miembros]);

  const vigentes = miembros.reduce((s, m) => s + m.pointsBalance, 0);
  const emitidos = miembros.reduce((s, m) => s + m.pointsEarned, 0);
  const canjeados = miembros.reduce((s, m) => s + m.pointsRedeemed, 0);
  const activosDelMes = miembros.filter((m) => (m.lastPurchaseDate || '') >= `${mesActual()}-01`).length;

  const visibles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return miembros
      .filter((m) => nivelFiltro === 'todos' || m.tier === nivelFiltro)
      .filter((m) => !q || [m.name, m.nit, m.memberCode, m.phone].some((v) => (v || '').toLowerCase().includes(q)))
      .sort((a, b) => b.pointsBalance - a.pointsBalance);
  }, [miembros, nivelFiltro, search]);

  const movsVisibles = useMemo(
    () => (tipoFiltro === 'todos' ? movimientos : movimientos.filter((m) => m.movementType === tipoFiltro)),
    [movimientos, tipoFiltro],
  );

  const etiquetaNivel = (m) => {
    const n = nivelDe(programa, m.pointsEarned);
    return <span className={`badge-m3 ${colorDeNivel(programa, n)}`}>{n?.name ?? '—'}</span>;
  };

  const verMas = async () => {
    setCargandoMas(true);
    try { await cargarMas(); } catch (err) { pushToast?.(err.message, 'danger'); } finally { setCargandoMas(false); }
  };

  // Exporta lo que se está viendo: los movimientos en su pestaña, los miembros en las demás.
  const deMovimientos = tab === 'movimientos';
  const bloques = () => [deMovimientos ? {
    titulo: t('loyalty.movimientos', 'Movimientos'),
    cabeceras: [t('common.date', 'Fecha'), t('common.client', 'Cliente'), t('common.type', 'Tipo'), t('loyalty.puntos', 'Puntos'), t('loyalty.valorQ', 'Valor Q'), t('common.reference', 'Referencia')],
    moneda: [4],
    filas: movsVisibles.map((m) => [m.movementDate, nombres.get(m.accountId) ?? '', tipoDe(m).label, m.points, Number(m.amount || 0), m.reference || '']),
  } : {
    titulo: t('loyalty.tabs.members', 'Miembros'),
    cabeceras: [t('loyalty.memberNumber', 'No. de miembro'), t('common.client', 'Cliente'), 'NIT', t('clients.form.phone', 'Teléfono'), t('loyalty.nivel', 'Nivel'), t('loyalty.puntosActuales', 'Puntos actuales'), t('loyalty.totalAcumulado', 'Total acumulado'), t('loyalty.canjeados', 'Canjeados'), t('loyalty.totalGastado', 'Total gastado'), t('loyalty.lastPurchase', 'Última compra'), t('loyalty.expires', 'Vencen')],
    moneda: [8],
    filas: visibles.map((m) => [m.memberCode, m.name, m.nit || 'CF', m.phone || '', nivelDe(programa, m.pointsEarned)?.name ?? '', m.pointsBalance, m.pointsEarned, m.pointsRedeemed, Number(m.totalSpent || 0), m.lastPurchaseDate || '', m.expiresOn || '']),
  }];
  // Los movimientos llegan por tramos: si faltan, el documento lo dice.
  const faltan = deMovimientos && movimientos.length < totalMovimientos
    && t('common.showing', 'Mostrando {{count}} de {{total}}', { count: movimientos.length, total: totalMovimientos });
  const filtros = deMovimientos
    ? [[t('common.type', 'Tipo'), TIPOS[tipoFiltro]?.label ?? t('common.all', 'Todos')]]
    : [[t('loyalty.nivel', 'Nivel'), programa?.tiers.find((n) => n.code === nivelFiltro)?.name ?? t('common.all', 'Todos')], filtroBusqueda(search)];

  const columnasMiembro = [
    { key: 'name', header: t('common.client', 'Cliente'), sortable: true, card: 'title', render: (m) => (
      <div className="cell-stack"><span className="nm">{m.name}</span><span className="sku">{m.memberCode} · {m.nit || 'CF'}</span></div>
    ) },
    { key: 'tier', header: t('loyalty.nivel', 'Nivel'), card: 'badge', render: etiquetaNivel },
    { key: 'pointsBalance', header: t('loyalty.puntosActuales', 'Puntos actuales'), align: 'right', sortable: true, card: 'amount', render: (m) => <span className="num">{entero(m.pointsBalance)}</span> },
    { key: 'pointsEarned', header: t('loyalty.totalAcumulado', 'Total acumulado'), align: 'right', sortable: true, hideOnTablet: true, render: (m) => <span className="num">{entero(m.pointsEarned)}</span> },
    { key: 'totalSpent', header: t('loyalty.totalGastado', 'Total gastado'), align: 'right', sortable: true, render: (m) => <span className="num">{Q(m.totalSpent)}</span> },
    { key: 'lastPurchaseDate', header: t('loyalty.lastPurchase', 'Última compra'), mono: true, sortable: true, hideOnTablet: true, render: (m) => m.lastPurchaseDate || '—' },
  ];
  const columnasMovimiento = [
    { key: 'accountId', header: t('common.client', 'Cliente'), card: 'title', render: (m) => nombres.get(m.accountId) ?? '—' },
    { key: 'movementType', header: t('common.type', 'Tipo'), card: 'badge', render: (m) => <span className={`badge-m3 ${tipoDe(m).color}`}>{tipoDe(m).label}</span> },
    { key: 'points', header: t('loyalty.puntos', 'Puntos'), align: 'right', sortable: true, card: 'amount', render: (m) => <span className="num" style={colorPuntos(m.points)}>{conSigno(m.points)}</span> },
    { key: 'amount', header: t('loyalty.valorQ', 'Valor Q'), align: 'right', hideOnTablet: true, render: (m) => <span className="num">{Number(m.amount) ? Q(Math.abs(m.amount)) : '—'}</span> },
    { key: 'reference', header: t('common.reference', 'Referencia'), mono: true, render: (m) => m.reference || '—' },
    { key: 'movementDate', header: t('common.date', 'Fecha'), mono: true, sortable: true, card: 'subtitle' },
  ];

  const miembroAbierto = miembros.find((m) => m.id === abierto) ?? null;
  const ajustarAbierto = () => { setAbierto(null); setAjustando(miembroAbierto); };

  useTourScreen({
    busy: Boolean(miembroAbierto || ajustando || inscribiendo),
    inscribiendo,
    viendoMiembro: Boolean(miembroAbierto),
    ajustando: Boolean(ajustando),
    verPestana: setTab,
    nuevoMiembro: () => setInscribiendo(true),
    cerrarInscripcion: () => setInscribiendo(false),
    abrirMiembro: () => setAbierto(visibles[0]?.id ?? null),
    cerrarMiembro: () => setAbierto(null),
    ajustarMiembro: ajustarAbierto,
    cerrarAjuste: () => setAjustando(null),
  });

  const pestanas = [
    ['resumen', t('loyalty.resumen', 'Resumen')], ['miembros', t('loyalty.tabs.members', 'Miembros')],
    ['movimientos', t('loyalty.movimientos', 'Movimientos')], ['config', t('loyalty.configuracion', 'Configuración')],
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('loyalty.title', 'Programa de Fidelización')}</h1>
          {programa && (
            <div className="page-subtitle">
              {t('loyalty.ruleSummary', 'Puntos por cada Q10: {{p}} · 1 punto vale {{v}}', {
                p: Number(programa.pointsPerQ10),
                v: `Q ${Number(programa.pointValue).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`,
              })}
            </div>
          )}
        </div>
        <div className="page-head-actions">
          <ExportMenu disabled={!programa} nombre={`fidelizacion-${deMovimientos ? 'movimientos' : 'miembros'}-${hoyISO()}`}
            titulo={`${t('loyalty.title', 'Programa de Fidelización')} · ${deMovimientos ? t('loyalty.movimientos', 'Movimientos') : t('loyalty.tabs.members', 'Miembros')}`}
            filtros={filtros} nota={faltan || ''} bloques={bloques} pushToast={pushToast} />
          <Button icon="plus" variant="accent" onClick={() => setInscribiendo(true)} data-tour="loy-new">{t('loyalty.newMember', 'Nuevo miembro')}</Button>
        </div>
      </div>

      <div className="tabs">
        {pestanas.map(([id, label]) => (
          <button key={id} type="button" className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
        <SlideIndicator />
      </div>

      {error && (
        <div className="alert" role="alert">
          <Icon name="alert" size={16} /> {t('loyalty.loadFailed', 'No se pudo cargar el programa: ')}{error.message}
          <Button size="sm" icon="refresh" onClick={reload}>{t('saleTicket.retry', 'Reintentar')}</Button>
        </div>
      )}

      {tab === 'resumen' && (
        <>
          <div className="stat-grid" data-tour="loy-figures">
            <StatCard icon="users" tone="pri" label={t('loyalty.totalMiembros', 'Total miembros')} value={entero(miembros.length)}
              foot={<>{activosDelMes} {t('loyalty.activosEsteMes', 'activos este mes')}</>} />
            <StatCard icon="tag" tone="ter" label={t('loyalty.puntosVigentes', 'Puntos vigentes')} value={entero(vigentes)}
              foot={<>≈ {Q(valorDePuntos(programa, vigentes))} {t('loyalty.enCirculacion', 'en circulación')}</>} />
            <StatCard icon="check" tone="sec" label={t('loyalty.puntosCanjeadosTotal', 'Puntos canjeados (total)')} value={entero(canjeados)}
              foot={<>≈ {Q(valorDePuntos(programa, canjeados))} {t('loyalty.enDescuentos', 'en descuentos')}</>} />
            <StatCard icon="chart" tone="err" label={t('loyalty.tasaDeCanje', 'Tasa de canje')} value={`${emitidos > 0 ? ((canjeados / emitidos) * 100).toFixed(1) : 0}%`}
              foot={t('loyalty.ptsCanjeadosEmitidos', 'Pts canjeados / emitidos')} />
          </div>
          <div className="loyalty-cfg">
            <section className="card">
              <h3 className="title-medium">{t('loyalty.distribucionPorNivel', 'Distribución por nivel')}</h3>
              {(programa?.tiers ?? []).map((n) => {
                const cuantos = miembros.filter((m) => m.tier === n.code).length;
                const pct = miembros.length ? (cuantos / miembros.length) * 100 : 0;
                return (
                  <div key={n.code} className="loyalty-bar">
                    <div className="row">
                      <span className={`badge-m3 ${colorDeNivel(programa, n)}`}>{n.name}</span>
                      <span className="muted body-small">{cuantos} {t('loyalty.miembros', 'miembros ·')} {pct.toFixed(0)}%</span>
                    </div>
                    <div className="prog"><i style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </section>
            <section className="card">
              <h3 className="title-medium">{t('loyalty.actividadReciente', 'Actividad reciente')}</h3>
              {movimientos.length === 0 && !loading && <div className="muted body-medium">{t('loyalty.sinMovimientosRegistrados', 'Sin movimientos registrados.')}</div>}
              {movimientos.slice(0, 7).map((m) => <Movimiento key={m.id} m={m} tipo={tipoDe(m)} nombre={nombres.get(m.accountId)} />)}
            </section>
          </div>
        </>
      )}

      {tab === 'miembros' && (
        <>
          <div className="toolbar">
            <div className="search-wrap filterbar-grow">
              <Icon name="search" className="icon" size={13} />
              <input className="search-input" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder={t('loyalty.searchMembers', 'Buscar por nombre, NIT, teléfono o número de miembro…')} />
            </div>
            <Filtro valor={nivelFiltro} onChange={setNivelFiltro}
              opciones={[['todos', t('common.all', 'Todos')], ...(programa?.tiers ?? []).map((n) => [n.code, n.name])]} />
          </div>
          <DataTable data-tour="loy-members" rowKey={(m) => m.id} columns={columnasMiembro} rows={visibles} pageSize={15}
            loading={loading && miembros.length === 0} onRefresh={reload} onRowClick={(m) => setAbierto(m.id)}
            empty={miembros.length === 0 ? t('loyalty.noMembers', 'Aún no hay miembros. Inscribe a un cliente con «Nuevo miembro» o al venderle en el POS.') : t('common.noResults', 'Sin resultados')}
            emptyIcon="users"
            actions={(m) => <Button variant="ghost" size="sm" onClick={() => setAjustando(m)}>{t('loyalty.ajustar', 'Ajustar')}</Button>} />
        </>
      )}

      {tab === 'movimientos' && (
        <>
          <div className="toolbar">
            <Filtro valor={tipoFiltro} onChange={setTipoFiltro}
              opciones={[['todos', t('common.all', 'Todos')], ...Object.entries(TIPOS).map(([id, x]) => [id, x.label])]} />
          </div>
          <DataTable data-tour="loy-moves" rowKey={(m) => m.id} columns={columnasMovimiento} rows={movsVisibles} pageSize={20}
            loading={loading && movimientos.length === 0} onRefresh={reload}
            empty={t('loyalty.sinMovimientosRegistrados', 'Sin movimientos registrados.')} emptyIcon="tag" />
          {movimientos.length < totalMovimientos && (
            <div className="loyalty-more">
              <span className="muted body-small">{t('loyalty.showing', 'Los {{n}} más recientes de {{total}}', { n: movimientos.length, total: totalMovimientos })}</span>
              <Button size="sm" disabled={cargandoMas} onClick={verMas}>{t('loyalty.loadMore', 'Ver más antiguos')}</Button>
            </div>
          )}
        </>
      )}

      {tab === 'config' && programa && <LoyaltyProgramForm programa={programa} onSaved={reload} pushToast={pushToast} />}

      {miembroAbierto && (
        <Miembro m={miembroAbierto} programa={programa} tipoDe={tipoDe} nivel={etiquetaNivel(miembroAbierto)}
          onAjustar={ajustarAbierto} onClose={() => setAbierto(null)} />
      )}
      {ajustando && (
        <Ajuste m={ajustando} pushToast={pushToast} onClose={() => setAjustando(null)} onDone={() => { setAjustando(null); reload(); }} />
      )}
      {inscribiendo && (
        <LoyaltyMemberDialog inscritos={new Set(miembros.map((m) => m.clientId))} pushToast={pushToast}
          onClose={() => setInscribiendo(false)} onDone={() => { setInscribiendo(false); setTab('miembros'); reload(); }} />
      )}
    </div>
  );
}

function Filtro({ valor, onChange, opciones }) {
  return (
    <div className="slide-seg">
      {opciones.map(([id, label]) => (
        <button key={id} type="button" className={`chip${valor === id ? ' active' : ''}`} aria-pressed={valor === id} onClick={() => onChange(id)}>{label}</button>
      ))}
      <SlideIndicator />
    </div>
  );
}

function Movimiento({ m, tipo, nombre = null }) {
  return (
    <div className="loyalty-mov">
      <span className={`badge-m3 ${tipo.color}`}>{tipo.label}</span>
      <div className="txt">
        {nombre && <div className="title-small">{nombre}</div>}
        <div className="muted body-small">{[m.reference, m.movementDate].filter(Boolean).join(' · ')}</div>
      </div>
      <span className="mono" style={colorPuntos(m.points)}>{conSigno(m.points)}</span>
    </div>
  );
}

/** Panel de un miembro: su saldo, lo que le falta para el siguiente nivel y todos sus movimientos. */
function Miembro({ m, programa, nivel, tipoDe, onAjustar, onClose }) {
  const { t } = useTranslation();
  const [movs, setMovs] = useState(null);
  useEffect(() => {
    let vigente = true;
    loyaltyMovements(m.id).then((r) => { if (vigente) setMovs(r ?? []); }).catch(() => { if (vigente) setMovs([]); });
    return () => { vigente = false; };
  }, [m.id]);
  const siguiente = siguienteNivel(programa, m.pointsEarned);

  return (
    <div className="drawer-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="drawer" data-tour="loy-card">
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{m.name}</div>
            <div className="muted body-small">{m.memberCode} · NIT {m.nit || 'CF'} · {t('loyalty.memberSince', 'miembro desde {{d}}', { d: m.joinDate })}</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="drawer-body" style={{ overflowY: 'auto' }}>
          <div className="loyalty-balance">
            {nivel}
            <div className="headline-medium mono">{entero(m.pointsBalance)} pts</div>
            <div className="muted body-small">≈ {Q(valorDePuntos(programa, Math.max(0, m.pointsBalance)))} {t('loyalty.disponiblesParaCanje', 'disponibles para canje')}</div>
          </div>
          {siguiente && (
            <div className="loyalty-bar">
              <div className="row body-small">
                <span>{t('loyalty.progresoA', 'Progreso a')} <strong>{siguiente.name}</strong></span>
                <span className="muted">{entero(siguiente.minPoints - m.pointsEarned)} {t('loyalty.ptsRestantes', 'pts restantes')}</span>
              </div>
              <div className="prog"><i style={{ width: `${Math.max(0, Math.min((m.pointsEarned / siguiente.minPoints) * 100, 100))}%` }} /></div>
            </div>
          )}
          <div className="detail-grid">
            {[
              [t('loyalty.acumulados', 'Acumulados'), `${entero(m.pointsEarned)} pts`],
              [t('loyalty.canjeados', 'Canjeados'), `${entero(m.pointsRedeemed)} pts`],
              [t('loyalty.totalGastado', 'Total gastado'), Q(m.totalSpent)],
              [t('loyalty.lastPurchase', 'Última compra'), m.lastPurchaseDate],
              [t('loyalty.expiresIfNot', 'Vencen si no vuelve a comprar'), m.pointsBalance > 0 && m.expiresOn],
            ].filter(([, v]) => v).map(([label, v]) => (
              <div key={label} className="detail-row"><span className="detail-label">{label}</span><span className="mono">{v}</span></div>
            ))}
          </div>
          <h4 className="title-small loyalty-sub">{t('loyalty.movimientos', 'Movimientos')}</h4>
          {movs === null && <div className="muted body-medium">{t('common.loading', 'Cargando…')}</div>}
          {movs?.length === 0 && <div className="muted body-medium">{t('loyalty.sinMovimientosRegistrados', 'Sin movimientos registrados.')}</div>}
          {movs?.map((x) => <Movimiento key={x.id} m={x} tipo={tipoDe(x)} />)}
        </div>
        <div className="drawer-foot">
          <Button onClick={onAjustar} data-tour="loy-adjust">{t('loyalty.ajustarPuntosManualmente', 'Ajustar puntos manualmente')}</Button>
        </div>
      </div>
    </div>
  );
}

/** Corrige el saldo a mano. No cuenta como canje ni como compra. */
function Ajuste({ m, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [puntos, setPuntos] = useState('');
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const n = parseInt(puntos, 10) || 0;

  const aplicar = async (e) => {
    e?.preventDefault();
    if (!n) return;
    setGuardando(true);
    try {
      await addLoyaltyMovement(m.id, { movementType: 'ajuste', points: n, reference: motivo.trim() || t('loyalty.manualAdjustment', 'Ajuste manual') });
      pushToast?.(t('loyalty.adjusted', 'Ajuste de {{n}} puntos aplicado a {{name}}', { n: conSigno(n), name: m.name }), 'success');
      onDone();
    } catch (err) {
      pushToast?.(t('loyalty.noSePudoAplicarElAjuste', 'No se pudo aplicar el ajuste:') + ' ' + err.message, 'danger');
      setGuardando(false);
    }
  };

  useTourScreen({
    conPuntos: n !== 0 && m.pointsBalance + n >= 0,
    ponerPuntos: () => { setPuntos('50'); setMotivo(t('tour.loyalty.sampleReason', 'Regalo de aniversario')); },
    aplicarAjuste: aplicar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()} onSubmit={aplicar}>
        <div className="modal-head">
          <h3>{t('loyalty.ajusteDePuntos', 'Ajuste de puntos')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="body-medium"><strong>{m.name}</strong> · {t('loyalty.saldoActual', 'Saldo actual:')} <span className="mono">{entero(m.pointsBalance)}</span></div>
          <div className="field" data-tour="loy-points">
            <label className="field-label" htmlFor="aj-puntos">{t('loyalty.puntosPositivoAgregarNegativoDescontar', 'Puntos (positivo = agregar, negativo = descontar)')}</label>
            <input id="aj-puntos" className="field-input mono" type="number" step="1" autoFocus required value={puntos} onChange={(e) => setPuntos(e.target.value)}
              placeholder={t('loyalty.ej50O20', 'Ej. +50 o -20')} />
          </div>
          <div className="field" data-tour="loy-reason">
            <label className="field-label" htmlFor="aj-motivo">{t('loyalty.motivoDelAjuste', 'Motivo del ajuste')}</label>
            <input id="aj-motivo" className="field-input" maxLength={60} value={motivo} onChange={(e) => setMotivo(e.target.value)}
              placeholder={t('loyalty.ejCompensacionPorErrorEnCaja', 'Ej. Compensación por error en caja')} />
          </div>
          {n !== 0 && (
            <div className="body-medium">
              {t('loyalty.nuevoSaldo', 'Nuevo saldo:')} <strong className="mono">{entero(m.pointsBalance + n)}</strong>
              {m.pointsBalance + n < 0 && <span style={{ color: 'var(--danger)' }}> · {t('loyalty.belowZero', 'no puede quedar bajo cero')}</span>}
            </div>
          )}
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" type="submit" disabled={guardando || !n || m.pointsBalance + n < 0} data-tour="loy-apply">{t('loyalty.applyAdjustment', 'Aplicar ajuste')}</Button>
        </div>
      </form>
    </div>
  );
}
