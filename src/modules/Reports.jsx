// Stackline — ReportsModule (ES module)
// Ventas/Rentabilidad/Fiscal: /api/reports/sales (hook useReports). Compras: hooks
// usePurchaseOrders/useSuppliers. Caja: historial inline (sin endpoint de cierres).
import { AreaChart } from './Dashboard.jsx';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import { SIN_DATO } from '../lib/exportar.js';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import { useReports } from '../hooks/useReports.js';
import { usePurchaseOrders } from '../hooks/useOperations.js';
import { useSuppliers } from '../hooks/useMasters.js';
import ProjectProfitabilityPanel from '../components/ProjectProfitabilityPanel.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import React, { useState as useStateRpt } from 'react';
import { useTranslation } from 'react-i18next';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { useTaxRate } from '../hooks/useOperations.js';
import { diasDesde, fechaISO, hoyISO, mesActual } from '../lib/fechas.js';
import { estadoDe } from '../lib/estados.js';
import { ultimosDias } from '../lib/encabezado.js';
import { porMes } from '../lib/indicadores.js';
import { nombreMes } from '../i18n/meses.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const Qs = Q;
const DIAS_FIJOS = { hoy: 1, '7d': 7, '14d': 14, '30d': 30, '90d': 90 };
// El mes y el año en curso (MTD y YTD) van desde su día 1 hasta hoy.
const diasDe = (rango) => DIAS_FIJOS[rango] ?? diasDesde(rango === 'mtd' ? `${mesActual()}-01` : `${mesActual().slice(0, 4)}-01-01`);
// Cuántas ventas se pintan en la tabla de detalle antes de recortar.
const MAX_DETALLE = 200;

function ReportsModule({ pushToast }) {
  const { t } = useTranslation();
  const [section, setSection] = useStateRpt('ventas');
  const [range, setRange] = useStateRpt('30d');

  const dias = diasDe(range);
  const enCurso = { mtd: t('reports.mesEnCurso', 'Mes en curso'), ytd: t('reports.anioEnCurso', 'Año en curso') }[range];
  const { data: rpt, source, loading, error } = useReports(dias);
  // La tendencia del año en curso va por mes: por día serían hasta 366 renglones. En enero sigue
  // por día, porque un solo mes no dibuja una tendencia.
  const meses = range === 'ytd' ? porMes(rpt.trend) : [];
  const mensual = meses.length > 1;
  const tendencia = mensual ? meses : rpt.trend;
  const { items: purchaseOrders } = usePurchaseOrders();
  const { items: suppliers } = useSuppliers();
  const taxRate = useTaxRate();
  // La rentabilidad de proyectos la carga su propio panel con sus filtros; nos
  // avisa de lo que trae para poder exportarlo desde aqui.
  const [rentabProyectos, setRentabProyectos] = useStateRpt(null);

  // Para el recorrido guiado (tours/reports.js). Aquí no se captura nada: nunca hay trabajo a medias.
  useTourScreen({
    busy: false,
    sinDatos: !loading && !error && rpt.totalTickets === 0,
    conCompras: purchaseOrders.length > 0,
    verReporte: setSection,
  });

  const totalPurchases = purchaseOrders.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + Number(p.total || 0), 0);

  // Se exporta lo que la pestaña activa está mostrando, con los mismos filtros
  // de rango que hay en pantalla. Cada tarjeta se vuelca en su propia pestaña
  // del libro, y `moneda` marca qué columnas llevan formato de importe: el
  // valor de la celda sigue siendo el número crudo, para que las fórmulas que
  // alguien escriba encima sigan funcionando.
  const n = (v) => Number(v || 0);
  // Margen por categoría: lo vendido como texto libre no tiene costo, así que cuenta en las ventas pero no en la utilidad.
  const nombreCategoria = (c) => c.cat || (c.cost == null ? t('reports.sinCategoria', 'Sin categoría') : t('reports.productosSinCategoria', 'Productos sin categoría'));
  const sumaMargen = (k) => rpt.byCategory.reduce((acc, c) => acc + n(c[k]), 0);
  const sinCosto = rpt.byCategory.filter((c) => c.cost == null).reduce((acc, c) => acc + c.sales, 0);
  const categorias = rpt.byCategory.filter((c) => c.cat).length;

  const bloquesExport = () => {
    if (section === 'ventas') return [
      { titulo: t('reports.resumen', 'Resumen'), cabeceras: [t('reports.indicador', 'Indicador'), t('reports.valor', 'Valor')], filas: [
        [t('reports.ventasTotalesQ', 'Ventas totales (Q)'), n(rpt.totalSales)],
        [t('reports.ticketsEmitidos', 'Tickets emitidos'), rpt.totalTickets],
        [t('reports.ticketPromedioQ', 'Ticket promedio (Q)'), n(rpt.avgTicket)],
        [t('reports.sucursalesConVentas', 'Sucursales con ventas'), rpt.byBranch.length],
      ] },
      { titulo: t('reports.tendenciaDeVentas', 'Tendencia de ventas'), cabeceras: [mensual ? t('common.month', 'Mes') : t('common.date', 'Fecha'), t('reports.ventasQ', 'Ventas (Q)'), t('reports.tickets', 'Tickets')], moneda: [1],
        filas: tendencia.map((p) => [mensual ? nombreMes(Number(p.d.slice(5)) - 1) : p.d, n(p.total), p.tickets]) },
      { titulo: t('reports.ventasPorSucursal', 'Ventas por sucursal'), cabeceras: [t('common.branch', 'Sucursal'), t('reports.tickets', 'Tickets'), t('reports.totalQ', 'Total (Q)'), t('reports.ticketPromedioQ', 'Ticket promedio (Q)'), '%'], moneda: [2, 3],
        filas: rpt.byBranch.map((b) => [b.name, b.tickets, n(b.total), n(b.tickets ? b.total / b.tickets : 0), b.pct]) },
      { titulo: t('reports.ventasPorMetodoDePago', 'Ventas por método de pago'), cabeceras: [t('reports.metodo', 'Método'), t('reports.totalQ', 'Total (Q)'), '%'], moneda: [1],
        filas: rpt.byPayment.map((r) => [etiquetaMetodoPago(r.method, t), n(r.total), r.pct]) },
      { titulo: t('reports.topProductosVendidos', 'Top productos vendidos'), cabeceras: ['#', 'SKU', t('common.product', 'Producto'), t('reports.unidades', 'Unidades'), t('reports.ventasQ', 'Ventas (Q)')], moneda: [4],
        filas: rpt.topProducts.map((p, i) => [i + 1, p.sku, p.name, p.qty, n(p.total)]) },
      { titulo: t('reports.detalleDeVentas', 'Detalle de ventas'),
        cabeceras: [t('reports.documento', 'Documento'), t('common.type', 'Tipo'), t('common.date', 'Fecha'), 'NIT', t('common.client', 'Cliente'), t('reports.metodoDePago', 'Método de pago'), t('common.status', 'Estado'), t('reports.subtotalQ', 'Subtotal (Q)'), t('reports.ivaQ', 'IVA (Q)'), t('reports.totalQ', 'Total (Q)')],
        moneda: [7, 8, 9],
        filas: rpt.salesDetail.map((v) => [v.doc, v.docType, fechaISO(v.date), v.nit || 'C/F',
          v.client || t('reports.consumidorFinal', 'Consumidor final'), etiquetaMetodoPago(v.method, t), estadoDe('venta', v.status, t).label,
          n(v.subtotal), n(v.iva), n(v.total)]) },
    ];

    if (section === 'compras') return [
      { titulo: t('reports.resumen', 'Resumen'), cabeceras: [t('reports.indicador', 'Indicador'), t('reports.valor', 'Valor')], filas: [
        [t('reports.comprasEnOrdenesQ', 'Compras en órdenes (Q)'), n(totalPurchases)],
        [t('reports.ordenes', 'Órdenes'), purchaseOrders.length],
        [t('reports.ordenesPendientes', 'Órdenes pendientes'), purchaseOrders.filter((p) => p.status === 'pending').length],
        [t('reports.proveedores', 'Proveedores'), suppliers.length],
        [t('reports.cuentasPorPagarQ', 'Cuentas por pagar (Q)'), n(suppliers.reduce((acc, sp) => acc + Number(sp.balance || 0), 0))],
      ] },
      { titulo: t('reports.ordenesDeCompra', 'Órdenes de compra'), cabeceras: [t('reports.noOc', 'No. OC'), t('common.date', 'Fecha'), t('common.supplier', 'Proveedor'), t('reports.totalQ', 'Total (Q)'), t('common.status', 'Estado')], moneda: [3],
        filas: purchaseOrders.map((po) => [String(po.docNumber || po.id), (po.orderDate || po.date || '').toString().slice(0, 10),
          po.supplierName || po.supplier || '', n(po.total), estadoDe('ordenCompra', po.status, t).label]) },
      { titulo: t('reports.proveedoresYSaldos', 'Proveedores y saldos'), cabeceras: ['#', t('common.supplier', 'Proveedor'), 'NIT', t('reports.saldoQ', 'Saldo (Q)')], moneda: [3],
        filas: suppliers.map((sp, i) => [i + 1, sp.name, sp.nit || '', n(sp.balance)]) },
    ];

    if (section === 'rentabilidad') return [
      { titulo: t('reports.resumen', 'Resumen'), cabeceras: [t('reports.indicador', 'Indicador'), t('reports.valor', 'Valor')], filas: [
        [t('reports.ingresosBrutosQ', 'Ingresos brutos (Q)'), n(rpt.totalSales)],
        [t('reports.costoDeVentasQ', 'Costo de ventas (Q)'), sumaMargen('cost')],
        [t('reports.utilidadBrutaQ', 'Utilidad bruta (Q)'), sumaMargen('profit')],
        ...(sinCosto ? [[t('reports.ventasSinCostoQ', 'Ventas sin costo registrado (Q)'), sinCosto]] : []),
        [t('reports.categorias', 'Categorías'), categorias],
      ] },
      { titulo: t('reports.margenPorCategoria', 'Margen por categoría'), cabeceras: [t('common.category', 'Categoría'), t('reports.ventasQ', 'Ventas (Q)'), t('reports.costoQ', 'Costo (Q)'), t('reports.utilidadQ', 'Utilidad (Q)'), t('reports.margen', 'Margen %')], moneda: [1, 2, 3],
        filas: rpt.byCategory.map((c) => [nombreCategoria(c), c.sales, c.cost ?? SIN_DATO, c.profit ?? SIN_DATO, c.marginPct ?? SIN_DATO]),
        totales: [t('common.total', 'Total'), sumaMargen('sales'), sumaMargen('cost'), sumaMargen('profit'), null] },
    ];

    if (section === 'fiscal') return [
      { titulo: t('reports.libroDeVentasSat', 'Libro de Ventas (SAT)'),
        cabeceras: [t('reports.dia', 'Día'), t('reports.facturas', 'Facturas'), t('reports.gravableQ', 'Gravable (Q)'), t('reports.ivaQ2', 'IVA {{taxRate}}% (Q)', { taxRate }), t('reports.totalQ', 'Total (Q)')],
        moneda: [2, 3, 4],
        filas: rpt.salesBook.map((d) => [d.d, d.tickets, n(d.taxable), n(d.iva), n(d.total)]),
        totales: [t('common.total', 'TOTAL'), ...['tickets', 'taxable', 'iva', 'total'].map((k) => rpt.salesBook.reduce((acc, d) => acc + n(d[k]), 0))] },
    ];

    if (section === 'proyectos') {
      const d = rentabProyectos;
      if (!d) return [];
      const filas = (lista) => (lista || []).map((f) => [f.code, f.name, f.clientName || '',
        n(f.contracted), n(f.executed), n(f.margin), n(f.marginPct)]);
      const cab = [t('common.code', 'Código'), t('common.project', 'Proyecto'), t('common.client', 'Cliente'), t('reports.contratadoQ', 'Contratado (Q)'), t('reports.ejecutadoQ', 'Ejecutado (Q)'), t('reports.margenQ', 'Margen (Q)'), t('reports.margen', 'Margen %')];
      const mon = [3, 4, 5];
      return [
        { titulo: t('reports.resumen', 'Resumen'), cabeceras: [t('reports.indicador', 'Indicador'), t('reports.valor', 'Valor')], filas: [
          [t('reports.proyectosEvaluados', 'Proyectos evaluados'), d.evaluated],
          [t('reports.margenAcumuladoQ', 'Margen acumulado (Q)'), n(d.totalMargin)],
          [t('reports.margenPromedio', 'Margen promedio %'), n(d.avgMarginPct)],
        ] },
        { titulo: t('reports.dondeMasGane', 'Donde más gané'), cabeceras: cab, moneda: mon, filas: filas(d.best) },
        { titulo: t('reports.dondeMenosGane', 'Donde menos gané'), cabeceras: cab, moneda: mon, filas: filas(d.worst) },
      ];
    }

    return [];
  };

  const titulos = {
    ventas: t('reports.tabs.salesReports', 'Reportes de ventas'),
    compras: t('reports.reportesDeCompras', 'Reportes de compras'),
    rentabilidad: t('reports.rentabilidadMargenes', 'Rentabilidad & márgenes'),
    proyectos: t('reports.rentabilidadDeProyectos', 'Rentabilidad de proyectos'),
    fiscal: t('reports.reportesFiscalesSat', 'Reportes fiscales (SAT)'),
  };
  // Compras y proyectos no dependen del rango de arriba: decirlo en el documento sería falso.
  const filtros = section === 'proyectos' ? rentabProyectos?.filtros
    : [[t('ledger.period', 'Período'), section === 'compras' ? t('exportar.todasLasFechas', 'Todas las fechas') : ultimosDias(dias, enCurso)]];
  // Mientras carga otro rango, las fechas nuevas irían sobre los datos anteriores.
  const exportacion = { nombre: `reporte-${section}-${range}-${hoyISO()}`, titulo: titulos[section], filtros, bloques: bloquesExport, pushToast, disabled: loading || !!error };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('reports.title', 'Reportería')}</h1>
          <div className="page-subtitle">
            {t('reports.subtitle', 'Análisis de ventas, compras y rentabilidad')}
            {source === 'mock' && <span className="badge-m3" style={{ marginLeft: 8 }}>demo</span>}
          </div>
        </div>
        <div className="page-head-actions">
          <div className="filterbar" data-tour="rep-range" style={{ margin: 0, padding: '4px 6px' }}>
            {['Hoy', '7d', '14d', '30d', '90d', 'MTD', 'YTD'].map((r) => (
              <button key={r} className={`chip ${range === r.toLowerCase() ? 'active' : ''}`} onClick={() => setRange(r.toLowerCase())}>{r === 'Hoy' ? t('common.today', 'Hoy') : r}</button>
            ))}
          </div>
          <ExportMenu data-tour="rep-export" {...exportacion} />
        </div>
      </div>

      <div className="tabs" data-tour="rep-tabs">
        <div className={`tab ${section === 'ventas' ? 'active' : ''}`} onClick={() => setSection('ventas')}>{t('reports.tabs.salesReports', 'Reportes de ventas')}</div>
        <div className={`tab ${section === 'compras' ? 'active' : ''}`} onClick={() => setSection('compras')}>{t('reports.reportesDeCompras', 'Reportes de compras')}</div>
        <div className={`tab ${section === 'rentabilidad' ? 'active' : ''}`} onClick={() => setSection('rentabilidad')}>{t('reports.rentabilidadMargenes', 'Rentabilidad & márgenes')}</div>
        <div className={`tab ${section === 'proyectos' ? 'active' : ''}`} onClick={() => setSection('proyectos')}>{t('reports.rentabilidadDeProyectos', 'Rentabilidad de proyectos')}</div>
        <div className={`tab ${section === 'fiscal' ? 'active' : ''}`} onClick={() => setSection('fiscal')}>{t('reports.reportesFiscalesSat', 'Reportes fiscales (SAT)')}</div>
        <SlideIndicator />
      </div>

      {section === 'ventas' && (
        <>
          <div className="stat-grid" data-tour="rep-sales">
            <StatCard
              icon="cash" tone="pri"
              label={t('reports.ventasTotales', 'Ventas totales')}
              value={Qs(rpt.totalSales)}
            />
            <StatCard
              icon="receipt" tone="ter"
              label={t('reports.ticketsEmitidos', 'Tickets emitidos')}
              value={rpt.totalTickets.toLocaleString()}
            />
            <StatCard
              icon="chart" tone="sec"
              label={t('dashboard.kpis.avgTicket', 'Ticket promedio')}
              value={Q(rpt.avgTicket)}
            />
            <StatCard
              icon="branch" tone="err"
              label={t('reports.sucursalesConVentas', 'Sucursales con ventas')}
              value={rpt.byBranch.length}
            />
          </div>

          <div className="card" data-tour="rep-trend">
            <div className="card-head"><div><h3>{t('reports.tendenciaDeVentas', 'Tendencia de ventas')}</h3><div className="meta">{mensual ? t('reports.qMensual', 'Q · mensual') : t('reports.qDiario', 'Q · diario')}</div></div></div>
            <div className="card-body"><AreaChart data={tendencia} /></div>
          </div>

          <div className="grid-2 mt-12">
            <div className="card">
              <div className="card-head"><h3>{t('reports.ventasPorSucursal', 'Ventas por sucursal')}</h3></div>
              <div className="card-body flush">
                <table className="mtable tbl-stack">
                  <thead><tr><th>{t('common.branch', 'Sucursal')}</th><th className="num">{t('reports.tickets', 'Tickets')}</th><th className="num">{t('reports.tabs.sales', 'Ventas')}</th><th className="num">{t('reports.promedio', 'Promedio')}</th><th className="num">{t('reports.total', '% Total')}</th></tr></thead>
                  <tbody>
                    {rpt.byBranch.length === 0 && <tr><td colSpan={5}><div className="empty" style={{ padding: 20 }}>{t('reports.sinVentasEnElPeriodo', 'Sin ventas en el período')}</div></td></tr>}
                    {rpt.byBranch.map((b) => (
                      <tr key={b.id}>
                        <td style={{ fontWeight: 500 }}>{b.name}</td>
                        <td className="num">{b.tickets.toLocaleString()}</td>
                        <td className="num" style={{ fontWeight: 500 }}>{Qs(b.total)}</td>
                        <td className="num">{Q(b.tickets ? b.total / b.tickets : 0)}</td>
                        <td className="num">{b.pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <div className="card-head"><h3>{t('reports.ventasPorMetodoDePago', 'Ventas por método de pago')}</h3></div>
              <div className="card-body">
                {rpt.byPayment.length === 0 && <div className="empty" style={{ padding: 20 }}>{t('reports.sinDatos', 'Sin datos')}</div>}
                {rpt.byPayment.map((r) => (
                  <div key={r.method} style={{ marginBottom: 14 }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
                      <span style={{ fontWeight: 500 }}>{etiquetaMetodoPago(r.method, t)}</span>
                      <span><span className="mono" style={{ fontWeight: 500 }}>{Qs(r.total)}</span> <span className="muted mono">({r.pct}%)</span></span>
                    </div>
                    <div className="bar"><div style={{ width: r.pct + '%' }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card mt-12">
            <div className="card-head"><h3>{t('dashboard.charts.topProducts', 'Top productos vendidos')}</h3></div>
            <div className="card-body flush">
              <table className="mtable tbl-stack" data-title-col="1">
                <thead><tr><th>#</th><th>{t('common.product', 'Producto')}</th><th className="num">{t('reports.units', 'Unidades')}</th><th className="num">{t('reports.tabs.sales', 'Ventas')}</th></tr></thead>
                <tbody>
                  {rpt.topProducts.length === 0 && <tr><td colSpan={4}><div className="empty" style={{ padding: 20 }}>{t('reports.sinVentas', 'Sin ventas')}</div></td></tr>}
                  {rpt.topProducts.map((p, i) => (
                    <tr key={p.sku}>
                      <td className="code">{String(i + 1).padStart(2, '0')}</td>
                      <td><div style={{ fontWeight: 500 }}>{p.name}</div><div className="code muted" style={{ fontSize: 11 }}>{p.sku}</div></td>
                      <td className="num">{p.qty}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Q(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'ventas' && (
        <div className="card mt-12" data-tour="rep-detail">
          <div className="card-head">
            <h3>{t('reports.detalleDeVentas', 'Detalle de ventas')}</h3>
            <span className="body-small muted">
              {rpt.salesDetail.length} {rpt.salesDetail.length === 1 ? t('reports.venta', 'venta') : t('reports.ventas', 'ventas')} {t('reports.enElPeriodo', 'en el período')}
            </span>
          </div>
          <div className="card-body flush">
            <div style={{ maxHeight: 460, overflow: 'auto' }}>
              <table className="mtable tbl-stack">
                <thead><tr>
                  <th>{t('reports.documento', 'Documento')}</th>
                  <th>{t('common.date', 'Fecha')}</th>
                  <th>NIT</th>
                  <th>{t('common.client', 'Cliente')}</th>
                  <th>{t('projects.method', 'Método')}</th>
                  <th className="num">Subtotal</th>
                  <th className="num">{t('common.iva', 'IVA')}</th>
                  <th className="num">{t('common.total', 'Total')}</th>
                </tr></thead>
                <tbody>
                  {rpt.salesDetail.length === 0 && (
                    <tr><td colSpan={8}><div className="empty" style={{ padding: 20 }}>{t('reports.sinVentasEnElPeriodo', 'Sin ventas en el período')}</div></td></tr>
                  )}
                  {rpt.salesDetail.slice(0, MAX_DETALLE).map((v) => (
                    <tr key={v.id}>
                      <td className="code" style={{ color: 'var(--accent)', fontWeight: 500 }}>{v.doc}</td>
                      <td className="code">{fechaISO(v.date)}</td>
                      <td className="code">{v.nit || 'C/F'}</td>
                      <td>{v.client || <span className="muted">{t('reports.consumidorFinal', 'Consumidor final')}</span>}</td>
                      <td><span className="badge-m3">{etiquetaMetodoPago(v.method, t)}</span></td>
                      <td className="num muted">{Qs(v.subtotal)}</td>
                      <td className="num muted">{Qs(v.iva)}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Qs(v.total)}</td>
                    </tr>
                  ))}
                  {rpt.salesDetail.length > 0 && (
                    <tr style={{ background: 'var(--surface-2)' }}>
                      <td colSpan={5} style={{ fontWeight: 500 }}>{t('common.total', 'TOTAL')}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesDetail.reduce((a, v) => a + v.subtotal, 0))}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesDetail.reduce((a, v) => a + v.iva, 0))}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesDetail.reduce((a, v) => a + v.total, 0))}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {/* La tabla se recorta para que el navegador no tenga que pintar un año
              entero de ventas; el archivo exportado sí las trae todas. */}
          {rpt.salesDetail.length > MAX_DETALLE && (
            <div className="cfg-hint" style={{ margin: '0 16px 16px' }}>
              {t('reports.mostrandoLas', 'Mostrando las')} {MAX_DETALLE} {t('reports.masRecientesDe', 'más recientes de')} {rpt.salesDetail.length}{t('reports.elArchivoExportadoIncluyeTodasY', '. El archivo exportado incluye todas, y los totales de arriba ya suman el período completo.')}
            </div>
          )}
        </div>
      )}

      {section === 'compras' && (
        <>
          <div className="stat-grid" data-tour="rep-purchases">
            <StatCard
              icon="truck" tone="pri"
              label={t('reports.comprasOcs', 'Compras (OCs)')}
              value={Qs(totalPurchases)}
            />
            <StatCard
              icon="receipt" tone="ter"
              label={t('reports.ordenes', 'Órdenes')}
              value={purchaseOrders.length}
              foot={<>{purchaseOrders.filter((p) => p.status === 'pending').length} {t('reports.pendingPlural', 'pendientes')}</>}
            />
            <StatCard
              icon="supplier" tone="sec"
              label={t('reports.proveedores', 'Proveedores')}
              value={suppliers.length}
            />
            <StatCard
              icon="cash" tone="err"
              label={t('reports.cuentasPorPagar', 'Cuentas por pagar')}
              valueColor={'var(--warning)'}
              value={Qs(suppliers.reduce((s, sp) => s + Number(sp.balance || 0), 0))}
            />
          </div>

          <div className="card">
            <div className="card-head"><h3>{t('reports.ordenesDeCompra', 'Órdenes de compra')}</h3></div>
            <div className="card-body flush">
              <table className="mtable tbl-stack">
                <thead><tr><th>{t('reports.noOc', 'No. OC')}</th><th>{t('common.date', 'Fecha')}</th><th>{t('common.supplier', 'Proveedor')}</th><th className="num">{t('common.total', 'Total')}</th><th>{t('common.status', 'Estado')}</th></tr></thead>
                <tbody>
                  {purchaseOrders.length === 0 && <tr><td colSpan={5}><div className="empty" style={{ padding: 20 }}>{t('reports.sinOrdenesDeCompra', 'Sin órdenes de compra')}</div></td></tr>}
                  {purchaseOrders.map((po) => (
                    <tr key={po.id}>
                      <td className="code" style={{ color: 'var(--accent)', fontWeight: 500 }}>{po.docNumber || po.id}</td>
                      <td className="code">{(po.orderDate || po.date || '').toString().slice(0, 10)}</td>
                      <td>{po.supplierName || po.supplier || '—'}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Q(po.total)}</td>
                      <td><StatusBadge tone={estadoDe('ordenCompra', po.status, t).tone}>{estadoDe('ordenCompra', po.status, t).label}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card mt-12">
            <div className="card-head"><h3>{t('reports.proveedoresSaldos', 'Proveedores & saldos')}</h3></div>
            <div className="card-body flush">
              <table className="mtable tbl-stack" data-title-col="1">
                <thead><tr><th>#</th><th>{t('common.supplier', 'Proveedor')}</th><th>NIT</th><th className="num">{t('reports.saldo', 'Saldo')}</th></tr></thead>
                <tbody>
                  {suppliers.length === 0 && <tr><td colSpan={4}><div className="empty" style={{ padding: 20 }}>{t('reports.sinProveedores', 'Sin proveedores')}</div></td></tr>}
                  {suppliers.map((s, i) => (
                    <tr key={s.id}>
                      <td className="code">{String(i + 1).padStart(2, '0')}</td>
                      <td style={{ fontWeight: 500 }}>{s.name}</td>
                      <td className="code">{s.nit || '—'}</td>
                      <td className="num" style={{ fontWeight: 500 }}>{Q(s.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'proyectos' && <ProjectProfitabilityPanel pushToast={pushToast} onDatos={setRentabProyectos} />}

      {section === 'rentabilidad' && (
        <>
          <div className="stat-grid">
            <StatCard icon="cash"
              tone="pri"
              label={t('reports.ingresosBrutos', 'Ingresos brutos')}
              value={Qs(rpt.totalSales)}
            />
            <StatCard icon="box"
              tone="ter"
              label={t('reports.costoDeVentas', 'Costo de ventas')}
              value={Qs(sumaMargen('cost'))}
            />
            <StatCard icon="chart"
              tone="sec"
              label={t('dashboard.kpis.gross', 'Utilidad bruta')}
              valueColor={'var(--success)'}
              value={Qs(sumaMargen('profit'))}
              foot={sinCosto ? t('reports.sinContarSinCosto', 'Sin contar {{monto}} vendidos sin costo registrado', { monto: Qs(sinCosto) }) : null}
            />
            <StatCard icon="folder"
              tone="err"
              label={t('reports.categorias', 'Categorías')}
              value={categorias}
            />
          </div>

          <div className="card" data-tour="rep-margins">
            <div className="card-head"><h3>{t('reports.analisisDeMargenPorCategoria', 'Análisis de margen por categoría')}</h3></div>
            <div className="card-body flush">
              <table className="mtable tbl-stack">
                <thead><tr><th>{t('common.category', 'Categoría')}</th><th className="num">{t('reports.tabs.sales', 'Ventas')}</th><th className="num">{t('common.cost', 'Costo')}</th><th className="num">{t('reports.utilidad', 'Utilidad')}</th><th className="num">{t('common.margin', 'Margen')} %</th></tr></thead>
                <tbody>
                  {rpt.byCategory.length === 0 && <tr><td colSpan={5}><div className="empty" style={{ padding: 20 }}>{t('reports.sinVentasEnElPeriodo', 'Sin ventas en el período')}</div></td></tr>}
                  {rpt.byCategory.map((c) => (
                    <tr key={nombreCategoria(c)}>
                      <td style={{ fontWeight: 500 }}>{nombreCategoria(c)}</td>
                      <td className="num">{Qs(c.sales)}</td>
                      <td className="num muted">{c.cost == null ? SIN_DATO : Qs(c.cost)}</td>
                      {c.cost == null ? <><td className="num muted">{SIN_DATO}</td><td className="num muted">{SIN_DATO}</td></> : <>
                      <td className="num" style={{ fontWeight: 500, color: 'var(--success)' }}>{Qs(c.profit)}</td>
                      <td className="num" style={{ fontWeight: 500, color: c.marginPct> 35 ? 'var(--success)' : c.marginPct > 20 ? 'var(--text-2)' : 'var(--warning)' }}>{c.marginPct.toFixed(1)}%</td>
                      </>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'fiscal' && (
        <div className="card" data-tour="rep-tax">
          <div className="card-head"><h3>{t('reports.libroDeVentasSat', 'Libro de Ventas (SAT)')}</h3><ExportMenu size="sm" {...exportacion} /></div>
          <div className="card-body flush">
            <table className="mtable tbl-stack">
              <thead><tr><th>{t('reports.dia', 'Día')}</th><th className="num">{t('reports.facturas', 'Facturas')}</th><th className="num">{t('reports.gravable', 'Gravable')}</th><th className="num">{t('common.iva', 'IVA')} {taxRate}%</th><th className="num">{t('common.total', 'Total')}</th></tr></thead>
              <tbody>
                {rpt.salesBook.length === 0 && <tr><td colSpan={5}><div className="empty" style={{ padding: 20 }}>{t('reports.sinVentasEnElPeriodo', 'Sin ventas en el período')}</div></td></tr>}
                {rpt.salesBook.map((d) => (
                  <tr key={d.d}>
                    <td className="code">{d.d}</td>
                    <td className="num">{d.tickets}</td>
                    <td className="num">{Qs(d.taxable)}</td>
                    <td className="num muted">{Qs(d.iva)}</td>
                    <td className="num" style={{ fontWeight: 500 }}>{Qs(d.total)}</td>
                  </tr>
                ))}
                <tr style={{ background: 'var(--surface-2)' }}>
                  <td style={{ fontWeight: 500 }}>{t('common.total', 'TOTAL')}</td>
                  <td className="num" style={{ fontWeight: 500 }}>{rpt.salesBook.reduce((s, d) => s + d.tickets, 0)}</td>
                  <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesBook.reduce((s, d) => s + d.taxable, 0))}</td>
                  <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesBook.reduce((s, d) => s + d.iva, 0))}</td>
                  <td className="num" style={{ fontWeight: 500 }}>{Qs(rpt.salesBook.reduce((s, d) => s + d.total, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReportsModule;
