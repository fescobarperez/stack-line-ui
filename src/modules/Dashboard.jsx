// Stackline — DashboardModule (ES module)
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import FelFlag from '../components/FelFlag.jsx';
import { useAncho } from '../hooks/useAncho.js';
import { useDashboard } from '../hooks/useDashboard.js';
import { fechaHoraISO, hoyISO } from '../lib/fechas.js';
import { textoFel } from '../lib/billing.js';
import { marcasEje, montoCorto, variacionTicketSemanal } from '../lib/indicadores.js';
import { pctTexto } from '../lib/margen.js';
import { screenEnabled } from '../lib/modules.js';
import { useTourScreen } from '../tours/TourContext.js';
// Stackline — Dashboard module
import React, { useState, useMemo } from 'react';
import { idiomaFechas, nombreMesCorto } from '../i18n/meses.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { useTranslation } from 'react-i18next';
import { ultimosDias } from '../lib/encabezado.js';
function Sparkline({ data, color = "currentColor", height = 32, width = 100 }) {
  if (!data || !data.length) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(' ');
  const areaPts = `0,${height} ${pts} ${width},${height}`;
  return (
    <svg width={width} height={height} style={{display:'block'}}>
      <polygon points={areaPts} fill={color} opacity="0.08"/>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5"/>
    </svg>
  );
}

function AreaChart({ data, accent = "var(--accent)" }) {
  const { t } = useTranslation();
  // Se dibuja al ancho que tiene en pantalla. Con una medida fija, en el teléfono se encogía
  // entera y las letras no se leían.
  const [ref, w] = useAncho(800);
  const h = 220;   // el alto de .chart-area
  const pad = { l: 40, r: 18, t: 12, b: 28 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  // Sin datos (cargando, backend sin respuesta o un solo día sin ventas): evita el crash por pts vacío.
  if (!data?.length || (data.length === 1 && !Number(data[0].total))) {
    return (
      <svg className="chart-area" ref={ref} viewBox={`0 0 ${w} ${h}`}>
        <text x={w/2} y={h/2} textAnchor="middle">{t('dashboard.sinDatos', 'Sin datos')}</text>
      </svg>
    );
  }
  const marcas = marcasEje(data.map(d => Number(d.total) || 0));
  const max = marcas[0][0];
  const min = marcas.at(-1)[0];
  const yDe = (v) => pad.t + innerH - (v - min) / (max - min) * innerH;
  // Un solo día (hoy, o el mes en curso el día 1) no hace línea: queda su punto al centro.
  const xDe = (i) => pad.l + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2);
  const pts = data.map((d, i) => [xDe(i), yDe(Number(d.total) || 0)]);
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length-1][0]} ${yDe(0)} L ${pts[0][0]} ${yDe(0)} Z`;
  // Cada punto es un día («2026-12-27») o un mes («2026-12»). Se rotulan los que quepan sin
  // encimarse, contando desde el último: así el más reciente siempre dice de cuándo es.
  const meses = data[0].d.length === 7;
  const cada = Math.max(1, Math.ceil(((data.length - 1) * (meses ? 32 : 56)) / innerW));
  return (
    <svg className="chart-area" ref={ref} viewBox={`0 0 ${w} ${h}`}>
      <defs>
        <linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.22"/>
          <stop offset="100%" stopColor={accent} stopOpacity="0"/>
        </linearGradient>
      </defs>
      {/* y grid */}
      {marcas.map(([valor, texto]) => (
        <g key={valor}>
          <line x1={pad.l} x2={w - pad.r} y1={yDe(valor)} y2={yDe(valor)} stroke="var(--border)" strokeWidth="1" strokeDasharray={valor ? '2,3' : ''} />
          <text x={pad.l - 6} y={yDe(valor) + 4} textAnchor="end">{texto}</text>
        </g>
      ))}
      {/* x labels */}
      {data.map((d, i) => (data.length - 1 - i) % cada === 0 && (
        <text key={i} x={xDe(i)} y={h - 9} textAnchor="middle">
          {meses ? nombreMesCorto(Number(d.d.slice(5)) - 1) : d.d.slice(5)}
        </text>
      ))}
      <path d={areaPath} fill="url(#areaGrad)"/>
      <path d={linePath} fill="none" stroke={accent} strokeWidth="1.8"/>
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r={i === pts.length - 1 ? 3.5 : 0} fill="var(--bg)" stroke={accent} strokeWidth="1.8"/>
      ))}
    </svg>
  );
}

function DonutChart({ data, size = 160 }) {
  // Mismo problema que en AreaChart: sin datos la suma es 0 y cada arco sale
  // con coordenadas NaN. Se dibuja un aro vacío en vez de una figura rota.
  const total = (data || []).reduce((s, d) => s + (Number(d.pct) || 0), 0);
  if (!total) {
    const rr = size / 2 - 12;
    return (
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={rr} fill="none"
          stroke="var(--border)" strokeWidth="14" />
      </svg>
    );
  }
  const r = size / 2 - 12;
  const cx = size / 2;
  const cy = size / 2;
  const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
  let acc = 0;
  return (
    <svg width={size} height={size}>
      {data.map((d, i) => {
        const start = acc / total * Math.PI * 2 - Math.PI/2;
        acc += d.pct;
        const end = acc / total * Math.PI * 2 - Math.PI/2;
        const x1 = cx + r * Math.cos(start);
        const y1 = cy + r * Math.sin(start);
        const x2 = cx + r * Math.cos(end);
        const y2 = cy + r * Math.sin(end);
        const largeArc = end - start > Math.PI ? 1 : 0;
        return (
          <path
            key={i}
            d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
            fill={colors[i % colors.length]}
            stroke="var(--surface)"
            strokeWidth="2"
          />
        );
      })}
      <circle cx={cx} cy={cy} r={r * 0.55} fill="var(--surface)"/>
      <text x={cx} y={cy - 2} textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="var(--muted)">TOTAL</text>
      <text x={cx} y={cy + 14} textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--text)">{montoCorto(data.reduce((s, d) => s + (Number(d.total) || 0), 0))}</text>
    </svg>
  );
}

function DashboardModule({ pushToast }) {
  const { t } = useTranslation();
  const [range, setRange] = useState('14d');
  const daysFor = { hoy: 1, '7d': 7, '14d': 14, '30d': 30, '90d': 90 };
  const { data, loading, error } = useDashboard(daysFor[range] || 14);
  const { salesTrend, salesByCat, topProducts, recentTickets, lowStock, branchSales, paymentSales } = data;
  const expiringSoon = [];
  const felEnabled = screenEnabled('fel');

  // Para el recorrido guiado (tours/dashboard.js). Aquí no se captura nada: nunca hay trabajo a medias.
  useTourScreen({
    busy: false,
    sinDatos: !loading && !error && recentTickets.length === 0,
    conProductos: topProducts.length > 0,
    conAlertas: lowStock.length > 0,
    conTickets: recentTickets.length > 0,
  });

  const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const Qs = Q;

  const today = salesTrend[salesTrend.length - 1] || { total: 0, tickets: 0 };
  const yesterday = salesTrend[salesTrend.length - 2] || { total: 0, tickets: 0 };
  const deltaToday = yesterday.total ? ((today.total - yesterday.total) / yesterday.total * 100).toFixed(1) : '0.0';

  const totalSales = salesTrend.reduce((s, d) => s + d.total, 0);
  const totalTickets = salesTrend.reduce((s, d) => s + d.tickets, 0);
  const avgTicket = totalTickets ? totalSales / totalTickets : 0;
  const varTicket = variacionTicketSemanal(salesTrend);
  const dias = daysFor[range] || 14;
  const textoRango = dias === 1 ? t('dashboard.kpis.today', 'Hoy') : t('dashboard.kpis.lastDays', 'Últimos {{days}} días', { days: dias });

  // Saludo con contexto (copy M3)
  const now = new Date();
  const greeting = now.getHours() < 12 ? t('dashboard.buenosDias', 'Buenos días') : now.getHours() < 19 ? t('dashboard.buenasTardes', 'Buenas tardes') : t('dashboard.buenasNoches', 'Buenas noches');
  let firstName = '';
  try { firstName = (JSON.parse(sessionStorage.getItem('maya_session'))?.user?.name || '').split(' ')[0]; } catch { firstName = ''; }
  const longDate = now.toLocaleDateString(idiomaFechas(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const hhmm = now.toLocaleTimeString(idiomaFechas(), { hour: '2-digit', minute: '2-digit', hour12: true });

  const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

  // Un renglón de texto libre (anticipo, mano de obra) no tiene producto ni categoría.
  const nombreCategoria = (c) => c.cat || t('dashboard.sinCategoria', 'Sin categoría');

  const rangeLabels = [['hoy', t('dashboard.kpis.today', 'Hoy')], ['7d', t('dashboard.ranges.7d', '7 días')], ['14d', t('dashboard.ranges.14d', '14 días')], ['30d', t('dashboard.ranges.30d', '30 días')]];

  // Todas las tarjetas del rango elegido, cada una en su tabla (y completas: aquí se ven las primeras).
  const bloques = () => [
    { titulo: t('reports.resumen', 'Resumen'), cabeceras: [t('reports.indicador', 'Indicador'), t('reports.valor', 'Valor')], filas: [
      [t('reports.ventasTotalesQ', 'Ventas totales (Q)'), totalSales],
      [t('reports.ticketsEmitidos', 'Tickets emitidos'), totalTickets],
      [t('reports.ticketPromedioQ', 'Ticket promedio (Q)'), avgTicket],
      [t('dashboard.alertasDeStock', 'Alertas de stock'), lowStock.length],
    ] },
    { titulo: t('dashboard.charts.salesByDay', 'Tendencia de ventas'), moneda: [1],
      cabeceras: [t('common.date', 'Fecha'), t('reports.ventasQ', 'Ventas (Q)'), t('reports.tickets', 'Tickets')],
      filas: salesTrend.map((d) => [d.d, d.total, d.tickets]), totales: [t('common.total', 'Total'), totalSales, totalTickets] },
    { titulo: t('dashboard.charts.salesByCategory', 'Ventas por categoría'), moneda: [1],
      cabeceras: [t('common.category', 'Categoría'), t('reports.totalQ', 'Total (Q)'), '%'],
      filas: salesByCat.map((c) => [nombreCategoria(c), c.total, c.pct]),
      totales: [t('common.total', 'Total'), salesByCat.reduce((s, c) => s + c.total, 0), null] },
    { titulo: t('dashboard.charts.topProducts', 'Productos más vendidos'), moneda: [3],
      cabeceras: ['SKU', t('common.product', 'Producto'), t('reports.unidades', 'Unidades'), t('reports.ventasQ', 'Ventas (Q)')],
      filas: topProducts.map((p) => [p.sku, p.name, p.qty, p.total]) },
    { titulo: t('reports.ventasPorSucursal', 'Ventas por sucursal'), moneda: [1],
      cabeceras: [t('common.branch', 'Sucursal'), t('reports.totalQ', 'Total (Q)')],
      filas: branchSales.map((b) => [b.name, b.sales]) },
    { titulo: t('dashboard.metodosDePago', 'Métodos de pago'), moneda: [1],
      cabeceras: [t('reports.metodo', 'Método'), t('reports.totalQ', 'Total (Q)'), '%'],
      filas: paymentSales.map((p) => [etiquetaMetodoPago(p.method, t), p.total, p.pct]),
      totales: [t('common.total', 'Total'), paymentSales.reduce((s, p) => s + p.total, 0), null] },
    { titulo: t('dashboard.alertasDeStock', 'Alertas de stock'),
      cabeceras: ['SKU', t('common.product', 'Producto'), t('exportar.existencias', 'Existencias'), t('exportar.minimo', 'Mínimo')],
      filas: lowStock.map((p) => [p.sku, p.name, p.stock, p.min]) },
    { titulo: t('dashboard.sections.recentTickets', 'Tickets recientes'), moneda: [4],
      cabeceras: [t('dashboard.headers.ticket', 'Ticket'), t('common.date', 'Fecha'), t('common.branch', 'Sucursal'), t('dashboard.headers.payment', 'Pago'), t('reports.totalQ', 'Total (Q)'), ...(felEnabled ? ['FEL'] : [])],
      filas: recentTickets.map((tk) => [tk.id, fechaHoraISO(tk.date).slice(0, 16), tk.branch || '', etiquetaMetodoPago(tk.pay, t), tk.total, ...(felEnabled ? [tk.fel ? textoFel(tk.fel, t) : ''] : [])]) },
  ];

  return (
    <div className="page dash">
      <div className="page-head">
        <div className="grow">
          <h1 className="headline-large">{greeting}{firstName ? `, ${firstName}` : ''}</h1>
          <p className="body-large supporting">{t('dashboard.resumenOperativo', 'Resumen operativo ·')} {longDate} · {hhmm}</p>
        </div>
        <div className="actions">
          <div className="slide-seg" data-tour="dash-range">
            {rangeLabels.map(([id, lbl]) => (
              <button key={id} className={`chip ${range === id ? 'active' : ''}`} onClick={() => setRange(id)}>
                {lbl}
              </button>
            ))}
            <SlideIndicator />
          </div>
          <ExportMenu data-tour="dash-export" disabled={loading || !!error} nombre={`dashboard-${range}-${hoyISO()}`} titulo={t('exportar.resumenOperativo', 'Resumen operativo')}
            filtros={[[t('ledger.period', 'Período'), ultimosDias(dias)]]} bloques={bloques} pushToast={pushToast} />
        </div>
      </div>

      {/* KPI cards */}
      <div className="kpi-grid" data-tour="dash-figures">
        <StatCard
          icon="cash" tone="pri" size="display"
          label={t('dashboard.kpis.salesToday', 'Ventas del día')}
          value={Qs(today.total)}
          trend={{ dir: deltaToday >= 0 ? 'up' : 'down', icon: deltaToday >= 0 ? 'arrowUp' : 'arrowDown', label: `${Math.abs(deltaToday)} %` }}
          foot={t('dashboard.vsAyer', 'vs. ayer')}
        />
        <StatCard
          icon="receipt" tone="ter" size="display"
          label={t('dashboard.kpis.transactions', 'Tickets emitidos')}
          value={today.tickets}
          foot={t('dashboard.ticketProm', 'ticket prom. {{avgTicket}}', { avgTicket: Q(avgTicket) })}
        />
        <StatCard
          icon="chart" tone="sec" size="display"
          label={t('dashboard.kpis.avgTicket', 'Ticket promedio')}
          value={Q(avgTicket)}
          trend={varTicket == null ? null : { dir: varTicket >= 0 ? 'up' : 'down', icon: varTicket >= 0 ? 'arrowUp' : 'arrowDown', label: pctTexto(Math.abs(varTicket)) }}
          foot={varTicket != null
            ? t('dashboard.kpis.weekVsPrevious', 'últimos 7 días vs. los 7 anteriores')
            : textoRango}
        />
        <StatCard
          icon="alert" tone="err" size="display"
          label={t('dashboard.alertasDeStock', 'Alertas de stock')}
          value={lowStock.length}
          trend={{ dir: 'down', icon: 'alert', label: t('dashboard.bajoMinimo', '{{n}} bajo mínimo', { n: lowStock.length }) }}
        />
      </div>

      {/* Row 1: Chart + Donut */}
      <div className="grid-2">
        <div className="card card-elevated">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.charts.salesByDay', 'Tendencia de ventas')}</h2>
              <p className="body-medium supporting">{t('dashboard.ultimos', 'Últimos')} {daysFor[range] || 14} {t('dashboard.diasTodasLasSucursales', 'días · todas las sucursales')}</p>
            </div>
            <Button variant="ghost">{t('common.viewDetail', 'Ver detalle')}</Button>
          </div>
          <div className="card-body" data-tour="dash-trend">
            <AreaChart data={salesTrend} accent="var(--chart-1)"/>
          </div>
        </div>
        <div className="card card-elevated">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.charts.salesByCategory', 'Ventas por categoría')}</h2>
              <p className="body-medium supporting">{textoRango}</p>
            </div>
          </div>
          <div className="card-body">
            <div style={{display:'grid', placeItems:'center', padding:'8px 0 4px'}}>
              <DonutChart data={salesByCat} size={180}/>
            </div>
            <div className="legend">
              {salesByCat.map((c, i) => (
                <div key={i} className="legend-row">
                  <span className="legend-sw" style={{background: colors[i % colors.length]}}/>
                  <span className="legend-nm body-medium">{nombreCategoria(c)}</span>
                  <span className="legend-val label-large">{c.pct} %</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Top products + Alerts */}
      <div className="grid-2">
        <div className="card card-outlined">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.charts.topProducts', 'Productos más vendidos')}</h2>
              <p className="body-medium supporting">{t('dashboard.porIngreso', 'Por ingreso')} · {textoRango}</p>
            </div>
            <Button icon="filter" variant="tonal">{t('common.filter', 'Filtrar')}</Button>
          </div>
          <div className="card-body flush" data-tour="dash-products">
            <table className="tbl-stack">
              <thead>
                <tr>
                  <th style={{width:'44%'}}>{t('dashboard.headers.product', 'Producto')}</th>
                  <th className="r">{t('dashboard.unid', 'Unid.')}</th>
                  <th className="r">{t('common.total', 'Total')}</th>
                  <th className="r">∆</th>
                  <th style={{width:'18%'}}>Stock</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.slice(0,6).map((p) => {
                  const maxQty = Math.max(...topProducts.map(x => x.qty)) || 1;
                  const pctBar = Math.max(0, Math.round((p.qty / maxQty) * 100));
                  return (
                    <tr key={p.sku}>
                      <td className="stack-title"><div className="cell-stack"><span className="nm">{p.name}</span><span className="sku">{p.sku}</span></div></td>
                      <td className="r num" data-label={t('dashboard.unid', 'Unid.')}>{p.qty}</td>
                      <td className="r num" data-label={t('common.total', 'Total')}>{Q(p.total)}</td>
                      <td className="r num" data-label="∆" style={{color: p.trend.startsWith('+') ? 'var(--md-success)' : 'var(--md-error)'}}>{p.trend}</td>
                      <td className="hide-phone"><div className="prog"><i style={{width:`${pctBar}%`}}/></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card card-filled">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.sections.inventoryAlerts', 'Requiere atención')}</h2>
              <p className="body-medium supporting">{lowStock.length} {t('dashboard.alertasActivas', 'alertas activas')}</p>
            </div>
          </div>
          <div className="list" data-tour="dash-alerts">
            {lowStock.slice(0,5).map(p => (
              <div key={p.sku} className="list-item">
                <div className="list-lead err"><Icon name="alert" size={20}/></div>
                <div className="list-txt">
                  <div className="h title-medium">{p.name}</div>
                  <div className="s body-small">{p.stock} {t('dashboard.unidMinimo', 'unid. · mínimo')} {p.min}</div>
                </div>
                <div className="list-trail label-large">{p.stock - p.min}</div>
              </div>
            ))}
          </div>
          <div className="divider"/>
          <div style={{padding:'12px 16px', display:'flex', justifyContent:'flex-end', gap:8}}>
            <Button variant="ghost">{t('dashboard.descartarTodo', 'Descartar todo')}</Button>
            <Button variant="tonal">{t('dashboard.verTodas', 'Ver todas')}</Button>
          </div>
        </div>
      </div>

      {/* Row 3: Payment methods + Recent tickets */}
      <div className="grid-2b">
        <div className="card card-outlined">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.metodosDePago', 'Métodos de pago')}</h2>
              <p className="body-medium supporting">{textoRango}</p>
            </div>
          </div>
          <div className="card-body">
            <div style={{display:'flex', flexDirection:'column', gap:20}}>
              {paymentSales.length === 0 && <div className="empty">{t('reports.sinVentasEnElPeriodo', 'Sin ventas en el período')}</div>}
              {paymentSales.map(({ method, total, pct }, i) => (
                <div key={method}>
                  <div style={{display:'flex', justifyContent:'space-between', marginBottom:8}}>
                    <span className="label-large">{etiquetaMetodoPago(method, t)}</span>
                    <span className="label-large num">{Q(total)} · {pct} %</span>
                  </div>
                  <div className={i === 1 ? 'prog ter' : 'prog'}><i style={{width:`${pct}%`}}/></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card card-outlined">
          <div className="card-head">
            <div className="grow">
              <h2 className="title-large">{t('dashboard.sections.recentTickets', 'Tickets recientes')}</h2>
              <p className="body-medium supporting">{t('dashboard.sections.recentTransactions', 'Últimas transacciones')}</p>
            </div>
            <Button variant="ghost">{t('dashboard.verTodos', 'Ver todos')}</Button>
          </div>
          <div className="card-body flush" data-tour="dash-tickets">
            <table className="tbl-stack">
              <thead>
                <tr>
                  <th>{t('dashboard.headers.ticket', 'Ticket')}</th>
                  <th>{t('dashboard.headers.time', 'Hora')}</th>
                  <th>{t('dashboard.headers.payment', 'Pago')}</th>
                  <th className="r">{t('common.total', 'Total')}</th>
                  {felEnabled && <th>FEL</th>}
                </tr>
              </thead>
              <tbody>
                {recentTickets.slice(0,6).map(tk => (
                  <tr key={tk.id}>
                    <td className="num stack-title">{tk.total < 0 ? tk.id : tk.id.slice(-6)}</td>
                    <td className="num" data-label={t('dashboard.headers.time', 'Hora')}>{fechaHoraISO(tk.date).slice(11, 16)}</td>
                    <td data-label={t('dashboard.headers.payment', 'Pago')}>{etiquetaMetodoPago(tk.pay, t)}</td>
                    <td className="r num" data-label={t('common.total', 'Total')}>{Q(tk.total)}</td>
                    {felEnabled && <td data-label="FEL">{tk.fel ? <FelFlag row={tk.fel} /> : '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  );
}

export default DashboardModule;
export { Sparkline, AreaChart, DonutChart };
