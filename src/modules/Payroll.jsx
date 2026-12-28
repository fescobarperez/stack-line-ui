// Stackline — Payroll / Planilla module (Guatemala)
import React, { useEffect, useState, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useTranslation } from 'react-i18next';
import { useEmployees, usePayrollPeriods } from '../hooks/usePayroll.js';
import { generatePayroll, closePayroll, payrollIgssReport, payrollIsrReport, createEmployee, updateEmployee } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import { imprimirReporte } from '../lib/imprimir.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { nombreMes } from '../i18n/meses.js';
import { ajustesDeEmpresa, mesEscrito, razonSocial } from '../lib/encabezado.js';
import { calcPayroll } from '../lib/planilla.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (n) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const DEPARTAMENTOS = ['Operaciones', 'Administración', 'Bodega', 'Ventas', 'Contabilidad'];
const PUESTOS_BY_DEPT = {
  Operaciones:   ['Cajero', 'Supervisor de caja', 'Asistente operativo'],
  Administración:['Gerente administrativo', 'Asistente administrativo', 'Recepcionista'],
  Bodega:        ['Bodeguero', 'Auxiliar de bodega', 'Jefe de bodega'],
  Ventas:        ['Vendedor', 'Supervisor de ventas', 'Ejecutivo de cuenta'],
  Contabilidad:  ['Contador', 'Auxiliar contable', 'Jefe de finanzas'],
};
/** Una lista fija más el valor que ya tenía guardado, si no está en ella. */
const conActual = (lista, actual) => (actual && !lista.includes(actual) ? [actual, ...lista] : lista);
const estadoPlanilla = (t, estado) => ({
  closed: ['success', t('payroll.closed', 'Cerrada')],
  processed: ['warning', t('payroll.notClosed', 'Sin cerrar')],
}[estado] ?? ['warning', t('payroll.notGenerated', 'Sin generar')]);
const MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ══════════════════════════════════════════════════════════════════════════════
export default function Payroll({ pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { items: EMPLOYEES, reload: reloadEmployees } = useEmployees();
  const { items: PAYROLL_HISTORY, reload: reloadHistory } = usePayrollPeriods();
  const [tab, setTab] = useState('planilla');
  const [selEmp, setSelEmp] = useState(null);
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editEmp, setEditEmp] = useState(null);
  const [showRecibo, setShowRecibo] = useState(null);
  const [showGenModal, setShowGenModal] = useState(false);
  const [genPeriod, setGenPeriod] = useState(null);   // período generado (procesado)
  const [genBusy, setGenBusy] = useState(false);
  const [report, setReport] = useState(null);         // { type:'igss'|'isr', data }
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('todos');

  const now = new Date();
  const curMonth = now.getMonth();
  const curYear  = now.getFullYear();
  // Con este nombre se guarda la planilla (siempre en español); `periodLabel` es el que se ve en pantalla.
  const periodName = `${MONTHS[curMonth]} ${curYear}`;
  const periodLabel = `${nombreMes(curMonth)} ${curYear}`;

  const activeEmps = EMPLOYEES.filter(e => e.status === 'active');

  const rows = useMemo(() =>
    activeEmps.map(e => ({ ...e, calc: calcPayroll(e) })),
    [EMPLOYEES] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const summary = useMemo(() => ({
    totalBase:    rows.reduce((s, r) => s + r.calc.base,    0),
    totalBon:     rows.reduce((s, r) => s + r.calc.bon,     0),
    totalIgssE:   rows.reduce((s, r) => s + r.calc.igssE,   0),
    totalIgssP:   rows.reduce((s, r) => s + r.calc.igssP,   0),
    totalIsr:     rows.reduce((s, r) => s + r.calc.isrM,    0),
    totalNeto:    rows.reduce((s, r) => s + r.calc.neto,    0),
    totalEmpresa: rows.reduce((s, r) => s + r.calc.totalEmp,0),
  }), [rows]);

  const filteredEmps = EMPLOYEES.filter(e => {
    if (search && !e.name.toLowerCase().includes(search.toLowerCase()) &&
        !e.id.toLowerCase().includes(search.toLowerCase())) return false;
    if (deptFilter !== 'todos' && e.dept !== deptFilter) return false;
    return true;
  });

  const periodCode = `PL-${curYear}-${String(curMonth + 1).padStart(2, '0')}`;

  // La de este mes, si ya se generó.
  const delMes = PAYROLL_HISTORY.find((p) => p.month === curMonth && p.year === curYear);
  const yaCerrada = delMes?.status === 'closed';

  // Genera y procesa la planilla del mes (idempotente en backend). Deja el
  // período disponible para consultar IGSS/SAT o cerrarlo.
  const handleGenerar = async () => {
    setGenBusy(true);
    try {
      const period = await generatePayroll({ periodCode, name: periodName, month: curMonth + 1, year: curYear });
      setGenPeriod(period);
      pushToast && pushToast(t('payroll.planillaGeneradaEmpleadosProcesados', 'Planilla {{periodLabel}} generada — {{employeeCount}} empleados procesados', { periodLabel, employeeCount: period.employeeCount }), 'success');
      reloadHistory();
    } catch (err) {
      pushToast && pushToast(t('payroll.noSePudoGenerarLaPlanilla', 'No se pudo generar la planilla:') + ' ' + err.message, 'danger');
    } finally { setGenBusy(false); }
  };

  const handleCerrarPlanilla = async () => {
    if (!genPeriod) { pushToast && pushToast(t('payroll.primeroGeneraLaPlanilla', 'Primero genera la planilla'), 'danger'); return; }
    setGenBusy(true);
    try {
      await closePayroll(genPeriod.id);
      pushToast && pushToast(t('payroll.planillaCerradaYEnviadaAContabilidad', 'Planilla {{periodLabel}} cerrada y enviada a contabilidad', { periodLabel }), 'success');
      setShowGenModal(false);
      setGenPeriod(null);
      reloadHistory();
    } catch (err) {
      pushToast && pushToast(t('payroll.noSePudoCerrarLaPlanilla', 'No se pudo cerrar la planilla:') + ' ' + err.message, 'danger');
    } finally { setGenBusy(false); }
  };

  // Una de otro mes que se generó y no se cerró: se cierra desde el historial.
  const cerrarDelHistorial = async (p) => {
    const ok = await confirm({
      title: t('payroll.closeOneTitle', '¿Cerrar la planilla de {{name}}?', { name: p.period }),
      message: t('payroll.closePayrollNote', 'Al cerrarla queda fija y se registra su partida contable: los sueldos, el IGSS y el ISR por pagar.'),
      confirmLabel: t('payroll.closePayroll', 'Cerrar planilla'),
    });
    if (!ok) return;
    setGenBusy(true);
    try {
      await closePayroll(p.backendId);
      pushToast && pushToast(t('payroll.planillaCerradaYEnviadaAContabilidad', 'Planilla {{periodLabel}} cerrada y enviada a contabilidad', { periodLabel: p.period }), 'success');
    } catch (err) {
      pushToast && pushToast(t('payroll.noSePudoCerrarLaPlanilla', 'No se pudo cerrar la planilla:') + ' ' + err.message, 'danger');
    } finally { setGenBusy(false); reloadHistory(); }
  };

  // Reportes IGSS / SAT-ISR de un período ya procesado.
  const openReport = async (periodId, type) => {
    try {
      const data = type === 'igss' ? await payrollIgssReport(periodId) : await payrollIsrReport(periodId);
      setReport({ type, data });
    } catch (err) {
      pushToast && pushToast(t('payroll.noSePudoObtenerElReporte', 'No se pudo obtener el reporte:') + ' ' + err.message, 'danger');
    }
  };

  const guardarEmpleado = async (emp) => {
    const datos = {
      employeeCode: emp.code, name: emp.name, department: emp.dept, position: emp.pos,
      salary: Number(emp.salary || 0), status: emp.status, hiredDate: emp.hired || null,
      dpi: emp.dpi, nit: emp.nit, bankName: emp.banco, bankAccount: emp.cuenta,
      // No se piden aquí, pero el ERP guarda la ficha completa.
      branchId: editEmp?.branchId ?? null, userId: editEmp?.userId ?? null,
    };
    try {
      if (editEmp) await updateEmployee(editEmp.backendId, datos); else await createEmployee(datos);
      pushToast && pushToast(editEmp ? t('payroll.employeeSaved', 'Cambios de {{name}} guardados', { name: emp.name })
        : t('payroll.empleadoCreado', 'Empleado {{name}} creado', { name: emp.name }), 'success');
      setShowEmpModal(false);
      setEditEmp(null);
      reloadEmployees();
    } catch (err) {
      pushToast && pushToast((editEmp ? t('payroll.employeeNotSaved', 'No se pudieron guardar los cambios:')
        : t('payroll.noSePudoCrearElEmpleado', 'No se pudo crear el empleado:')) + ' ' + err.message, 'danger');
    }
  };
  const editarEmpleado = (e) => { setSelEmp(null); setEditEmp(e); };

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  const abrirGenerar = () => { setGenPeriod(null); setShowGenModal(true); };
  const cerrarGenerar = () => { setShowGenModal(false); setGenPeriod(null); };
  useTourScreen({
    busy: Boolean(showEmpModal || editEmp || showGenModal || selEmp || showRecibo || report),
    creandoEmpleado: showEmpModal,
    generandoPlanilla: showGenModal,
    planillaLista: Boolean(genPeriod),
    nuevoEmpleado: () => setShowEmpModal(true),
    cerrarEmpleado: () => setShowEmpModal(false),
    abrirGenerar,
    cerrarGenerar,
    generarPlanilla: () => { if (!genBusy) handleGenerar(); },
    cerrarPlanilla: () => { if (!genBusy) handleCerrarPlanilla(); },
    verPestanaPlanilla: setTab,
  });

  // La planilla en pantalla, con todas sus columnas y los totales.
  const bloquesPlanilla = () => [{
    titulo: t('payroll.payrollDetail', 'Detalle de planilla'), moneda: [4, 5, 6, 7, 8, 9, 10, 11], sinSimbolo: true,
    cabeceras: [t('common.code', 'Código'), t('payroll.headers.employee', 'Empleado'), t('payroll.headers.position', 'Puesto'), t('payroll.headers.department', 'Departamento'),
      t('payroll.headers.baseSalary', 'Salario base'), t('payroll.headers.bonIncentive', 'Bon. incentivo'), t('payroll.headers.igssEmployee', 'IGSS emp. (4.83%)'),
      t('payroll.headers.monthlyIsr', 'ISR mensual'), t('payroll.headers.totalDeductions', 'Total deducc.'), t('payroll.headers.netPay', 'Neto a pagar'),
      t('payroll.headers.igssEmployer', 'IGSS pat. (10.67%)'), t('payroll.headers.companyCost', 'Costo empresa')],
    filas: rows.map(({ calc: c, ...r }) => [r.id, r.name, r.pos, r.dept, c.base, c.bon, c.igssE, c.isrM, c.deducc, c.neto, c.igssP, c.totalEmp]),
    totales: ['', t('ledger.totals', 'TOTALES'), '', '', summary.totalBase, summary.totalBon, summary.totalIgssE, summary.totalIsr,
      summary.totalIgssE + summary.totalIsr, summary.totalNeto, summary.totalIgssP, summary.totalEmpresa],
  }];

  // El recibo de un empleado: lo mismo que se ve en pantalla, para exportarlo o imprimirlo.
  const bloquesRecibo = (emp) => {
    const c = emp.calc || calcPayroll(emp);
    const concepto = t('payroll.receipt.concept', 'Concepto');
    return [
      { titulo: t('payroll.headers.employee', 'Empleado'), cabeceras: [t('payroll.receipt.field', 'Dato'), t('reports.valor', 'Valor')],
        filas: [[t('common.name', 'Nombre'), emp.name], [t('common.code', 'Código'), emp.id], [t('payroll.headers.position', 'Puesto'), emp.pos],
          [t('payroll.headers.department', 'Departamento'), emp.dept], ['DPI', emp.dpi]] },
      { titulo: t('payroll.receipt.detail', 'Devengado y deducciones'), moneda: [1, 2],
        cabeceras: [concepto, t('payroll.receipt.earned', 'Devengado'), t('payroll.receipt.deducted', 'Deducciones')],
        filas: [[t('payroll.headers.baseSalary', 'Salario base'), c.base, null], [t('payroll.incentiveBonus', 'Bonificación incentivo'), c.bon, null],
          [t('payroll.igssEmployee483', 'IGSS empleado (4.83%)'), null, c.igssE], [t('payroll.headers.monthlyIsr', 'ISR mensual'), null, c.isrM]],
        totales: [t('common.total', 'Total'), c.base + c.bon, c.deducc] },
      { titulo: t('reports.resumen', 'Resumen'), moneda: [1], cabeceras: [concepto, t('common.amount', 'Monto')],
        filas: [[t('payroll.igssEmployer1067', 'IGSS patronal (10.67%)'), c.igssP], [t('payroll.receipt.taxable', 'Renta gravable anual estimada'), c.rentaGraba],
          [t('payroll.receipt.yearlyIsr', 'ISR anual estimado'), c.isrAnual]],
        totales: [t('payroll.receipt.net', 'Líquido a pagar'), c.neto] },
    ];
  };
  const tituloRecibo = t('payroll.receipt.title', 'Recibo de sueldo');
  const firmaRecibo = t('payroll.receipt.signature', 'Firma del empleado');
  // Exportar e imprimir sacan el mismo documento.
  const periodo = [t('ledger.period', 'Período'), mesEscrito(periodCode.slice(3))];
  const planilla = { titulo: t('payroll.exportTitle', 'Planilla de sueldos'), filtros: [periodo],
    nota: t('payroll.exportNote', 'Cálculos según Decreto 295 (IGSS) y Ley del ISR de Guatemala') };
  const recibo = (emp) => ({ titulo: tituloRecibo, filtros: [periodo, [t('payroll.headers.employee', 'Empleado'), emp.name]], firma: firmaRecibo });

  // Los reportes salen de la planilla ya generada. Si la del mes falta, o algo
  // cambió desde que se generó, se pregunta antes: pedir un reporte no debe
  // registrar una planilla sin decirlo.
  const openReportForCurrent = async (type) => {
    const alDia = yaCerrada || (delMes?.status === 'processed' && delMes.employees === activeEmps.length
      && Math.abs(delMes.total - summary.totalNeto) < 0.02 * (activeEmps.length + 1));
    if (alDia) { openReport(delMes.backendId, type); return; }
    const ok = await confirm({
      title: delMes?.status === 'processed' ? t('payroll.generateAgainTitle', '¿Volver a generar la planilla de {{periodLabel}}?', { periodLabel })
        : t('payroll.generateFirstTitle', 'Primero hay que generar la planilla de {{periodLabel}}', { periodLabel }),
      message: delMes?.status === 'processed'
        ? t('payroll.generateAgainHint', 'Hubo cambios desde que se generó. Se vuelve a calcular con los empleados activos de hoy y no se cierra.')
        : t('payroll.generateFirstHint', 'El reporte sale de ella. Se calcula con los empleados activos de hoy y no se cierra: puedes generarla otra vez.'),
      confirmLabel: t('payroll.generateAndSee', 'Generar y ver'),
    });
    if (!ok) return;
    setGenBusy(true);
    try {
      const period = await generatePayroll({ periodCode, name: periodName, month: curMonth + 1, year: curYear });
      reloadHistory();
      await openReport(period.id, type);
    } catch (err) {
      pushToast && pushToast(t('payroll.noSePudoGenerarElReporte', 'No se pudo generar el reporte:') + ' ' + err.message, 'danger');
    } finally { setGenBusy(false); }
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('payroll.title', 'Planilla')} · {t('payroll.nomina', 'Nómina')}</h1>
          <div className="page-subtitle">
            {t('payroll.currentPeriod', 'Período actual')}: {periodLabel} · {activeEmps.length} {t('payroll.activeEmployees', 'empleados activos')} {t('payroll.igssIsr', '· IGSS · ISR ·')} {t('payroll.incentiveBonus', 'Bonificación incentivo')}
          </div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" data-tour="pay-new" onClick={() => setShowEmpModal(true)}>{t('payroll.newEmployee', 'Nuevo empleado')}
          </Button>
          <Button icon="receipt" variant="accent" data-tour="pay-generate" onClick={abrirGenerar}>{t('payroll.generatePayroll', 'Generar planilla')}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        {[
          { id:'planilla',   label: t('payroll.tabs.current', 'Planilla actual') },
          { id:'empleados',  label: `${t('payroll.tabs.employees', 'Empleados')} (${EMPLOYEES.length})` },
          { id:'historial',  label: t('payroll.tabs.history', 'Historial') },
          { id:'calculo',    label: t('payroll.tabs.calc', 'Tabla ISR / IGSS') },
        ].map(t2 => (
          <button key={t2.id} className={`tab ${tab === t2.id ? 'active' : ''}`}
            onClick={() => setTab(t2.id)}>{t2.label}</button>
        ))}
        <SlideIndicator />
      </div>

      {/* ── TAB: PLANILLA ACTUAL ── */}
      {tab === 'planilla' && (
        <>
          {/* KPIs */}
          <div className="stat-grid" data-tour="pay-figures" style={{ gridTemplateColumns:'repeat(4,1fr)', marginBottom:16 }}>
            <StatCard
              icon="cash" tone="pri"
              label={t('payroll.baseSalaries', 'Salarios base')}
              value={Q(summary.totalBase)}
              trend={{ dir: 'up', label: <>{activeEmps.length} {t('payroll.employees', 'empleados')}</>, icon: 'users' }}
            />
            <StatCard
              icon="shield" tone="ter"
              label={t('payroll.igssEmployer', 'IGSS patronal')}
              value={Q(summary.totalIgssP)}
              foot={<>10.67% · {t('payroll.companyShare', 'cuota empresa')}</>}
            />
            <StatCard
              icon="receipt" tone="sec"
              label={t('payroll.isrRetention', 'ISR retención')}
              value={Q(summary.totalIsr)}
              foot={t('payroll.monthlyRetention', 'Retención mensual empleados')}
            />
            <StatCard
              icon="cash" tone="err"
              label={t('payroll.totalCompanyCost', 'Costo total empresa')}
              valueColor={'var(--accent)'}
              value={Q(summary.totalEmpresa)}
              foot={t('payroll.baseBonIgss', 'Base + Bon + IGSS pat.')}
            />
          </div>

          {/* Tabla planilla */}
          <div className="card" data-tour="pay-detail">
            <div className="card-head">
              <div>
                <h3>{t('payroll.payrollDetail', 'Detalle de planilla')} — {periodLabel}</h3>
                <div className="meta">{t('payroll.calculationsNote', 'Todos los cálculos según Decreto 295 (IGSS) y Ley ISR Guatemala')}</div>
              </div>
              <div className="row gap-6">
                <ExportMenu size="sm" disabled={rows.length === 0} nombre={`planilla-${periodCode}`} {...planilla}
                  bloques={bloquesPlanilla} pushToast={pushToast} />
                <Button icon="print" size="sm" disabled={rows.length === 0} onClick={() => imprimirReporte({ ...planilla, bloques: bloquesPlanilla() })}>{t('common.print', 'Imprimir')}
                </Button>
              </div>
            </div>
            <div className="tbl-wrap">
              <table className="tbl tbl-stack">
                <thead>
                  <tr>
                    <th>{t('payroll.headers.employee', 'Empleado')}</th>
                    <th className="hide-laptop">{t('payroll.headers.position', 'Puesto')}</th>
                    <th className="num">{t('payroll.headers.baseSalary', 'Salario base')}</th>
                    <th className="num hide-tablet">{t('payroll.headers.bonIncentive', 'Bon. incentivo')}</th>
                    <th className="num hide-laptop">{t('payroll.headers.igssEmployee', 'IGSS emp. (4.83%)')}</th>
                    <th className="num hide-laptop">{t('payroll.headers.monthlyIsr', 'ISR mensual')}</th>
                    <th className="num hide-tablet">{t('payroll.headers.totalDeductions', 'Total deducc.')}</th>
                    <th className="num" style={{color:'var(--success)'}}>{t('payroll.headers.netPay', 'Neto a pagar')}</th>
                    <th className="num hide-tablet" style={{color:'var(--muted)'}}>{t('payroll.headers.igssEmployer', 'IGSS pat. (10.67%)')}</th>
                    <th className="num" style={{color:'var(--accent)'}}>{t('payroll.headers.companyCost', 'Costo empresa')}</th>
                    <th className="center">{t('payroll.headers.receipt', 'Recibo')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td>
                        <div style={{fontWeight:500}}>{r.name}</div>
                        <div className="code muted" style={{fontSize: 11}}>{r.id}</div>
                      </td>
                      <td className="hide-laptop">
                        <div>{r.pos}</div>
                        <div className="muted" style={{fontSize: 11}}>{r.dept}</div>
                      </td>
                      <td className="num">{Q(r.calc.base)}</td>
                      <td className="num hide-tablet" style={{color:'var(--success)'}}>{Q(r.calc.bon)}</td>
                      <td className="num hide-laptop" style={{color:'var(--danger)'}}>−{Q(r.calc.igssE)}</td>
                      <td className="num hide-laptop" style={{color:'var(--danger)'}}>−{Q(r.calc.isrM)}</td>
                      <td className="num hide-tablet" style={{ color:'var(--danger)', fontWeight:500 }}>−{Q(r.calc.deducc)}</td>
                      <td className="num" style={{ color:'var(--success)', fontWeight:500 }}>{Q(r.calc.neto)}</td>
                      <td className="num hide-tablet" style={{color:'var(--muted)'}}>{Q(r.calc.igssP)}</td>
                      <td className="num" style={{ color:'var(--accent)', fontWeight:500 }}>{Q(r.calc.totalEmp)}</td>
                      <td className="center">
                        <Button icon="receipt" variant="ghost" size="sm" onClick={() => setShowRecibo(r)}>{t('common.view', 'Ver')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{background:'var(--surface-2)', fontWeight: 500}}>
                    {/* Una celda por columna (no colSpan): así las columnas que se
                        ocultan en laptop o tablet no desalinean los totales. */}
                    <td style={{ padding:'8px 12px' }}>{t('payroll.totals', 'TOTALES')}</td>
                    <td className="hide-laptop" />
                    <td className="num" style={{padding:'8px 12px'}}>{Q(summary.totalBase)}</td>
                    <td className="num hide-tablet" style={{padding:'8px 12px', color:'var(--success)'}}>{Q(summary.totalBon)}</td>
                    <td className="num hide-laptop" style={{padding:'8px 12px', color:'var(--danger)'}}>−{Q(summary.totalIgssE)}</td>
                    <td className="num hide-laptop" style={{padding:'8px 12px', color:'var(--danger)'}}>−{Q(summary.totalIsr)}</td>
                    <td className="num hide-tablet" style={{padding:'8px 12px', color:'var(--danger)'}}>−{Q(summary.totalIgssE + summary.totalIsr)}</td>
                    <td className="num" style={{padding:'8px 12px', color:'var(--success)'}}>{Q(summary.totalNeto)}</td>
                    <td className="num hide-tablet" style={{padding:'8px 12px', color:'var(--muted)'}}>{Q(summary.totalIgssP)}</td>
                    <td className="num" style={{padding:'8px 12px', color:'var(--accent)'}}>{Q(summary.totalEmpresa)}</td>
                    <td/>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Resumen cuotas IGSS para pagar al estado */}
          <div className="grid-2 mt-12" style={{gridTemplateColumns:'1fr 1fr'}}>
            <div className="card">
              <div className="card-head"><h3>{t('payroll.igssLiquidation', 'Liquidación IGSS del período')}</h3></div>
              <div className="card-body">
                <div className="detail-grid">
                  <div className="detail-row">
                    <span className="detail-label">{t('payroll.employeeShare483', 'Cuota empleados (4.83%)')}</span>
                    <span className="mono">{Q(summary.totalIgssE)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="detail-label">{t('payroll.employerShare1067', 'Cuota patronal (10.67%)')}</span>
                    <span className="mono">{Q(summary.totalIgssP)}</span>
                  </div>
                  <div className="detail-row" style={{fontWeight: 500}}>
                    <span className="detail-label">{t('payroll.totalToIgss', 'Total a pagar al IGSS')}</span>
                    <span className="mono" style={{color:'var(--accent)'}}>{Q(summary.totalIgssE + summary.totalIgssP)}</span>
                  </div>
                </div>
                <Button icon="receipt" variant="accent" style={{marginTop:12, width:'100%' }} disabled={genBusy || activeEmps.length === 0} onClick={() => openReportForCurrent('igss')}>{t('payroll.generateIgssPayroll', 'Generar planilla IGSS')}
                </Button>
              </div>
            </div>
            <div className="card">
              <div className="card-head"><h3>{t('payroll.isrRetentionPeriod', 'Retención ISR del período')}</h3></div>
              <div className="card-body">
                <div className="detail-grid">
                  <div className="detail-row">
                    <span className="detail-label">{t('payroll.isrRetainedEmployees', 'ISR retenido empleados')}</span>
                    <span className="mono">{Q(summary.totalIsr)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="detail-label">{t('payroll.declarationDue', 'Vencimiento declaración')}</span>
                    <span className="mono">{t('payroll.tenthNextMonth', '10 del mes siguiente')}</span>
                  </div>
                  <div className="detail-row" style={{fontWeight: 500}}>
                    <span className="detail-label">{t('payroll.totalToSat', 'Total a pagar a la SAT')}</span>
                    <span className="mono" style={{color:'var(--accent)'}}>{Q(summary.totalIsr)}</span>
                  </div>
                </div>
                <Button icon="receipt" variant="accent" style={{marginTop:12, width:'100%' }} disabled={genBusy || activeEmps.length === 0} onClick={() => openReportForCurrent('isr')}>{t('payroll.generateSatForm', 'Generar formulario SAT')}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── TAB: EMPLEADOS ── */}
      {tab === 'empleados' && (
        <>
          <div className="toolbar">
            <div className="search-wrap" style={{flex:1, maxWidth:320}}>
              <Icon name="search" size={13} className="icon"/>
              <input className="search-input" placeholder={t('payroll.searchEmployee', 'Buscar empleado…')}
                value={search} onChange={e => setSearch(e.target.value)}/>
            </div>
            <Autocomplete value={deptFilter}
              onChange={(id) => setDeptFilter(id == null || id === '' ? 'todos' : String(id))}
              options={[{ id: 'todos', name: t('payroll.allDepartments', 'Todos los departamentos') },
                ...[...new Set([...DEPARTAMENTOS, ...EMPLOYEES.map((e) => e.dept).filter(Boolean)])].map((d) => ({ id: d, name: d }))]}
              allowClear={false}
              emptyText={t('payroll.noDepartments', 'Sin departamentos')}
              aria-label={t('payroll.headers.department', 'Departamento')} />
            <span className="muted" style={{fontSize:11, marginLeft:'auto'}}>
              {filteredEmps.length} {t('payroll.employees', 'empleados')}
            </span>
          </div>

          <div className="table-wrap">
            <table className="data-table tbl-stack">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{t('common.name', 'Nombre')}</th>
                  <th>{t('payroll.headers.department', 'Departamento')}</th>
                  <th>{t('payroll.headers.position', 'Puesto')}</th>
                  <th className="num">{t('payroll.headers.baseSalary', 'Salario base')}</th>
                  <th className="num">{t('payroll.headers.estimatedNet', 'Neto estimado')}</th>
                  <th>{t('payroll.headers.bank', 'Banco')}</th>
                  <th>{t('common.status', 'Estado')}</th>
                  <th>{t('payroll.headers.hireDate', 'Ingreso')}</th>
                  <th/>
                </tr>
              </thead>
              <tbody>
                {filteredEmps.map(e => {
                  const c = calcPayroll(e);
                  return (
                    <tr key={e.id} className="clickable" onClick={() => setSelEmp(e)}>
                      <td className="mono">{e.id}</td>
                      <td style={{fontWeight:500}}>{e.name}</td>
                      <td>{e.dept}</td>
                      <td className="muted">{e.pos}</td>
                      <td className="num">{Q(e.salary)}</td>
                      <td className="num" style={{ color:'var(--success)', fontWeight:500 }}>{Q(c.neto)}</td>
                      <td className="muted">{e.banco}</td>
                      <td>
                        <StatusBadge tone={e.status === 'active' ? 'success' : 'warning'}>
                          {e.status === 'active' ? t('common.active', 'Activo') : t('common.inactive', 'Inactivo')}
                        </StatusBadge>
                      </td>
                      <td className="mono muted">{e.hired}</td>
                      <td>
                        <Button icon="edit" variant="ghost" size="sm" title={t('payroll.editOne', 'Editar a {{name}}', { name: e.name })}
                          aria-label={t('payroll.editOne', 'Editar a {{name}}', { name: e.name })}
                          onClick={ev => { ev.stopPropagation(); editarEmpleado(e); }} />
                      </td>
                    </tr>
                  );
                })}
                {filteredEmps.length === 0 && (
                  <tr><td colSpan={10} className="empty">{t('payroll.noEmployees', 'Sin empleados')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── TAB: HISTORIAL ── */}
      {tab === 'historial' && (
        <div className="table-wrap pay-history" data-tour="pay-history">
          <table className="data-table tbl-stack">
            <thead>
              <tr>
                <th>{t('payroll.headers.payrollNo', 'No. Planilla')}</th>
                <th>{t('payroll.headers.period', 'Período')}</th>
                <th className="num">{t('payroll.headers.employees', 'Empleados')}</th>
                <th className="num">{t('payroll.headers.totalPayroll', 'Total nómina')}</th>
                <th>{t('common.status', 'Estado')}</th>
                <th/>
              </tr>
            </thead>
            <tbody>
              {PAYROLL_HISTORY.map(p => (
                <tr key={p.id}>
                  <td className="mono">{p.id}</td>
                  <td style={{fontWeight:500}}>{p.period}</td>
                  <td className="num">{p.employees}</td>
                  <td className="num" style={{ fontWeight:500 }}>{Q(p.total)}</td>
                  <td><StatusBadge tone={estadoPlanilla(t, p.status)[0]}>{estadoPlanilla(t, p.status)[1]}</StatusBadge></td>
                  <td>
                    <div className="row gap-6 pay-history-actions">
                      <Button icon="shield" variant="ghost" size="sm" onClick={() => openReport(p.backendId, 'igss')}>IGSS
                      </Button>
                      <Button icon="receipt" variant="ghost" size="sm" onClick={() => openReport(p.backendId, 'isr')}>SAT
                      </Button>
                      {p.status === 'processed' && (
                        <Button icon="check" variant="ghost" size="sm" disabled={genBusy} onClick={() => cerrarDelHistorial(p)}>{t('payroll.closePayroll', 'Cerrar planilla')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── TAB: TABLA CÁLCULOS ── */}
      {tab === 'calculo' && (
        <div className="grid-2 mt-12" style={{gridTemplateColumns:'1fr 1fr', gap:16}}>
          <div className="card">
            <div className="card-head"><h3>{t('payroll.igssRates', 'Tasas IGSS vigentes · Decreto 295')}</h3></div>
            <div className="card-body">
              <table className="tbl tbl-stack">
                <thead><tr><th>{t('payroll.concept', 'Concepto')}</th><th className="num">{t('payroll.rate', 'Tasa')}</th><th>{t('payroll.chargedTo', 'Cargo a')}</th></tr></thead>
                <tbody>
                  <tr><td>{t('payroll.employeeShareIvs', 'Cuota empleado (IVS)')}</td><td className="num">4.83%</td><td>{t('payroll.employee', 'Empleado')}</td></tr>
                  <tr><td>{t('payroll.employerShareIvs', 'Cuota patronal (IVS)')}</td><td className="num">10.67%</td><td>{t('payroll.company', 'Empresa')}</td></tr>
                  <tr><td>{t('payroll.incentiveBonus', 'Bonificación incentivo')}</td><td className="num">{t('payroll.q25000Mes', 'Q 250.00/mes')}</td><td>{t('payroll.companyDecree', 'Empresa · Decreto 78-89')}</td></tr>
                </tbody>
              </table>
              <div className="alert" style={{marginTop:12}}>
                <Icon name="alert" size={13}/>
                {t('payroll.calcBaseNote', 'Base de cálculo: salario ordinario mensual. Excluye horas extra y bonificaciones variables.')}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h3>{t('payroll.isrRates', 'ISR en relación de dependencia · Ley ISR')}</h3></div>
            <div className="card-body">
              <table className="tbl tbl-stack">
                <thead><tr><th>{t('payroll.concept', 'Concepto')}</th><th className="num">{t('payroll.annualValue', 'Valor anual')}</th></tr></thead>
                <tbody>
                  <tr><td>{t('payroll.exemptIncome', 'Renta exenta')}</td><td className="num">Q 48,000</td></tr>
                  <tr><td>{t('payroll.medicalDeduction', 'Ded. gastos médicos')}</td><td className="num">Q 12,000</td></tr>
                  <tr><td>{t('payroll.igssPaid', 'Cuotas IGSS pagadas')}</td><td className="num">{t('payroll.variable', 'Variable')}</td></tr>
                  <tr><td style={{borderTop:'2px solid var(--border)', paddingTop:8}}>{t('payroll.rate1', 'Tasa 1 (hasta Q300,000)')}</td><td className="num" style={{borderTop:'2px solid var(--border)', paddingTop:8}}>5%</td></tr>
                  <tr><td>{t('payroll.rate2', 'Tasa 2 (sobre Q300,000)')}</td><td className="num">7%</td></tr>
                </tbody>
              </table>
              <div className="detail-row" style={{marginTop:12, padding:'8px 0', borderTop:'1px solid var(--border)'}}>
                <span className="detail-label">{t('payroll.netFormula', 'Fórmula neta mensual')}</span>
                <span style={{fontSize:11, fontFamily:'var(--font-mono)', color:'var(--text-2)'}}>
                  {t('payroll.baseBonIgssEmpIsr', 'Base + Bon − IGSS emp − ISR')}
                </span>
              </div>
            </div>
          </div>

          {/* Simulador por empleado */}
          <div className="card" style={{gridColumn:'1 / -1'}}>
            <div className="card-head"><h3>{t('payroll.salarySimulator', 'Simulador de cálculo por salario')}</h3></div>
            <div className="card-body">
              <table className="tbl tbl-stack">
                <thead>
                  <tr>
                    <th>{t('payroll.headers.baseSalary', 'Salario base')}</th>
                    <th className="num">{t('payroll.headers.bonIncentiveShort', 'Bon. inc.')}</th>
                    <th className="num">{t('payroll.headers.igssEmpShort', 'IGSS emp.')}</th>
                    <th className="num">{t('payroll.headers.monthlyIsr', 'ISR mensual')}</th>
                    <th className="num">{t('payroll.headers.netEmployee', 'Neto empleado')}</th>
                    <th className="num">{t('payroll.headers.igssEmployerShort', 'IGSS patronal')}</th>
                    <th className="num">{t('payroll.headers.companyCost', 'Costo empresa')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[3000,3500,4000,4500,5000,6000,7000,8000,10000,15000].map(sal => {
                    const c = calcPayroll({ salary: sal });
                    return (
                      <tr key={sal}>
                        <td className="num mono">{Q(sal)}</td>
                        <td className="num" style={{color:'var(--success)'}}>{Q(c.bon)}</td>
                        <td className="num" style={{color:'var(--danger)'}}>−{Q(c.igssE)}</td>
                        <td className="num" style={{color:'var(--danger)'}}>−{Q(c.isrM)}</td>
                        <td className="num" style={{ color:'var(--success)', fontWeight:500 }}>{Q(c.neto)}</td>
                        <td className="num" style={{color:'var(--muted)'}}>{Q(c.igssP)}</td>
                        <td className="num" style={{ color:'var(--accent)', fontWeight:500 }}>{Q(c.totalEmp)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── DRAWER: Detalle empleado ── */}
      {selEmp && (
        <>
          <div className="drawer-overlay" onClick={() => setSelEmp(null)}/>
          <div className="drawer" style={{width:520}}>
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{selEmp.name}</div>
                <div className="muted" style={{fontSize:11, marginTop:2}}>{selEmp.id} · {selEmp.pos}</div>
              </div>
              <button className="icon-btn" onClick={() => setSelEmp(null)}><Icon name="x"/></button>
            </div>
            <div className="drawer-body">
              {/* Status */}
              <div className="row" style={{marginBottom:16, gap:8}}>
                <StatusBadge tone={selEmp.status === 'active' ? 'success' : 'warning'}>
                  {selEmp.status === 'active' ? t('common.active', 'Activo') : t('common.inactive', 'Inactivo')}
                </StatusBadge>
                <span className="badge-m3">{selEmp.dept}</span>
              </div>

              {/* Datos personales */}
              <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('payroll.personalData', 'Datos personales')}</div>
              <div className="detail-grid" style={{marginBottom:20}}>
                {[
                  ['DPI', selEmp.dpi],
                  ['NIT', selEmp.nit],
                  [t('payroll.hireDate', 'Fecha de ingreso'), selEmp.hired],
                  [t('payroll.bank', 'Banco'), selEmp.banco],
                  [t('payroll.accountNo', 'No. cuenta'), selEmp.cuenta],
                ].map(([l,v]) => (
                  <div className="detail-row" key={l}>
                    <span className="detail-label">{l}</span>
                    <span className="mono" style={{fontSize:12}}>{v}</span>
                  </div>
                ))}
              </div>

              {/* Cálculo salarial */}
              {(() => {
                const c = calcPayroll(selEmp);
                return (
                  <>
                    <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('payroll.monthlySalaryBreakdown', 'Desglose salarial mensual')}</div>
                    <div className="card" style={{marginBottom:16}}>
                      <div className="card-body" style={{padding:0}}>
                        <table className="tbl tbl-stack">
                          <tbody>
                            <tr><td>{t('payroll.headers.baseSalary', 'Salario base')}</td><td className="num">{Q(c.base)}</td></tr>
                            <tr><td style={{color:'var(--success)'}}>+ {t('payroll.incentiveBonus', 'Bonificación incentivo')}</td><td className="num" style={{color:'var(--success)'}}>{Q(c.bon)}</td></tr>
                            <tr><td style={{color:'var(--danger)'}}>− {t('payroll.igssEmployee483', 'IGSS empleado (4.83%)')}</td><td className="num" style={{color:'var(--danger)'}}>−{Q(c.igssE)}</td></tr>
                            <tr><td style={{color:'var(--danger)'}}>− {t('payroll.isrMonthlyRetained', 'ISR mensual retenido')}</td><td className="num" style={{color:'var(--danger)'}}>−{Q(c.isrM)}</td></tr>
                            <tr style={{background:'var(--surface-2)', fontWeight: 500}}>
                              <td style={{padding:'9px 12px'}}>{t('payroll.headers.netPay', 'Neto a pagar')}</td>
                              <td className="num" style={{ padding:'9px 12px', color:'var(--success)' }}>{Q(c.neto)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('payroll.companyCostSection', 'Costo para la empresa')}</div>
                    <div className="detail-grid">
                      <div className="detail-row">
                        <span className="detail-label">{t('payroll.salaryPlusBonus', 'Salario + bonificación')}</span>
                        <span className="mono">{Q(c.base + c.bon)}</span>
                      </div>
                      <div className="detail-row">
                        <span className="detail-label">{t('payroll.igssEmployer1067', 'IGSS patronal (10.67%)')}</span>
                        <span className="mono">{Q(c.igssP)}</span>
                      </div>
                      <div className="detail-row" style={{fontWeight: 500}}>
                        <span className="detail-label">{t('payroll.totalMonthlyCost', 'Costo total mensual')}</span>
                        <span className="mono" style={{color:'var(--accent)'}}>{Q(c.totalEmp)}</span>
                      </div>
                      <div className="detail-row">
                        <span className="detail-label">{t('payroll.estimatedAnnualCost', 'Costo anual estimado')}</span>
                        <span className="mono">{Q(c.totalEmp * 14)}</span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="drawer-foot">
              <Button variant="ghost" onClick={() => setSelEmp(null)}>{t('common.close', 'Cerrar')}</Button>
              <Button icon="receipt" onClick={() => { setShowRecibo({...selEmp, calc: calcPayroll(selEmp)}); setSelEmp(null); }}>{t('payroll.viewReceipt', 'Ver recibo')}
              </Button>
              <Button icon="edit" variant="accent" onClick={() => editarEmpleado(selEmp)}>{t('common.edit', 'Editar')}</Button>
            </div>
          </div>
        </>
      )}

      {/* ── MODAL: Generar planilla ── */}
      {showGenModal && (
        <div className="modal-overlay" onClick={() => setShowGenModal(false)}>
          <div className="modal" style={{width:480}} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{t('payroll.generatePayroll', 'Generar planilla')} — {periodLabel}</h3>
              <button className="icon-btn" onClick={() => setShowGenModal(false)}><Icon name="x"/></button>
            </div>
            <div className="modal-body">
              <div className="alert" style={{marginBottom:16}}>
                <Icon name="alert" size={13}/>
                {yaCerrada ? t('payroll.monthClosed', 'La planilla de este mes ya está cerrada. La ves en el historial.')
                  : t('payroll.closePayrollNote', 'Al cerrarla queda fija y se registra su partida contable: los sueldos, el IGSS y el ISR por pagar.')}
              </div>
              <div className="detail-grid">
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.headers.period', 'Período')}</span>
                  <span className="mono">{periodLabel}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.includedEmployees', 'Empleados incluidos')}</span>
                  <span className="mono">{activeEmps.length}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.totalBaseSalaries', 'Total salarios base')}</span>
                  <span className="mono">{Q(summary.totalBase)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.totalBonuses', 'Total bonificaciones')}</span>
                  <span className="mono" style={{color:'var(--success)'}}>{Q(summary.totalBon)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.igssEmployees', 'IGSS empleados')}</span>
                  <span className="mono" style={{color:'var(--danger)'}}>−{Q(summary.totalIgssE)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">{t('payroll.isrRetainedLabel', 'ISR retenido')}</span>
                  <span className="mono" style={{color:'var(--danger)'}}>−{Q(summary.totalIsr)}</span>
                </div>
                <div className="detail-row" style={{fontWeight: 500, fontSize: 14}}>
                  <span className="detail-label">{t('payroll.totalNetToPay', 'Total neto a pagar')}</span>
                  <span className="mono" style={{color:'var(--success)'}}>{Q(summary.totalNeto)}</span>
                </div>
                <div className="detail-row" style={{fontWeight: 500, fontSize: 14}}>
                  <span className="detail-label">{t('payroll.totalCompanyCost', 'Costo total empresa')}</span>
                  <span className="mono" style={{color:'var(--accent)'}}>{Q(summary.totalEmpresa)}</span>
                </div>
              </div>
            </div>
            {genPeriod && (
              <div style={{ padding: '0 16px 8px' }}>
                <div className="alert" style={{ background: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--success)' }}>
                  <Icon name="check" size={13} />
                  {t('payroll.generatedNote', 'Planilla generada y procesada. Ya puedes consultar la planilla de IGSS y el formulario de ISR (SAT), o cerrarla.')}
                </div>
              </div>
            )}
            <div className="modal-foot" data-tour="gen-foot" style={{ flexWrap: 'wrap', gap: 8 }}>
              <Button variant="ghost" onClick={cerrarGenerar}>{genPeriod ? t('payroll.closeLater', 'Cerrarla después') : t('common.cancel', 'Cancelar')}</Button>
              {!genPeriod ? (
                <Button icon="receipt" variant="accent" disabled={genBusy || yaCerrada || activeEmps.length === 0} onClick={handleGenerar} data-tour="gen-process">{t('payroll.generateProcess', 'Generar y procesar')}
                </Button>
              ) : (
                <>
                  <Button icon="shield" onClick={() => openReport(genPeriod.id, 'igss')}>{t('payroll.igssPayroll', 'Planilla IGSS')}
                  </Button>
                  <Button icon="receipt" onClick={() => openReport(genPeriod.id, 'isr')}>{t('payroll.satForm', 'Formulario SAT (ISR)')}
                  </Button>
                  <Button icon="check" variant="accent" disabled={genBusy} onClick={handleCerrarPlanilla} data-tour="gen-close">{t('payroll.closePayroll', 'Cerrar planilla')}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Recibo de sueldo ── */}
      {showRecibo && (
        <div className="modal-overlay" onClick={() => setShowRecibo(null)}>
          <div style={{display:'flex', gap:20, alignItems:'flex-start'}} onClick={e => e.stopPropagation()}>
            <ReciboSueldo emp={showRecibo} period={periodLabel}/>
            <div style={{display:'flex', flexDirection:'column', gap:8, paddingTop:16}}>
              <Button icon="print" variant="tonal" onClick={() => imprimirReporte({ ...recibo(showRecibo), bloques: bloquesRecibo(showRecibo) })}>{t('common.print', 'Imprimir')}</Button>
              <ExportMenu nombre={`recibo-${showRecibo.id}-${periodCode}`} {...recibo(showRecibo)}
                bloques={() => bloquesRecibo(showRecibo)} pushToast={pushToast} />
              <Button icon="x" variant="ghost" onClick={() => setShowRecibo(null)}>{t('common.close', 'Cerrar')}</Button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Reporte IGSS / SAT (ISR) ── */}
      {report && (
        <ReportModal report={report} Q={Q} onClose={() => setReport(null)} />
      )}

      {/* ── MODAL: Nuevo empleado o cambios de uno ── */}
      {(showEmpModal || editEmp) && (
        <EmployeeModal key={editEmp?.backendId ?? 'nuevo'} emp={editEmp} onClose={() => { setShowEmpModal(false); setEditEmp(null); }} onSave={guardarEmpleado} />
      )}
    </div>
  );
}

// ── Nuevo empleado, o los datos de uno que ya está ────────────────────────────
function EmployeeModal({ emp, onClose, onSave }) {
  const { t } = useTranslation();
  const [code, setCode]     = useState(emp?.id ?? '');
  const [name, setName]     = useState(emp?.name ?? '');
  const [dept, setDept]     = useState(emp ? emp.dept : DEPARTAMENTOS[0]);
  const [pos, setPos]       = useState(emp ? emp.pos : PUESTOS_BY_DEPT[DEPARTAMENTOS[0]][0]);
  const [salary, setSalary] = useState(emp ? String(emp.salary) : '');
  const [hired, setHired]   = useState(emp ? emp.hired : hoyISO());
  const [dpi, setDpi]       = useState(emp?.dpi ?? '');
  const [nit, setNit]       = useState(emp?.nit ?? '');
  const [banco, setBanco]   = useState(emp?.banco ?? '');
  const [cuenta, setCuenta] = useState(emp?.cuenta ?? '');
  const [status, setStatus] = useState(emp?.status ?? 'active');
  const [saving, setSaving] = useState(false);

  const puestos = conActual(PUESTOS_BY_DEPT[dept] || [], pos);
  const valid = code.trim() && name.trim() && Number(salary) > 0;

  useTourScreen({
    conEmpleado: Boolean(valid),
    // Lo que la persona ya escribió se queda.
    ponerEmpleado: (e) => {
      if (!code.trim()) setCode(e.code);
      if (!name.trim()) setName(e.name);
      if (!(Number(salary) > 0)) setSalary(String(e.salary));
    },
    guardarEmpleado: () => { if (valid && !saving) submit(); },
  });

  const submit = async () => {
    setSaving(true);
    await onSave({ code: code.trim(), name: name.trim(), dept, pos, salary, hired, dpi, nit, banco, cuenta, status });
    setSaving(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 560, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{emp ? t('payroll.editEmployee', 'Editar empleado') : t('payroll.newEmployee', 'Nuevo empleado')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ overflow: 'auto', flex: 1 }}>
          <div className="form-grid">
            <div className="field" data-tour="emp-code">
              <label className="field-label">{t('payroll.employeeCode', 'Código *')}</label>
              <input className="field-input mono" placeholder="EMP-009" value={code} onChange={e => setCode(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label">{t('payroll.headers.baseSalaryRequired', 'Salario base (Q) *')}</label>
              <input className="field-input mono" type="number" min="0" step="0.01" placeholder="4500.00" value={salary} onChange={e => setSalary(e.target.value)} />
            </div>
            <div className="field span-2" data-tour="emp-name">
              <label className="field-label">{t('payroll.fullName', 'Nombre completo *')}</label>
              <input className="field-input" placeholder={t('payroll.nombreYApellidos', 'Nombre y apellidos')} value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label">{t('payroll.headers.department', 'Departamento')}</label>
              <Autocomplete value={dept}
                onChange={(id) => { const d = id == null ? '' : String(id); setDept(d); setPos((PUESTOS_BY_DEPT[d] || [''])[0]); }}
                options={conActual(DEPARTAMENTOS, emp?.dept).map((d) => ({ id: d, name: d }))}
                allowClear={false}
                emptyText={t('payroll.noDepartments', 'Sin departamentos')}
                aria-label={t('payroll.headers.department', 'Departamento')} />
            </div>
            <div className="field">
              <label className="field-label">{t('payroll.headers.position', 'Puesto')}</label>
              <Autocomplete value={pos} onChange={(id) => setPos(id == null ? '' : String(id))}
                options={puestos.map((p2) => ({ id: p2, name: p2 }))}
                allowClear={false}
                emptyText={t('payroll.noPositions', 'Sin puestos')}
                aria-label={t('payroll.headers.position', 'Puesto')} />
            </div>
            <div className="field">
              <label className="field-label">{t('payroll.hiredDate', 'Fecha de ingreso')}</label>
              <DatePicker value={hired} onChange={(iso) => setHired(iso)}
                aria-label={t('payroll.hired', 'Fecha de ingreso')} />
            </div>
            <div className="field">
              <label className="field-label">DPI</label>
              <input className="field-input mono" placeholder="0000000000000" value={dpi} onChange={e => setDpi(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label">NIT</label>
              <input className="field-input mono" placeholder="0000000-0" value={nit} onChange={e => setNit(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label">{t('payroll.bank', 'Banco')}</label>
              <input className="field-input" placeholder="Industrial" value={banco} onChange={e => setBanco(e.target.value)} />
            </div>
            <div className="field span-2">
              <label className="field-label">{t('payroll.bankAccount', 'Cuenta bancaria')}</label>
              <input className="field-input mono" placeholder="0000-000000" value={cuenta} onChange={e => setCuenta(e.target.value)} />
            </div>
            {emp && (
              <div className="field span-2">
                <label className="field-label">{t('common.status', 'Estado')}</label>
                <Autocomplete value={status} onChange={(id) => setStatus(id === 'active' ? 'active' : 'inactive')} allowClear={false}
                  options={[{ id: 'active', name: t('common.active', 'Activo') }, { id: 'inactive', name: t('common.inactive', 'Inactivo') }]}
                  emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('common.status', 'Estado')} />
                <span className="cfg-hint">{t('payroll.inactiveHint', 'Inactivo deja de salir en las planillas que generes. Las anteriores no cambian.')}</span>
              </div>
            )}
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid || saving} onClick={submit} data-tour="emp-save">{emp ? t('common.saveChanges', 'Guardar cambios') : t('payroll.createEmployee', 'Crear empleado')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Reporte de IGSS / SAT-ISR ────────────────────────────────────────────────
function ReportModal({ report, Q, onClose }) {
  const { t } = useTranslation();
  const { data, type } = report;
  const isIgss = type === 'igss';
  const title = isIgss ? t('payroll.planillaDeIgss', 'Planilla de IGSS') : t('payroll.formularioSatRetencionIsr', 'Formulario SAT — Retención ISR');
  const subtitle = isIgss
    ? t('payroll.cuotaLaboral483YPatronal', 'Cuota laboral (4.83%) y patronal (10.67%) · Decreto 295')
    : t('payroll.retencionDeIsrEnRelacionDe', 'Retención de ISR en relación de dependencia · régimen general');

  const lineas = data.lines || [];
  const empleado = t('payroll.headers.employee', 'Empleado');
  const totales = `${t('payroll.totales', 'Totales (')}${data.employeeCount || 0} ${t('payroll.empleados', 'empleados)')}`;
  const n = (v) => Number(v || 0);
  const bloques = isIgss ? [
    { titulo: title, moneda: [3, 4, 5],
      cabeceras: [empleado, 'DPI', 'NIT', t('payroll.headers.baseSalary', 'Salario base'), t('payroll.igssLaboral', 'IGSS laboral'), t('payroll.igssEmployer', 'IGSS patronal')],
      filas: lineas.map((l) => [l.name, l.dpi || '—', l.nit || '—', n(l.baseSalary), n(l.igssLaboral), n(l.igssPatronal)]),
      totales: [totales, '', '', n(data.totalBase), n(data.totalLaboral), n(data.totalPatronal)] },
    { cabeceras: [t('payroll.receipt.concept', 'Concepto'), t('common.amount', 'Monto')], moneda: [1],
      filas: [[t('payroll.totalAEnterarAlIgssLaboral', 'Total a enterar al IGSS (laboral + patronal):').replace(/:$/, ''), n(data.totalIgss)]] },
  ] : [
    { titulo: title, moneda: [2, 3, 4, 5],
      cabeceras: [empleado, 'NIT', t('payroll.salarioAnual', 'Salario anual'), t('payroll.rentaGravable', 'Renta gravable'), t('payroll.isrAnual', 'ISR anual'), t('payroll.headers.monthlyIsr', 'ISR mensual')],
      filas: lineas.map((l) => [l.name, l.nit || '—', n(l.annualSalary), n(l.taxableIncome), n(l.isrAnnual), n(l.isrMonthly)]),
      totales: [totales, '', null, null, n(data.totalIsrAnnual), n(data.totalIsrMonthly)] },
  ];
  const onPrint = () => imprimirReporte({ titulo: title, nota: subtitle, filtros: [[t('ledger.period', 'Período'), data.periodName]], bloques });
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 720, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{title} — {data.periodName || ''}</h3>
            <div className="meta" style={{ fontSize: 11, color: 'var(--muted)' }}>{subtitle}</div>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ overflow: 'auto', flex: 1 }}>
          <table className="tbl tbl-stack">
            <thead>
              {isIgss ? (
                <tr>
                  <th>{t('payroll.headers.employee', 'Empleado')}</th><th>DPI</th><th>NIT</th>
                  <th className="num">{t('payroll.headers.baseSalary', 'Salario base')}</th>
                  <th className="num">{t('payroll.igssLaboral', 'IGSS laboral')}</th>
                  <th className="num">{t('payroll.igssEmployer', 'IGSS patronal')}</th>
                </tr>
              ) : (
                <tr>
                  <th>{t('payroll.headers.employee', 'Empleado')}</th><th>NIT</th>
                  <th className="num">{t('payroll.salarioAnual', 'Salario anual')}</th>
                  <th className="num">{t('payroll.rentaGravable', 'Renta gravable')}</th>
                  <th className="num">{t('payroll.isrAnual', 'ISR anual')}</th>
                  <th className="num">{t('payroll.headers.monthlyIsr', 'ISR mensual')}</th>
                </tr>
              )}
            </thead>
            <tbody>
              {(data.lines || []).map((l, i) => isIgss ? (
                <tr key={i}>
                  <td>{l.name}</td>
                  <td className="code muted">{l.dpi || '—'}</td>
                  <td className="code muted">{l.nit || '—'}</td>
                  <td className="num">{Q(l.baseSalary)}</td>
                  <td className="num" style={{ color: 'var(--danger)' }}>{Q(l.igssLaboral)}</td>
                  <td className="num" style={{ color: 'var(--muted)' }}>{Q(l.igssPatronal)}</td>
                </tr>
              ) : (
                <tr key={i}>
                  <td>{l.name}</td>
                  <td className="code muted">{l.nit || '—'}</td>
                  <td className="num">{Q(l.annualSalary)}</td>
                  <td className="num">{Q(l.taxableIncome)}</td>
                  <td className="num">{Q(l.isrAnnual)}</td>
                  <td className="num" style={{ color: 'var(--danger)', fontWeight: 500 }}>{Q(l.isrMonthly)}</td>
                </tr>
              ))}
              {(data.lines || []).length === 0 && (
                <tr><td colSpan={6} className="empty">{t('payroll.sinEmpleadosEnElPeriodoGenera', 'Sin empleados en el período. Genera/procesa la planilla primero.')}</td></tr>
              )}
            </tbody>
            <tfoot>
              {isIgss ? (
                <tr style={{ fontWeight: 500, borderTop: '2px solid var(--border)' }}>
                  <td colSpan={3}>{t('payroll.totales', 'Totales (')}{data.employeeCount || 0} {t('payroll.empleados', 'empleados)')}</td>
                  <td className="num">{Q(data.totalBase)}</td>
                  <td className="num" style={{ color: 'var(--danger)' }}>{Q(data.totalLaboral)}</td>
                  <td className="num" style={{ color: 'var(--muted)' }}>{Q(data.totalPatronal)}</td>
                </tr>
              ) : (
                <tr style={{ fontWeight: 500, borderTop: '2px solid var(--border)' }}>
                  <td colSpan={4}>{t('payroll.totales', 'Totales (')}{data.employeeCount || 0} {t('payroll.empleados', 'empleados)')}</td>
                  <td className="num">{Q(data.totalIsrAnnual)}</td>
                  <td className="num" style={{ color: 'var(--danger)' }}>{Q(data.totalIsrMonthly)}</td>
                </tr>
              )}
            </tfoot>
          </table>
          {isIgss && (
            <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 'var(--r-md)', fontSize: 12 }}>
              {t('payroll.totalAEnterarAlIgssLaboral', 'Total a enterar al IGSS (laboral + patronal):')} <strong className="mono">{Q(data.totalIgss)}</strong>
            </div>
          )}
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
          <Button icon="print" onClick={onPrint}>{t('common.print', 'Imprimir')}</Button>
        </div>
      </div>
    </div>
  );
}

// ── Recibo de sueldo ────────────────────────────────────────────────────────
function ReciboSueldo({ emp, period }) {
  const { t } = useTranslation();
  const c = emp.calc || calcPayroll(emp);
  const [empresa, setEmpresa] = useState('');
  useEffect(() => { ajustesDeEmpresa().then((a) => setEmpresa(razonSocial(a))); }, []);
  return (
    <div style={{
      width:360, background:'white', color:'#111',
      fontFamily:'var(--font-mono)', fontSize:11,
      padding:'20px 18px', borderRadius:8,
      boxShadow:'0 10px 40px rgba(0,0,0,0.18)',
    }}>
      <div style={{textAlign:'center', marginBottom:14}}>
        <div style={{fontWeight: 500, fontSize:14, letterSpacing:'0.06em'}}>{empresa}</div>
        <div style={{fontSize: 11, color:'#555', marginTop:2, lineHeight:1.5}}>
          {t('payroll.receipt.title', 'Recibo de sueldo').toUpperCase()}
        </div>
      </div>
      <div style={{borderTop:'1px dashed #bbb', margin:'10px 0'}}/>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:4}}>
        <span style={{color:'#666'}}>{t('payroll.headers.period', 'Período')}</span><span style={{fontWeight: 500}}>{period}</span>
      </div>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:4}}>
        <span style={{color:'#666'}}>{t('payroll.headers.employee', 'Empleado')}</span><span style={{fontWeight: 500, maxWidth:200, textAlign:'right'}}>{emp.name}</span>
      </div>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:4}}>
        <span style={{color:'#666'}}>{t('payroll.headers.position', 'Puesto')}</span><span>{emp.pos}</span>
      </div>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:4}}>
        <span style={{color:'#666'}}>DPI</span><span>{emp.dpi}</span>
      </div>
      <div style={{borderTop:'1px dashed #bbb', margin:'10px 0'}}/>

      {/* Devengado */}
      <div style={{fontWeight: 500, fontSize: 11, letterSpacing:'0.08em', marginBottom:6}}>{t('payroll.receipt.earned', 'Devengado').toUpperCase()}</div>
      {[
        [t('payroll.headers.baseSalary', 'Salario base'), c.base],
        [t('payroll.incentiveBonus', 'Bonificación incentivo'), c.bon],
      ].map(([l,v]) => (
        <div key={l} style={{display:'flex', justifyContent:'space-between', marginBottom:3}}>
          <span style={{color:'#444'}}>{l}</span>
          <span>{Q(v)}</span>
        </div>
      ))}
      <div style={{display:'flex', justifyContent:'space-between', fontWeight: 500, borderTop:'1px solid #ddd', paddingTop:4, marginTop:4, marginBottom:10}}>
        <span>{t('payroll.receipt.totalEarned', 'Total devengado')}</span><span>{Q(c.base + c.bon)}</span>
      </div>

      {/* Deducciones */}
      <div style={{fontWeight: 500, fontSize: 11, letterSpacing:'0.08em', marginBottom:6}}>{t('payroll.receipt.deducted', 'Deducciones').toUpperCase()}</div>
      {[
        [t('payroll.igssEmployee483', 'IGSS empleado (4.83%)'), c.igssE],
        [t('payroll.isrMonthlyRetained', 'ISR mensual retenido'), c.isrM],
      ].map(([l,v]) => (
        <div key={l} style={{display:'flex', justifyContent:'space-between', marginBottom:3}}>
          <span style={{color:'#444'}}>{l}</span>
          <span style={{color:'#c00'}}>−{Q(v)}</span>
        </div>
      ))}
      <div style={{display:'flex', justifyContent:'space-between', fontWeight: 500, borderTop:'1px solid #ddd', paddingTop:4, marginTop:4, marginBottom:10}}>
        <span>{t('payroll.receipt.totalDeducted', 'Total deducciones')}</span><span style={{color:'#c00'}}>−{Q(c.deducc)}</span>
      </div>

      <div style={{borderTop:'2px solid #111', margin:'10px 0'}}/>
      <div style={{display:'flex', justifyContent:'space-between', fontWeight: 500, fontSize: 16}}>
        <span>{t('payroll.receipt.net', 'Líquido a pagar').toUpperCase()}</span><span style={{color:'#15803d'}}>{Q(c.neto)}</span>
      </div>
      <div style={{borderTop:'2px solid #111', margin:'10px 0'}}/>

      <div style={{fontSize: 11, color:'#888', marginTop:10, lineHeight:1.6}}>
        {t('payroll.igssEmployer1067', 'IGSS patronal (10.67%)')}: {Q(c.igssP)}<br/>
        {t('payroll.receipt.taxable', 'Renta gravable anual estimada')}: {Q(c.rentaGraba)}<br/>
        {t('payroll.receipt.yearlyIsr', 'ISR anual estimado')}: {Q(c.isrAnual)}<br/>
        <br/>
        {t('payroll.receipt.signature', 'Firma del empleado')}: _________________________
      </div>
    </div>
  );
}
