// Rentabilidad de proyectos: dónde se ganó más y dónde menos.
//
// Los números salen del backend, que es el único que sabe restar material
// pendiente, cargos de cotizaciones no aprobadas y órdenes de compra vivas.
// Recalcular aquí volvería a abrir la brecha entre esta pantalla y /projects.
import React, { useCallback, useEffect, useState } from 'react';
import Autocomplete from './Autocomplete.jsx';
import Icon from './Icon.jsx';
import StatCard from './StatCard.jsx';
import { getProjectProfitability } from '../api/reports.js';
import { CompositionBars, DistributionChart, CashflowSeriesChart } from './ProjectInsightCharts.jsx';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PCT = (v) => `${Number(v || 0).toFixed(1)}%`;

const ESTADOS = [
  { value: 'closed', get label() { return i18n.t('profitability.soloFinalizados', 'Solo finalizados'); } },
  { value: 'closed,open', get label() { return i18n.t('profitability.finalizadosYEnCurso', 'Finalizados y en curso'); } },
  { value: 'all', get label() { return i18n.t('common.all', 'Todos'); } },
];

export default function ProjectProfitabilityPanel({ pushToast, onDatos }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [filtros, setFiltros] = useState({ limit: 5, orderBy: 'amount', status: 'closed' });
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const set = (k, v) => setFiltros((f) => ({ ...f, [k]: v }));
  const ORDENES = [{ id: 'amount', name: t('profitability.gananciaEnQuetzales', 'Ganancia en quetzales') }, { id: 'percent', name: t('profitability.margenPorcentual', 'Margen porcentual') }];

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const d = await getProjectProfitability(filtros);
      setDatos(d);
      // El boton de exportar vive en la cabecera de /reports, fuera de este
      // panel; se le pasa lo cargado para que pueda volcarlo sin repetir la
      // llamada ni duplicar los filtros.
      onDatos?.({ ...d, filtros: [
        [t('profitability.proyectos', 'Proyectos'), ESTADOS.find((e) => e.value === filtros.status)?.label],
        [t('profitability.ordenarPor', 'Ordenar por'), ORDENES.find((o) => o.id === filtros.orderBy)?.name],
        [t('profitability.cuantos', 'Cuántos'), `Top ${filtros.limit}`],
      ] });
    }
    catch (error) { pushToast?.(t('profitability.noSePudoCargarLaRentabilidad', 'No se pudo cargar la rentabilidad: {{message}}', { message: error.message }), 'danger'); }
    finally { setCargando(false); }
  }, [filtros, pushToast, onDatos, t]);

  useEffect(() => { cargar(); }, [cargar]);

  const porPorcentaje = filtros.orderBy === 'percent';
  const abrirProyecto = (fila) => navigate('/projects', { state: { openProjectId: fila.projectId } });

  const tabla = (titulo, icono, color, filas) => (
    <div className="card">
      <div className="card-head">
        <h3><Icon name={icono} size={14} style={{ color, verticalAlign: '-2px', marginRight: 4 }} /> {titulo}</h3>
      </div>
      <div className="card-body flush">
        <table className="mtable">
          <thead><tr>
            <th>{t('common.project', 'Proyecto')}</th>
            <th>{t('common.client', 'Cliente')}</th>
            <th className="r">{t('profitability.contratado', 'Contratado')}</th>
            <th className="r">{t('profitability.ejecutado', 'Ejecutado')}</th>
            <th className="r">{t('common.margin', 'Margen')}</th>
            <th className="r">%</th>
          </tr></thead>
          <tbody>
            {filas.length === 0 && (
              <tr><td colSpan={6}><div className="empty" style={{ padding: 20 }}>{t('profitability.sinProyectosQueCumplanElFiltro', 'Sin proyectos que cumplan el filtro')}</div></td></tr>
            )}
            {filas.map((f) => (
              <tr key={f.projectId} style={{ cursor: 'pointer' }} onClick={() => abrirProyecto(f)}>
                <td>
                  <div style={{ fontWeight: 500 }}>{f.name}</div>
                  <div className="sku muted">{f.code}</div>
                </td>
                <td>{f.clientName || '—'}</td>
                <td className="r num muted">{Q(f.contracted)}</td>
                <td className="r num muted">{Q(f.executed)}</td>
                <td className="r num" style={{ fontWeight: 500, color: Number(f.margin) < 0 ? 'var(--danger)' : 'var(--success)' }}>
                  {Q(f.margin)}
                </td>
                <td className="r num" style={{ color: Number(f.marginPct) < 0 ? 'var(--danger)' : 'inherit' }}>
                  {PCT(f.marginPct)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <>
      <div className="toolbar rentab-toolbar">
        <div className="field-group">
          <label className="field-label">{t('profitability.ordenarPor', 'Ordenar por')}</label>
          <Autocomplete value={filtros.orderBy}
            onChange={(id) => set('orderBy', id == null ? '' : String(id))}
            options={ORDENES}
            allowClear={false}
            emptyText={t('common.noMatches', 'Sin coincidencias')}
            aria-label={t('profitability.ordenarPor', 'Ordenar por')} />
        </div>
        <div className="field-group">
          <label className="field-label">{t('profitability.proyectos', 'Proyectos')}</label>
          <Autocomplete value={filtros.status} onChange={(id) => set('status', id == null ? '' : String(id))}
            options={ESTADOS.map((o) => ({ id: o.value, name: o.label }))}
            allowClear={false} emptyText={t('profitability.sinOpciones', 'Sin opciones')} aria-label={t('profitability.proyectos', 'Proyectos')} />
        </div>
        <div className="field-group">
          <label className="field-label">{t('profitability.cuantos', 'Cuántos')}</label>
          <Autocomplete value={String(filtros.limit)} onChange={(id) => set('limit', Number(id) || 5)}
            options={[3, 5, 10, 20].map((n) => ({ id: String(n), name: `Top ${n}` }))}
            allowClear={false} emptyText={t('profitability.sinOpciones', 'Sin opciones')} aria-label={t('profitability.cuantos', 'Cuántos')} />
        </div>
      </div>

      {cargando && <div className="muted body-small" style={{ padding: '8px 0' }}>{t('profitability.cargandoRentabilidad', 'Cargando rentabilidad…')}</div>}

      {!cargando && datos && (
        <>
          <div className="stat-grid">
            <StatCard icon="box" tone="pri" label={t('profitability.proyectosEvaluados', 'Proyectos evaluados')} value={datos.evaluated}
              foot={datos.statusFilter === 'closed' ? t('profitability.soloFinalizados', 'Solo finalizados') : datos.statusFilter === 'all' ? t('profitability.todosLosEstados', 'Todos los estados') : datos.statusFilter} />
            <StatCard icon="cash" tone="sec" label={t('profitability.margenAcumulado', 'Margen acumulado')} value={Q(datos.totalMargin)}
              valueColor={Number(datos.totalMargin) < 0 ? 'var(--danger)' : 'var(--success)'} />
            <StatCard icon="chart" tone="ter" label={t('profitability.margenPromedio', 'Margen promedio')} value={PCT(datos.avgMarginPct)} />
          </div>

          {/* Un proyecto sin monto contratado no compite: el porcentaje seria una
              division por cero y en quetzales aparentaria una perdida del tamanio
              de su costo. Se avisa para que su ausencia no parezca un error. */}
          {datos.evaluated === 0 && (
            <div className="cfg-hint" style={{ marginBottom: 16 }}>
              {t('profitability.ningunProyectoCumpleElFiltroPor', 'Ningún proyecto cumple el filtro. Por defecto solo entran los finalizados, porque un proyecto en curso tiene el margen a medio cocinar. Cambia el filtro para incluir los que están en marcha.')}
            </div>
          )}

          <div className="grid-2 rentab-grid" data-tour="rep-projects">
            {tabla(porPorcentaje ? t('profitability.bestPct', 'Mejor margen %') : t('profitability.best', 'Donde más gané'), 'chart', 'var(--success)', datos.best || [])}
            {tabla(porPorcentaje ? t('profitability.worstPct', 'Peor margen %') : t('profitability.worst', 'Donde menos gané'), 'alert', 'var(--warning)', datos.worst || [])}
          </div>

          {/* Las tablas dicen QUIÉN; estas tres dicen POR QUÉ: en qué se fue el
              dinero, cómo se reparten los márgenes y si el conjunto de
              proyectos se está financiando solo. */}
          <div className="grid-2 rentab-grid" style={{ marginTop: 12 }}>
            <div className="card">
              <div className="card-head"><h3>{t('profitability.enQueSeFueElGasto', 'En qué se fue el gasto')}</h3></div>
              <div className="card-body"><CompositionBars slices={datos.composition} /></div>
            </div>
            <div className="card">
              <div className="card-head"><h3>{t('profitability.comoSeRepartenLosMargenes', 'Cómo se reparten los márgenes')}</h3></div>
              <div className="card-body"><DistributionChart buckets={datos.distribution} /></div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="card-head">
              <h3>{t('profitability.cobrosContraGastos', 'Cobros contra gastos')}</h3>
              <span className="body-small muted">{t('profitability.acumuladoDeTodosLosProyectosDel', 'Acumulado de todos los proyectos del filtro')}</span>
            </div>
            <div className="card-body"><CashflowSeriesChart points={datos.cashflow} /></div>
          </div>
        </>
      )}
    </>
  );
}
