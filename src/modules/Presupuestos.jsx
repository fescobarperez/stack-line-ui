// Stackline — Presupuestos
import React, { useMemo, useRef, useState } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import BudgetLineDialog from '../components/BudgetLineDialog.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { slug, useBudget } from '../hooks/useBudget.js';
import { useAccounts } from '../hooks/useAccounting.js';
import { sessionUser } from '../api/auth.js';
import { activateBudget, createBudget, addBudgetLine, updateBudgetLine, deleteBudgetLine } from '../api/wave3.js';
import { pctTexto, sobre } from '../lib/margen.js';
import { hasPerm } from '../lib/patients.js';
import { nombreDept as departamento } from '../lib/presupuestos.js';
import { hoyISO } from '../lib/fechas.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';
import { mesesCortos, nombreMesCorto } from '../i18n/meses.js';

const nombreDept = (nombre) => departamento(nombre, i18n.t);

const Q   = (n) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const Qs  = (n) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const sgn = (n) => `${n >= 0 ? '+' : ''}${Qs(n)}`;

/** Hasta qué mes hay real en un año: el de hoy, diciembre si ya pasó, y ninguno si no ha llegado. */
const mesConReal = (anio) => { const hoy = new Date(); const este = hoy.getFullYear(); return anio < este ? 11 : anio > este ? -1 : hoy.getMonth(); };
const TONO_ESTADO = { vigente: 'success', borrador: 'neutral' };

const sumTo  = (arr, m) => arr.slice(0, m + 1).reduce((s, v) => s + v, 0);
const sumAll = (arr)    => arr.reduce((s, v) => s + v, 0);
const clamp  = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function dptStats(d, MES_ACT) {
  const pptoYTD  = d.lineas.reduce((s, l) => s + sumTo(l.ppto, MES_ACT), 0);
  const realYTD  = d.lineas.reduce((s, l) => s + sumTo(l.real, MES_ACT), 0);
  const pptoAnual = d.lineas.reduce((s, l) => s + sumAll(l.ppto), 0);
  const varMonto  = realYTD - pptoYTD;
  const pctEjec   = pptoYTD > 0 ? (realYTD / pptoYTD) * 100 : 0;
  return { pptoYTD, realYTD, pptoAnual, varMonto, pctEjec };
}

// ── Componente principal ───────────────────────────────────────────────────
export default function Presupuestos({ pushToast }) {
  const { t } = useTranslation();
  const [creatingPeriod, setCreatingPeriod] = useState(false);

  // Antes esto solo lanzaba el toast: el período no se creaba en ningún sitio.
  // El año nuevo es el siguiente al último registrado, o el actual si no hay.
  const createPeriod = async () => {
    const years = PERIODOS.map(p => Number(p.año)).filter(Number.isFinite);
    const year = years.length ? Math.max(...years) + 1 : new Date().getFullYear();
    setCreatingPeriod(true);
    try {
      await createBudget({ year, name: `Presupuesto ${year}`, status: 'draft', lines: [] });
      await reload();
      pushToast?.(t('presupuestos.periodCreated', 'Período {{year}} creado', { year }), 'success');
    } catch (err) {
      // El backend rechaza un año duplicado (uq_budgets_year).
      pushToast?.(t('presupuestos.periodFailed', 'No se pudo crear el período: ') + err.message, 'danger');
    } finally { setCreatingPeriod(false); }
  };
  const { depts: DPTOS, periods: PERIODOS, budgetId, year: AÑO_ACT, estado, reload, verAnio } = useBudget();
  const cerrado = estado === 'cerrado';
  const MES_ACT = mesConReal(AÑO_ACT);
  const MES_HOY = AÑO_ACT === new Date().getFullYear() ? MES_ACT : null;   // el que se marca en las tablas
  const mesHasta = nombreMesCorto(Math.max(MES_ACT, 0));
  const textoEstado = (e) => ({ borrador: t('common.draft', 'Borrador'), cerrado: t('presupuestos.closed', 'Cerrado') }[e] ?? t('presupuestos.active', 'Vigente'));
  const [tab, setTab]           = useState('resumen');
  const [deptFiltro, setDeptFiltro] = useState('ingresos');
  const [vista, setVista]       = useState('ppto');
  const [dialogo, setDialogo]   = useState(null);   // { linea }: la que se corrige, o null si es nueva
  const [drawerId, setDrawerId] = useState(null);
  const drawer = DPTOS.find(d => d.id === drawerId);
  const confirm = useConfirm();
  const { items: CUENTAS, loading: cargandoCuentas, error: errorCuentas } = useAccounts();
  const puede = useMemo(() => {
    const perms = sessionUser()?.perms || ['*'];
    return { activar: hasPerm(perms, 'presupuestos', 'editar'), editar: !cerrado && hasPerm(perms, 'presupuestos', 'editar'), eliminar: !cerrado && hasPerm(perms, 'presupuestos', 'eliminar') };
  }, [cerrado]);

  // Sin cuenta del plan no hay pólizas de dónde sacar el real: se dice en la línea.
  const conCuenta = useMemo(() => new Set(CUENTAS.map(c => c.code)), [CUENTAS]);
  const celdaLinea = (l, d) => (
    <div style={{ paddingBlock: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{fontWeight:500}}>{l.nombre}</span>
        <span style={{ display: 'inline-flex', flexShrink: 0 }}>
          {puede.editar && (
            <button className="icon-btn sm" title={t('common.edit', 'Editar')} aria-label={t('common.edit', 'Editar')}
              onClick={() => setDialogo({ linea: { ...l, departamento: d.nombre, esIngreso: d.esIngreso } })}><Icon name="edit" size={18}/></button>
          )}
          {puede.eliminar && (
            <button className="icon-btn sm" title={t('common.delete', 'Eliminar')} aria-label={t('common.delete', 'Eliminar')}
              onClick={() => borrarLinea(l)}><Icon name="trash" size={18}/></button>
          )}
        </span>
      </div>
      {l.cuenta && <div className="code">{l.cuenta}</div>}
      {!cargandoCuentas && !errorCuentas && !conCuenta.has(l.cuenta) && (
        <div className="cfg-hint">{t('presupuestos.sinCuenta', 'Sin cuenta del plan: su real queda en 0')}</div>
      )}
    </div>
  );

  // Para el recorrido guiado (tours/presupuestos.js), que enseña el detalle de la línea recién agregada.
  const ultimoDepto = useRef(null);
  useTourScreen({
    busy: Boolean(dialogo || drawer || creatingPeriod),
    viendoDepto: Boolean(drawer),
    agregandoLinea: Boolean(dialogo && !dialogo.linea),
    verPestana: (cual) => { setDrawerId(null); setTab(cual); },
    verDepto: () => setDrawerId((DPTOS.find((d) => d.lineas.length > 1) ?? DPTOS[0])?.id ?? null),
    cerrarDepto: () => setDrawerId(null),
    nuevaLinea: () => setDialogo({ linea: null }),
    cerrarLinea: () => setDialogo(null),
    verDetalle: () => { if (ultimoDepto.current) setDeptFiltro(ultimoDepto.current); setTab('detalle'); },
  });

  async function ponerEnVigor(p) {
    try {
      await activateBudget(p.id);
      await reload();
      pushToast?.(t('presupuestos.activated', 'El presupuesto {{year}} ya está vigente', { year: p.año }), 'success');
    } catch (err) { pushToast?.(t('presupuestos.activateFailed', 'No se pudo poner en vigor: ') + err.message, 'danger'); }
  }

  async function guardarLinea(datos) {
    const { linea } = dialogo;
    ultimoDepto.current = slug(datos.department);
    try {
      if (linea) {
        await updateBudgetLine(budgetId, linea.id, datos);
      } else {
        let bid = budgetId;
        if (!bid) {
          const created = await createBudget({ year: AÑO_ACT, name: `Presupuesto ${AÑO_ACT}`, status: 'active', lines: [] });
          bid = created.id;
        }
        await addBudgetLine(bid, { ...datos, periodMonth: null });
      }
      pushToast?.(linea ? t('presupuestos.lineaActualizada', 'Línea actualizada') : t('presupuestos.lineaAgregada', 'Línea agregada'), 'success');
      setDialogo(null);
      reload();
    } catch (err) {
      pushToast?.((linea ? t('presupuestos.noSePudoGuardarLaLinea', 'No se pudo guardar la línea:')
        : t('presupuestos.noSePudoAgregarLaLinea', 'No se pudo agregar la línea:')) + ' ' + err.message, 'danger');
    }
  }

  async function borrarLinea(l) {
    const ok = await confirm({
      title: t('presupuestos.eliminarTitulo', '¿Eliminar la línea?'),
      message: t('presupuestos.eliminarMensaje', 'Se elimina «{{nombre}}» de los 12 meses de {{year}}. No se puede deshacer.', { nombre: l.nombre, year: AÑO_ACT }),
      confirmLabel: t('common.delete', 'Eliminar'), danger: true, icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteBudgetLine(budgetId, l.id);
      pushToast?.(t('presupuestos.lineaEliminada', 'Línea eliminada'), 'success');
      reload();
    } catch (err) { pushToast?.(t('presupuestos.noSePudoEliminarLaLinea', 'No se pudo eliminar la línea:') + ' ' + err.message, 'danger'); }
  }

  const stats = useMemo(() => Object.fromEntries(DPTOS.map(d => [d.id, dptStats(d, MES_ACT)])), [DPTOS, MES_ACT]);

  const ingDpt        = DPTOS.find(d => d.esIngreso);
  const ingSt         = (ingDpt && stats[ingDpt.id]) || { pptoYTD: 0, realYTD: 0, pptoAnual: 0, varMonto: 0, pctEjec: 0 };
  const gastPptoYTD   = DPTOS.filter(d => !d.esIngreso).reduce((s, d) => s + (stats[d.id]?.pptoYTD || 0), 0);
  const gastRealYTD   = DPTOS.filter(d => !d.esIngreso).reduce((s, d) => s + (stats[d.id]?.realYTD || 0), 0);
  const utilPptoYTD   = ingSt.pptoYTD - gastPptoYTD;
  const utilRealYTD   = ingSt.realYTD - gastRealYTD;
  // Sin presupuesto no hay contra qué comparar: null, y la tarjeta va neutra.
  const varIng        = sobre(ingSt.realYTD - ingSt.pptoYTD, ingSt.pptoYTD);
  const varGast       = sobre(gastRealYTD - gastPptoYTD, gastPptoYTD);
  const pctEjecGlob   = ingSt.pptoYTD > 0 ? (ingSt.realYTD / ingSt.pptoYTD) * 100 : 0;

  const monthly = useMemo(() => mesesCortos().map((mes, m) => {
    const ing = DPTOS.filter(d => d.esIngreso);
    const ingPpto  = ing.reduce((s, d) => s + d.lineas.reduce((ss, l) => ss + l.ppto[m], 0), 0);
    const ingReal  = m <= MES_ACT ? ing.reduce((s, d) => s + d.lineas.reduce((ss, l) => ss + l.real[m], 0), 0) : null;
    const gastPpto = DPTOS.filter(d => !d.esIngreso).reduce((s, d) => s + d.lineas.reduce((ss, l) => ss + l.ppto[m], 0), 0);
    const gastReal = m <= MES_ACT ? DPTOS.filter(d => !d.esIngreso).reduce((s, d) => s + d.lineas.reduce((ss, l) => ss + l.real[m], 0), 0) : null;
    return { mes, m, ingPpto, ingReal, gastPpto, gastReal,
      utilPpto: ingPpto - gastPpto,
      utilReal: ingReal != null && gastReal != null ? ingReal - gastReal : null };
  }), [DPTOS, MES_ACT]);

  const dptSelec = DPTOS.find(d => d.id === deptFiltro) ?? DPTOS[0] ?? { id: '', nombre: '', esIngreso: false, lineas: [] };

  // ── Exportar: la pestaña abierta ─────────────────────────────────────────
  const PESTANAS = [
    { id:'resumen',     label: t('presupuestos.tabSummary', 'Resumen ejecutivo') },
    { id:'detalle',     label: t('presupuestos.tabDetail', 'Detalle por departamento') },
    { id:'comparativo', label: t('presupuestos.tabComparison', 'Comparativo mensual') },
    { id:'periodos',    label: t('presupuestos.tabPeriods', 'Períodos') },
  ];
  const nombreVista = { ppto: t('presupuestos.viewBudget', 'Presupuesto'), real: t('presupuestos.realExecuted', 'Real ejecutado'),
    var: t('presupuestos.variationFormula', 'Variación (real − ppto)') }[vista];
  const filtros = [
    [t('presupuestos.fiscalYearCol', 'Año fiscal'), AÑO_ACT],
    [t('exportar.vista', 'Vista'), PESTANAS.find((p) => p.id === tab)?.label],
    tab === 'detalle' && [t('presupuestos.department', 'Departamento'), nombreDept(dptSelec.nombre)],
    tab === 'detalle' && [t('exportar.montos', 'Montos'), nombreVista],
  ];
  const porciento = (n) => Math.round(n * 10) / 10;
  // El real y la variación de un mes que no ha llegado van vacíos, no en cero.
  const mesesDe = (l) => l.ppto.map((ppto, m) => (vista === 'ppto' ? ppto : m > MES_ACT ? null : vista === 'real' ? l.real[m] : l.real[m] - ppto));
  const conTotal = (meses) => [...meses, meses.reduce((s, v) => s + (v ?? 0), 0)];
  const sumaMeses = (k) => monthly.reduce((s, r) => s + (r[k] ?? 0), 0);
  const resta = (a, b) => (a == null ? null : a - b);
  const bloques = () => ({
    resumen: () => ({
      titulo: `${t('presupuestos.byDeptYTD', 'Por departamento — YTD')} ${t('presupuestos.ene2', 'ene–')}${mesHasta}`, moneda: [1, 2, 3],
      cabeceras: [t('presupuestos.department', 'Departamento'), t('presupuestos.budgetYTD', 'Presupuesto YTD'), t('presupuestos.realYTD', 'Real YTD'),
        t('presupuestos.variation', 'Variación'), t('presupuestos.execution', '% Ejec.')],
      filas: DPTOS.map(d => [nombreDept(d.nombre), stats[d.id].pptoYTD, stats[d.id].realYTD, stats[d.id].varMonto, porciento(stats[d.id].pctEjec)]),
      totales: [t('presupuestos.operatingProfit', 'Utilidad operativa'), utilPptoYTD, utilRealYTD, utilRealYTD - utilPptoYTD,
        utilPptoYTD > 0 ? porciento((utilRealYTD / utilPptoYTD) * 100) : null],
    }),
    detalle: () => ({
      titulo: `${nombreDept(dptSelec.nombre)} — ${nombreVista}`, moneda: Array.from({ length: 13 }, (_, i) => i + 2), sinSimbolo: true,
      cabeceras: [t('ledger.account', 'Cuenta'), t('presupuestos.budgetLine', 'Línea presupuestaria'), ...mesesCortos(), t('common.total', 'Total')],
      filas: dptSelec.lineas.map(l => [l.cuenta, l.nombre, ...conTotal(mesesDe(l))]),
      totales: ['', `${t('presupuestos.total', 'Total')} ${nombreDept(dptSelec.nombre)}`, ...conTotal(mesesCortos().map((_, m) => (vista !== 'ppto' && m > MES_ACT ? null
        : dptSelec.lineas.reduce((s, l) => s + mesesDe(l)[m], 0))))],
    }),
    comparativo: () => ({
      titulo: t('presupuestos.comparisonTitle', 'Ingresos · Gastos · Utilidad — mes a mes'), moneda: [1, 2, 3, 4, 5, 6, 7, 8, 9], sinSimbolo: true,
      cabeceras: [t('presupuestos.month', 'Mes'), t('presupuestos.revBudget', 'Ing. Ppto'), t('presupuestos.revReal', 'Ing. Real'), t('presupuestos.revVar', 'Var. ing.'),
        t('presupuestos.expBudget', 'Gasto Ppto'), t('presupuestos.expReal', 'Gasto Real'), t('presupuestos.expVar', 'Var. gasto'),
        t('presupuestos.profitBudget', 'Util. Ppto'), t('presupuestos.profitReal', 'Util. Real'), t('presupuestos.profitVar', 'Var. util.')],
      filas: monthly.map(r => [r.mes, r.ingPpto, r.ingReal, resta(r.ingReal, r.ingPpto), r.gastPpto, r.gastReal, resta(r.gastReal, r.gastPpto),
        r.utilPpto, r.utilReal, resta(r.utilReal, r.utilPpto)]),
      totales: [t('common.total', 'Total'), sumaMeses('ingPpto'), sumaMeses('ingReal'), null, sumaMeses('gastPpto'), sumaMeses('gastReal'), null,
        sumaMeses('utilPpto'), sumaMeses('utilReal'), null],
    }),
    periodos: () => ({
      titulo: t('presupuestos.budgetPeriods', 'Períodos presupuestarios'), moneda: [2],
      cabeceras: [t('presupuestos.fiscalYearCol', 'Año fiscal'), t('common.status', 'Estado'), t('presupuestos.totalBudgeted', 'Total presupuestado'), t('presupuestos.executionPct', '% Ejecución')],
      filas: PERIODOS.map(p => [String(p.año), textoEstado(p.estado), p.pptoTotal, porciento(p.ejec)]),
    }),
  }[tab]());

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('presupuestos.title', 'Presupuestos')} {AÑO_ACT} {estado && estado !== 'vigente' && <StatusBadge tone={TONO_ESTADO[estado]}>{textoEstado(estado)}</StatusBadge>}</div>
          <div className="muted" style={{fontSize:12}}>{MES_ACT < 0 ? t('presupuestos.notStarted', 'Año fiscal ene–dic · Todavía no empieza')
            : <>{t('presupuestos.fiscalYear', 'Año fiscal ene–dic · Ejecutado hasta')} {mesHasta}</>}</div>
        </div>
        <div className="page-head-actions">
          <ExportMenu nombre={`presupuesto-${AÑO_ACT}-${tab}-${hoyISO()}`} titulo={`${t('presupuestos.title', 'Presupuestos')} ${AÑO_ACT}`}
            filtros={filtros} bloques={() => [bloques()]} pushToast={pushToast} />
          {estado === 'borrador' && puede.activar && (
            <Button icon="check" onClick={() => ponerEnVigor({ id: budgetId, año: AÑO_ACT })}>{t('presupuestos.activate', 'Poner en vigor')}</Button>
          )}
          <Button icon="plus" variant="accent" disabled={cerrado} onClick={() => setDialogo({ linea: null })} data-tour="bud-new">{t('presupuestos.newLine', 'Nueva línea')}
          </Button>
        </div>
      </div>

      <div className="tabs" style={{marginBottom:20}}>
        {PESTANAS.map(tab_ => (
          <button key={tab_.id} className={`tab ${tab === tab_.id ? 'active' : ''}`} onClick={() => setTab(tab_.id)}>
            {tab_.label}
          </button>
        ))}
        <SlideIndicator />
      </div>

      {/* ── RESUMEN ──────────────────────────────────────────────────────── */}
      {tab === 'resumen' && (
        <div>
          <div className="stat-grid" style={{marginBottom:20}} data-tour="bud-figures">
            <StatCard icon="cash"
              tone="pri"
              label={<>{t('presupuestos.revenueYTD', 'Ingresos YTD')} {t('presupuestos.ene', '(ene–')}{mesHasta})</>}
              value={Qs(ingSt.realYTD)}
              trend={{ dir: varIng == null ? null : varIng >= 0 ? 'up' : 'down', label: <>{pctTexto(varIng)} {t('presupuestos.vsPpto', 'vs ppto ·')} {Qs(ingSt.pptoYTD)}</> }}
            />
            <StatCard icon="receipt"
              tone="ter"
              label={t('presupuestos.totalExpensesYTD', 'Gastos totales YTD')}
              value={Qs(gastRealYTD)}
              trend={{ dir: varGast == null ? null : varGast <= 0 ? 'up' : 'down', label: <>{pctTexto(varGast)} {t('presupuestos.vsPpto', 'vs ppto ·')} {Qs(gastPptoYTD)}</> }}
            />
            <StatCard icon="chart"
              tone="sec"
              label={t('presupuestos.operatingProfitYTD', 'Utilidad operativa YTD')}
              value={Qs(utilRealYTD)}
              trend={{ dir: utilRealYTD >= utilPptoYTD ? 'up' : 'down', label: <>{sgn(utilRealYTD - utilPptoYTD)} {t('presupuestos.vsPpto2', 'vs ppto')}</> }}
            />
            <StatCard icon="dashboard"
              tone="err"
              label={t('presupuestos.revenueExecution', '% Ejecución ingresos')}
              value={<>{pctEjecGlob.toFixed(1)}%</>}
              trend={{ dir: pctEjecGlob >= (MES_ACT+1)/12*100 ? 'up' : 'down', label: <>{t('presupuestos.target', 'Objetivo')} {(((MES_ACT+1)/12)*100).toFixed(0)}% · {MES_ACT+1} {t('presupuestos.of12months', 'de 12 meses')}</> }}
            />
          </div>

          <div className="card" style={{padding:0, overflow:'hidden'}} data-tour="bud-departments">
            <div style={{padding:'12px 16px', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
              <span style={{fontWeight: 500, fontSize: 14}}>{t('presupuestos.byDeptYTD', 'Por departamento — YTD')} {t('presupuestos.ene2', 'ene–')}{mesHasta}</span>
              <span className="badge-m3">{AÑO_ACT}</span>
            </div>
            <table className="mtable tbl-stack">
              <thead>
                <tr>
                  <th>{t('presupuestos.department', 'Departamento')}</th>
                  <th className="num">{t('presupuestos.budgetYTD', 'Presupuesto YTD')}</th>
                  <th className="num">{t('presupuestos.realYTD', 'Real YTD')}</th>
                  <th className="num">{t('presupuestos.variation', 'Variación')}</th>
                  <th className="num">{t('presupuestos.execution', '% Ejec.')}</th>
                  <th style={{width:130}}>{t('presupuestos.progress', 'Progreso')}</th>
                </tr>
              </thead>
              <tbody>
                {DPTOS.map(d => {
                  const st   = stats[d.id];
                  const good = d.esIngreso ? st.realYTD >= st.pptoYTD : st.realYTD <= st.pptoYTD;
                  const bar  = clamp(st.pctEjec, 0, 100);
                  return (
                    <tr key={d.id} className="clickable" onClick={() => setDrawerId(d.id)}>
                      <td>
                        <div style={{fontWeight:500}}>{nombreDept(d.nombre)}</div>
                        <div style={{fontSize: 11, color:'var(--muted)'}}>{d.lineas.length} {t('presupuestos.lines', 'líneas')}</div>
                      </td>
                      <td className="num">{Qs(st.pptoYTD)}</td>
                      <td className="num">{Qs(st.realYTD)}</td>
                      <td className="num" style={{color: good ? 'var(--success)' : 'var(--danger)'}}>
                        {st.varMonto >= 0 ? '+' : ''}{Qs(st.varMonto)}
                      </td>
                      <td className="num" style={{ color: good ? 'var(--success)' : 'var(--danger)', fontWeight:500 }}>
                        {st.pctEjec.toFixed(1)}%
                      </td>
                      <td>
                        <div style={{height:6, background:'var(--border)', borderRadius:3}}>
                          <div style={{height:'100%', width:`${bar}%`, background: good ? 'var(--success)' : 'var(--danger)', borderRadius:3}}/>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{fontWeight: 500, borderTop:'2px solid var(--border)'}}>
                  <td>{t('presupuestos.operatingProfit', 'Utilidad operativa')}</td>
                  <td className="num">{Qs(utilPptoYTD)}</td>
                  <td className="num">{Qs(utilRealYTD)}</td>
                  <td className="num" style={{color: utilRealYTD>= utilPptoYTD ? 'var(--success)' : 'var(--danger)'}}>
                    {sgn(utilRealYTD - utilPptoYTD)}
                  </td>
                  <td className="num" style={{color: utilRealYTD>= utilPptoYTD ? 'var(--success)' : 'var(--danger)'}}>
                    {utilPptoYTD > 0 ? `${((utilRealYTD/utilPptoYTD)*100).toFixed(1)}%` : '—'}
                  </td>
                  <td/>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ── DETALLE ──────────────────────────────────────────────────────── */}
      {tab === 'detalle' && (
        <div>
          <div className="ppto-filtros">
            {DPTOS.length > 0 && (
              <div className="slide-seg" role="group" aria-label={t('presupuestos.department', 'Departamento')}>
                {DPTOS.map((d) => (
                  <button key={d.id} type="button" aria-pressed={dptSelec.id === d.id}
                    className={`chip${dptSelec.id === d.id ? ' active' : ''}`} onClick={() => setDeptFiltro(d.id)}>{nombreDept(d.nombre)}</button>
                ))}
                <SlideIndicator />
              </div>
            )}
            <div className="slide-seg" role="group" aria-label={t('presupuestos.view', 'Vista')}>
              {[
                { v: 'ppto', l: t('presupuestos.viewBudget', 'Presupuesto') },
                { v: 'real', l: t('presupuestos.viewReal', 'Real') },
                { v: 'var', l: t('presupuestos.viewVariation', 'Variación') },
              ].map((o) => (
                <button key={o.v} type="button" aria-pressed={vista === o.v}
                  className={`chip${vista === o.v ? ' active' : ''}`} onClick={() => setVista(o.v)}>{o.l}</button>
              ))}
              <SlideIndicator />
            </div>
          </div>

          <div className="card" style={{padding:0, overflowX:'auto'}} data-tour="bud-detail">
            <div style={{padding:'12px 16px', borderBottom:'1px solid var(--border)', fontWeight: 500, fontSize: 14}}>
              {nombreDept(dptSelec.nombre)} — {nombreVista}
            </div>
            <table className="mtable tbl-stack" style={{minWidth:900}}>
              <thead>
                <tr>
                  <th style={{minWidth:220}}>{t('presupuestos.budgetLine', 'Línea presupuestaria')}</th>
                  {mesesCortos().map((mes, m) => (
                    <th key={m} className="num" style={{ padding:'8px 6px',
                      color: m > MES_ACT ? 'var(--muted)' : m === MES_HOY ? 'var(--accent)' : 'inherit' }}>
                      {mes}{m === MES_HOY ? ' ▲' : ''}
                    </th>
                  ))}
                  <th className="num">{t('common.total', 'Total')}</th>
                </tr>
              </thead>
              <tbody>
                {dptSelec.lineas.map(l => (
                  <tr key={`${l.cuenta}|${l.nombre}`}>
                    <td>{celdaLinea(l, dptSelec)}</td>
                    {mesesCortos().map((_, m) => {
                      const future = m > MES_ACT;
                      let val, color;
                      if (vista === 'ppto') {
                        val = l.ppto[m]; color = 'inherit';
                      } else if (vista === 'real') {
                        val = future ? null : l.real[m]; color = 'inherit';
                      } else {
                        if (future) { val = null; color = 'inherit'; }
                        else {
                          val = l.real[m] - l.ppto[m];
                          const good = dptSelec.esIngreso ? val >= 0 : val <= 0;
                          color = val === 0 ? 'var(--muted)' : good ? 'var(--success)' : 'var(--danger)';
                        }
                      }
                      return (
                        <td key={m} className="num" style={{ padding:'7px 6px',
                          color: future ? 'var(--muted)' : color,
                          fontStyle: future ? 'italic' : 'normal' }}>
                          {val == null ? '—' : Qs(val)}
                        </td>
                      );
                    })}
                    <td className="num" style={{ fontWeight:500 }}>
                      {vista==='ppto' ? Qs(sumAll(l.ppto))
                        : vista==='real' ? Qs(sumTo(l.real, MES_ACT))
                        : (() => {
                            const v = sumTo(l.real,MES_ACT) - sumTo(l.ppto,MES_ACT);
                            const good = dptSelec.esIngreso ? v >= 0 : v <= 0;
                            return <span style={{color: good?'var(--success)':'var(--danger)'}}>{sgn(v)}</span>;
                          })()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{fontWeight: 500, borderTop:'2px solid var(--border)'}}>
                  <td>{t('presupuestos.total', 'Total')} {nombreDept(dptSelec.nombre)}</td>
                  {mesesCortos().map((_, m) => {
                    const future = m > MES_ACT;
                    let val, color;
                    const totPpto = dptSelec.lineas.reduce((s,l) => s + l.ppto[m], 0);
                    const totReal = dptSelec.lineas.reduce((s,l) => s + l.real[m], 0);
                    if (vista==='ppto') { val = totPpto; color = 'inherit'; }
                    else if (vista==='real') { val = future ? null : totReal; color = 'inherit'; }
                    else {
                      if (future) { val = null; color = 'inherit'; }
                      else {
                        val = totReal - totPpto;
                        const good = dptSelec.esIngreso ? val >= 0 : val <= 0;
                        color = val===0?'var(--muted)':good?'var(--success)':'var(--danger)';
                      }
                    }
                    return (
                      <td key={m} className="num" style={{ padding:'7px 6px', color: future?'var(--muted)':color, fontStyle:future?'italic':'normal' }}>
                        {val==null ? '—' : Qs(val)}
                      </td>
                    );
                  })}
                  <td className="num">
                    {vista==='ppto' ? Qs(dptSelec.lineas.reduce((s,l)=>s+sumAll(l.ppto),0))
                      : vista==='real' ? Qs(dptSelec.lineas.reduce((s,l)=>s+sumTo(l.real,MES_ACT),0))
                      : (() => {
                          const v = dptSelec.lineas.reduce((s,l)=>s+sumTo(l.real,MES_ACT)-sumTo(l.ppto,MES_ACT),0);
                          const good = dptSelec.esIngreso ? v>=0 : v<=0;
                          return <span style={{color:good?'var(--success)':'var(--danger)'}}>{sgn(v)}</span>;
                        })()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ── COMPARATIVO ──────────────────────────────────────────────────── */}
      {tab === 'comparativo' && (
        <div className="card" style={{padding:0, overflowX:'auto'}} data-tour="bud-comparison">
          <div style={{padding:'12px 16px', borderBottom:'1px solid var(--border)', fontWeight: 500, fontSize: 14}}>
            {t('presupuestos.comparisonTitle', 'Ingresos · Gastos · Utilidad — mes a mes')} {AÑO_ACT}
          </div>
          <table className="mtable tbl-stack" style={{minWidth:960}}>
            <thead>
              <tr>
                <th style={{width:54}}>{t('presupuestos.month', 'Mes')}</th>
                <th className="num">{t('presupuestos.revBudget', 'Ing. Ppto')}</th>
                <th className="num">{t('presupuestos.revReal', 'Ing. Real')}</th>
                <th className="num">{t('presupuestos.revVar', 'Var. ing.')}</th>
                <th className="num">{t('presupuestos.expBudget', 'Gasto Ppto')}</th>
                <th className="num">{t('presupuestos.expReal', 'Gasto Real')}</th>
                <th className="num">{t('presupuestos.expVar', 'Var. gasto')}</th>
                <th className="num">{t('presupuestos.profitBudget', 'Util. Ppto')}</th>
                <th className="num">{t('presupuestos.profitReal', 'Util. Real')}</th>
                <th className="num">{t('presupuestos.profitVar', 'Var. util.')}</th>
                <th style={{width:90}}>{t('presupuestos.exec', 'Ejec.')}</th>
              </tr>
            </thead>
            <tbody>
              {monthly.map(({ mes, m, ingPpto, ingReal, gastPpto, gastReal, utilPpto, utilReal }) => {
                const future  = m > MES_ACT;
                const varIng  = ingReal  != null ? ingReal  - ingPpto  : null;
                const varGast = gastReal != null ? gastReal - gastPpto : null;
                const varUtil = utilReal != null ? utilReal - utilPpto : null;
                const pctIng  = ingPpto > 0 && ingReal != null ? (ingReal / ingPpto) * 100 : null;
                return (
                  <tr key={m} style={{
                    opacity: future ? 0.45 : 1,
                    background: m === MES_HOY ? 'var(--accent-soft)' : ''}}>
                    <td style={{ fontWeight:500 }}>{mes}{m===MES_HOY?' ▲':''}</td>
                    <td className="num">{Qs(ingPpto)}</td>
                    <td className="num">{ingReal!=null ? Qs(ingReal) : '—'}</td>
                    <td className="num" style={{color: varIng==null?'var(--muted)':varIng>=0?'var(--success)':'var(--danger)'}}>
                      {varIng!=null ? sgn(varIng) : '—'}
                    </td>
                    <td className="num">{Qs(gastPpto)}</td>
                    <td className="num">{gastReal!=null ? Qs(gastReal) : '—'}</td>
                    <td className="num" style={{color: varGast==null?'var(--muted)':varGast<=0?'var(--success)':'var(--danger)'}}>
                      {varGast!=null ? sgn(varGast) : '—'}
                    </td>
                    <td className="num">{Qs(utilPpto)}</td>
                    <td className="num" style={{fontWeight: utilReal!=null?600:400}}>
                      {utilReal!=null ? Qs(utilReal) : '—'}
                    </td>
                    <td className="num" style={{color: varUtil==null?'var(--muted)':varUtil>=0?'var(--success)':'var(--danger)'}}>
                      {varUtil!=null ? sgn(varUtil) : '—'}
                    </td>
                    <td>
                      {pctIng != null ? (
                        <>
                          <div style={{height:5, background:'var(--border)', borderRadius:3, marginBottom:2}}>
                            <div style={{height:'100%', width:`${clamp(pctIng,0,100)}%`,
                              background: pctIng>=100?'var(--success)':'var(--accent)', borderRadius:3}}/>
                          </div>
                          <div className="code" style={{fontSize: 11}}>{pctIng.toFixed(0)}%</div>
                        </>
                      ) : <span className="muted" style={{fontSize: 11}}>{t('presupuestos.pending', 'pdte.')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{fontWeight: 500, borderTop:'2px solid var(--border)'}}>
                <td>{t('common.total', 'Total')}</td>
                <td className="num">{Qs(monthly.reduce((s,r)=>s+r.ingPpto,0))}</td>
                <td className="num">{Qs(monthly.filter(r=>r.ingReal!=null).reduce((s,r)=>s+r.ingReal,0))}</td>
                <td/>
                <td className="num">{Qs(monthly.reduce((s,r)=>s+r.gastPpto,0))}</td>
                <td className="num">{Qs(monthly.filter(r=>r.gastReal!=null).reduce((s,r)=>s+r.gastReal,0))}</td>
                <td/>
                <td className="num">{Qs(monthly.reduce((s,r)=>s+r.utilPpto,0))}</td>
                <td className="num">{Qs(monthly.filter(r=>r.utilReal!=null).reduce((s,r)=>s+r.utilReal,0))}</td>
                <td colSpan={2}/>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* ── PERÍODOS ─────────────────────────────────────────────────────── */}
      {tab === 'periodos' && (
        <div className="card" style={{padding:0, overflow:'hidden'}}>
          <div style={{padding:'12px 16px', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
            <span style={{fontWeight: 500, fontSize: 14}}>{t('presupuestos.budgetPeriods', 'Períodos presupuestarios')}</span>
            <Button size="sm" icon="plus" variant="accent" disabled={creatingPeriod} onClick={createPeriod}>{t('presupuestos.newPeriod', 'Nuevo período')}
            </Button>
          </div>
          <table className="mtable tbl-stack">
            <thead>
              <tr>
                <th>{t('presupuestos.fiscalYearCol', 'Año fiscal')}</th>
                <th>{t('common.status', 'Estado')}</th>
                <th className="num">{t('presupuestos.totalBudgeted', 'Total presupuestado')}</th>
                <th className="num">{t('presupuestos.executionPct', '% Ejecución')}</th>
                <th style={{width:120}}>{t('presupuestos.progress', 'Progreso')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {PERIODOS.map(p => (
                <tr key={p.año}>
                  <td style={{ fontWeight:500 }}>{p.año}</td>
                  <td>
                    <StatusBadge tone={TONO_ESTADO[p.estado]}>{textoEstado(p.estado)}</StatusBadge>
                  </td>
                  <td className="num">{Qs(p.pptoTotal)}</td>
                  <td className="num" style={{ fontWeight:500, color: p.ejec>100?'var(--danger)':'var(--success)' }}>
                    {p.ejec.toFixed(1)}%
                  </td>
                  <td>
                    <div style={{height:6, background:'var(--border)', borderRadius:3}}>
                      <div style={{height:'100%', width:`${clamp(p.ejec,0,100)}%`,
                        background: p.ejec>100?'var(--danger)':'var(--success)', borderRadius:3}}/>
                    </div>
                  </td>
                  <td>
                    <div className="budget-actions">
                      {p.estado === 'borrador' && puede.activar && (
                        <Button variant="ghost" size="sm" onClick={() => ponerEnVigor(p)}>{t('presupuestos.activate', 'Poner en vigor')}</Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => { verAnio(p.año); setTab('detalle'); }}>{t('common.viewDetail', 'Ver detalle')}</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── DRAWER ───────────────────────────────────────────────────────── */}
      {drawer && (
        <div className="drawer-overlay" onClick={() => setDrawerId(null)}>
          <div className="drawer drawer--md" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <div style={{fontWeight: 500, fontSize: 16}}>{nombreDept(drawer.nombre)}</div>
                <div className="muted" style={{fontSize:11}}>{drawer.lineas.length} {t('presupuestos.lines', 'líneas')} {t('presupuestos.ene3', '· ene–')}{mesHasta}</div>
              </div>
              <button className="icon-btn" onClick={() => setDrawerId(null)}><Icon name="x"/></button>
            </div>
            <div className="drawer-body" style={{padding:20}} data-tour="bud-drawer">
              {(() => {
                const st   = stats[drawer.id];
                const good = drawer.esIngreso ? st.realYTD >= st.pptoYTD : st.realYTD <= st.pptoYTD;
                const bar  = clamp(st.pctEjec, 0, 100);
                return (
                  <>
                    <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:16}}>
                      <div className="card" style={{padding:12}}>
                        <div style={{fontSize: 11, color:'var(--muted)', marginBottom:4}}>{t('presupuestos.budgetYTD', 'Presupuesto YTD')}</div>
                        <div style={{fontFamily:'var(--font-mono)', fontWeight: 500, fontSize: 16}}>{Qs(st.pptoYTD)}</div>
                      </div>
                      <div className="card" style={{padding:12, background: good?'var(--success-soft)':'var(--surface-2)'}}>
                        <div style={{fontSize: 11, color:'var(--muted)', marginBottom:4}}>{t('presupuestos.realYTD', 'Real YTD')}</div>
                        <div style={{fontFamily:'var(--font-mono)', fontWeight: 500, fontSize: 16, color: good?'var(--success)':'var(--danger)'}}>{Qs(st.realYTD)}</div>
                      </div>
                    </div>
                    <div style={{marginBottom:18}}>
                      <div style={{display:'flex', justifyContent:'space-between', fontSize:11, marginBottom:5}}>
                        <span>{t('presupuestos.executionFull', 'Ejecución')} <strong>{st.pctEjec.toFixed(1)}%</strong></span>
                        <span style={{color: good?'var(--success)':'var(--danger)', fontWeight: 500}}>
                          {sgn(st.varMonto)} {t('presupuestos.vsPpto2', 'vs ppto')}
                        </span>
                      </div>
                      <div style={{height:7, background:'var(--border)', borderRadius:4}}>
                        <div style={{height:'100%', width:`${bar}%`, background: good?'var(--success)':'var(--danger)', borderRadius:4}}/>
                      </div>
                    </div>

                    <div style={{fontSize:11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8, fontFamily:'var(--font-mono)'}}>
                      {t('presupuestos.linesCol', 'Líneas')}
                    </div>
                    <table className="mtable tbl-stack">
                      <thead>
                        <tr>
                          <th>{t('accounting.account', 'Cuenta')}</th>
                          <th className="num">{t('presupuestos.budgetYTDShort', 'Ppto YTD')}</th>
                          <th className="num">{t('presupuestos.realYTD', 'Real YTD')}</th>
                          <th className="num">{t('presupuestos.variationShort', 'Var.')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drawer.lineas.map(l => {
                          const lP = sumTo(l.ppto, MES_ACT);
                          const lR = sumTo(l.real, MES_ACT);
                          const lV = lR - lP;
                          const ok = drawer.esIngreso ? lV >= 0 : lV <= 0;
                          return (
                            <tr key={`${l.cuenta}|${l.nombre}`}>
                              <td>{celdaLinea(l, drawer)}</td>
                              <td className="num" style={{ whiteSpace: 'nowrap' }}>{Qs(lP)}</td>
                              <td className="num" style={{ whiteSpace: 'nowrap' }}>{Qs(lR)}</td>
                              <td className="num" style={{ whiteSpace: 'nowrap', color: ok?'var(--success)':'var(--danger)', fontWeight:500 }}>
                                {sgn(lV)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {dialogo && <BudgetLineDialog linea={dialogo.linea} cuentas={CUENTAS} onSave={guardarLinea} onClose={() => setDialogo(null)} />}
    </div>
  );
}
