// Cuánto vale el inventario, producto por producto. Los totales llegan ya sumados
// por el ERP (useProductSummary) y la tabla trae solo la página que se ve.
import React from 'react';
import { useTranslation } from 'react-i18next';
import DataTable from './DataTable.jsx';
import StatCard from './StatCard.jsx';
import { useProductPage } from '../hooks/useProductPage.js';
import { mostrarCantidad } from '../lib/cantidades.js';
import { margenPct, pctTexto, sobre } from '../lib/margen.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const promedio = (p) => p.avgCost || p.cost || 0;

export default function InventoryValuation({ resumen }) {
  const { t } = useTranslation();
  const { items, loading, remote } = useProductPage({}, { pageSize: 25 });
  // null si el inventario no tiene valor de venta.
  const margen = margenPct(resumen.valueSale, resumen.valueAvg);
  // Cuánto se aparta el costo promedio del costo base; null si el stock no tiene costo.
  const variacion = sobre(resumen.valueAvg - resumen.valueCost, resumen.valueCost);

  const columnas = [
    { key: 'sku', header: t('inventory.headers.sku', 'SKU / Código'), sortable: true, mono: true, card: 'subtitle', hideOnTablet: true },
    { key: 'name', header: t('inventory.headers.product', 'Producto'), sortable: true, card: 'title', render: (p) => <span className="nm">{p.name}</span> },
    { key: 'stock', header: t('inventory.headers.stock', 'Stock'), align: 'right', sortable: true, render: (p) => mostrarCantidad(p.stock) },
    { key: 'cost', header: t('inventory.costoBase', 'Costo base'), align: 'right', sortable: true, render: (p) => <span className="muted">{Q(p.cost)}</span> },
    { key: 'avg', header: t('inventory.costoProm', 'Costo prom.'), align: 'right', render: (p) => Q(promedio(p)) },
    { key: 'variacion', header: t('inventory.variacion', 'Variación'), align: 'right', hideOnTablet: true,
      render: (p) => {
        const d = sobre(promedio(p) - p.cost, p.cost);
        return <span className={d > 0 ? 'sube' : d < 0 ? 'baja' : 'muted'}>{d > 0 ? '+' : ''}{pctTexto(d, 2)}</span>;
      } },
    { key: 'valorAvg', header: t('inventory.valorAvg', 'Valor (avg)'), align: 'right', card: 'amount', render: (p) => Q(promedio(p) * p.stock) },
    { key: 'valorVenta', header: t('inventory.valorVenta', 'Valor (venta)'), align: 'right', render: (p) => <span className="muted">{Q(p.price * p.stock)}</span> },
  ];

  return (
    <div className="inv-valuation">
      <div className="stat-grid">
        <StatCard
          icon="cash" tone="pri"
          label={t('inventory.valorCostoPromedio', 'Valor costo promedio')}
          value={resumen.ver(Q(resumen.valueAvg))}
          foot={t('inventory.metodoPromedioPonderado', 'Método: Promedio Ponderado')}
        />
        <StatCard
          icon="tag" tone="ter"
          label={t('inventory.valorAPrecioDeVenta', 'Valor a precio de venta')}
          value={resumen.ver(Q(resumen.valueSale))}
          trend={{ dir: margen == null ? null : 'up', label: <>{t('inventory.margenBrutoPotencial', 'Margen bruto potencial')} {pctTexto(margen)}</> }}
        />
        <StatCard
          icon="box" tone="sec"
          label={t('inventory.skusConCostoPromedio', 'SKUs con costo promedio')}
          value={resumen.ver(resumen.withAvgCost.toLocaleString('es-GT'))}
          foot={<>{t('common.of', 'de')} {resumen.ver(resumen.products.toLocaleString('es-GT'))} {t('inventory.activeSkus', 'activos')}</>}
        />
        <StatCard
          icon="arrowUp" tone="err"
          label={t('inventory.variacionVsCostoBase', 'Variación vs. costo base')}
          valueColor={variacion == null ? undefined : 'var(--success)'}
          value={pctTexto(variacion, 2)}
          foot={t('inventory.promedioVsCostoEstandar', 'Promedio vs. costo estándar')}
        />
      </div>
      <DataTable rowKey={(p) => p.id} columns={columnas} rows={items} remote={remote} loading={loading && items.length === 0}
        density="compact" pageSizeOptions={[25, 50, 100]} empty={t('inventory.empty', 'Sin productos')} emptyIcon="box" />
    </div>
  );
}
