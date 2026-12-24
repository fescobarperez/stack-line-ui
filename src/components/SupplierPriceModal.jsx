// Comparación de precios por proveedor.
//
// Dos vistas de la misma relación producto ⇄ proveedor: la del producto que se
// abrió —quién lo da más barato— y el ranking global —quién da mejor precio en
// general—. Van juntas porque la pregunta que sigue a "¿le compro al más
// barato?" casi siempre es "¿y en el resto del catálogo?".
import React, { useEffect, useState } from 'react';
import SlideIndicator from './SlideIndicator.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { getSupplierComparison, getSupplierRanking, getSupplierCatalogSources } from '../api/catalog.js';
import { useTranslation } from 'react-i18next';

const Q = (n) => n == null ? '—'
  : `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PCT = (n) => n == null ? '—' : `${Number(n) > 0 ? '+' : ''}${Number(n).toFixed(2)}%`;
const FECHA = (iso) => iso ? new Date(iso).toLocaleDateString('es-GT') : '—';

export default function SupplierPriceModal({ product, onClose, pushToast }) {
  const { t } = useTranslation();
  const [vista, setVista] = useState('producto');
  const [comparacion, setComparacion] = useState(null);
  const [ranking, setRanking] = useState(null);
  const [fuentes, setFuentes] = useState([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    Promise.all([getSupplierComparison(product.id), getSupplierRanking(product.id, 5), getSupplierCatalogSources(product.id)])
      .then(([comp, rank, sourceRows]) => {
        if (vigente) { setComparacion(comp); setRanking(rank); setFuentes(Array.isArray(sourceRows) ? sourceRows : []); }
      })
      .catch((error) => { if (vigente) pushToast?.(t('supplierPrices.noSePudoCargarLaComparacion', 'No se pudo cargar la comparación: {{message}}', { message: error.message }), 'danger'); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [product.id, pushToast]);

  const filas = comparacion?.suppliers ?? [];
  const fuenteDe = (supplierId) => fuentes.find((source) => source.supplierId === supplierId);
  const sinProveedores = !cargando && filas.length === 0;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal price-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('supplierPrices.preciosPorProveedor', 'Precios por proveedor')}</h3>
            <div className="body-small muted">
              <span className="mono">{product.sku}</span> · {product.name}
            </div>
          </div>
          <Button variant="ghost" iconOnly icon="x" onClick={onClose} />
        </div>

        <div className="tabs price-modal-tabs">
          <button type="button" className={`tab ${vista === 'producto' ? 'active' : ''}`} onClick={() => setVista('producto')}>
            {t('supplierPrices.esteProducto', 'Este producto')}{filas.length > 0 && <span className="count">{filas.length}</span>}
          </button>
          <button type="button" className={`tab ${vista === 'ranking' ? 'active' : ''}`} onClick={() => setVista('ranking')}>
            {t('supplierPrices.top5Proveedores', 'Top 5 proveedores')}{(ranking ?? []).length > 0 && <span className="count">{ranking.length}</span>}
          </button>
          <SlideIndicator />
        </div>

        <div className="modal-body">
          {cargando && <div className="muted body-small">{t('supplierPrices.cargandoComparacion', 'Cargando comparación…')}</div>}

          {!cargando && vista === 'producto' && (sinProveedores ? (
            <div className="catalog-empty-inline">{t('supplierPrices.esteProductoNoTieneProveedoresAsociados', 'Este producto no tiene proveedores asociados todavía.')}</div>
          ) : (
            <>
              <div className="price-summary">
                <div><span>{t('supplierPrices.mejorPrecio', 'Mejor precio')}</span><strong className="mono">{Q(comparacion.bestCost)}</strong></div>
                <div><span>{t('supplierPrices.masCaro', 'Más caro')}</span><strong className="mono">{Q(comparacion.worstCost)}</strong></div>
                <div><span>{t('supplierPrices.diferencia', 'Diferencia')}</span><strong className="mono">{PCT(comparacion.spreadPct)}</strong></div>
              </div>

              {/* La pregunta que de verdad importa, respondida sin buscarla. */}
              {filas.length > 1 && (
                <div className={`price-verdict ${comparacion.preferredIsCheapest ? 'is-ok' : 'is-warn'}`}>
                  <Icon name={comparacion.preferredIsCheapest ? 'check' : 'alert'} size={15} />
                  {comparacion.preferredIsCheapest
                    ? t('supplierPrices.elProveedorPreferidoEsElMas', 'El proveedor preferido es el más barato.')
                    : t('supplierPrices.elPreferidoNoEsElMas', 'El preferido no es el más barato: hay una opción {{spreadPct}} por debajo.', { spreadPct: PCT(comparacion.spreadPct) })}
                </div>
              )}

              <div className="tbl-wrap">
                <table className="mtable price-table">
                  <thead><tr>
                    <th>{t('common.supplier', 'Proveedor')}</th>
                    <th className="r">{t('common.cost', 'Costo')}</th>
                    <th className="r">{t('supplierPrices.vsMejor', 'vs. mejor')}</th>
                    <th className="r">{t('supplierPrices.precioAnterior', 'Precio anterior')}</th>
                    <th className="r">{t('supplierPrices.cambio', 'Cambio')}</th>
                    <th>{t('supplierPrices.vigenteDesde', 'Vigente desde')}</th>
                  </tr></thead>
                  <tbody>
                    {filas.map((fila, indice) => (
                      <tr key={fila.supplierId} className={indice === 0 ? 'is-best' : ''}>
                        <td>
                          {fila.supplierName}
                          {fila.preferred && <span className="badge-m3 accent" style={{ marginLeft: 6 }}>{t('supplierPrices.preferido', 'Preferido')}</span>}
                          {fuenteDe(fila.supplierId) && (
                            <div className="body-small muted" style={{ marginTop: 4 }}>
                              {fuenteDe(fila.supplierId).sourceProductName}
                              {fuenteDe(fila.supplierId).sourceCategoryPath?.length > 0 && (
                                <div>{fuenteDe(fila.supplierId).sourceCategoryPath.join(' › ')}</div>
                              )}
                              {(fuenteDe(fila.supplierId).productUrl || fuenteDe(fila.supplierId).sourceListingUrl) && (
                                <a href={fuenteDe(fila.supplierId).productUrl || fuenteDe(fila.supplierId).sourceListingUrl}
                                  target="_blank" rel="noreferrer">{t('supplierPrices.verOrigen', 'Ver origen')}</a>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="r num">{Q(fila.unitCost)}</td>
                        <td className="r num">{indice === 0 ? <span className="badge-m3 success">{t('supplierPrices.masBarato', 'Más barato')}</span> : PCT(fila.diffVsBestPct)}</td>
                        <td className="r num muted">{Q(fila.previousCost)}</td>
                        <td className="r num" style={{ color: fila.changePct == null ? 'inherit' : Number(fila.changePct) > 0 ? 'var(--danger)' : 'var(--success)' }}>
                          {PCT(fila.changePct)}
                        </td>
                        <td className="muted">{FECHA(fila.validFrom)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ))}

          {!cargando && vista === 'ranking' && (
            (ranking ?? []).length === 0 ? (
              <div className="catalog-empty-inline">{t('supplierPrices.esteProductoNoTieneProveedoresAsociados', 'Este producto no tiene proveedores asociados todavía.')}</div>
            ) : (
              <>
                <div className="tbl-wrap">
                  <table className="mtable price-table">
                    <thead><tr>
                      <th>#</th>
                      <th>{t('common.supplier', 'Proveedor')}</th>
                      <th className="r">{t('supplierPrices.desviacionMedia', 'Desviación media')}</th>
                      <th className="r">{t('supplierPrices.gana', 'Gana')}</th>
                      <th className="r">{t('supplierPrices.compite', 'Compite')}</th>
                      <th className="r">{t('supplierPrices.productos', 'Productos')}</th>
                    </tr></thead>
                    <tbody>
                      {ranking.map((fila, indice) => (
                        <tr key={fila.supplierId}>
                          <td className="mono muted">{indice + 1}</td>
                          <td>{fila.supplierName}</td>
                          <td className="r num">{fila.avgDeviationPct == null
                            ? <span className="muted">{t('supplierPrices.sinCompetencia', 'sin competencia')}</span>
                            : `${Number(fila.avgDeviationPct).toFixed(2)}%`}</td>
                          <td className="r num">{fila.productsWon}</td>
                          <td className="r num muted">{fila.productsCompeting}</td>
                          <td className="r num muted">{fila.productsQuoted}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="cfg-hint">
                  {t('supplierPrices.soloLosProveedoresDeEsteProducto', 'Solo los proveedores de este producto, pero medidos sobre')} <b>{t('supplierPrices.todoElCatalogo', 'todo el catálogo')}</b>{t('supplierPrices.asiSeVeSiElQue', ': así se ve si el que aquí sale barato lo es también en el resto.')}{' '}
                  <b>{t('supplierPrices.desviacionMedia', 'Desviación media')}</b> {t('supplierPrices.esCuantoPorEncimaDelMejor', 'es cuánto por encima del mejor precio queda en promedio, contando solo productos donde hay otro proveedor con quien compararlo. Cero significa que siempre es el más barato de los que compiten.')} <b>{t('supplierPrices.gana', 'Gana')}</b> {t('supplierPrices.cuentaEsosProductos', 'cuenta esos productos;')} <b>{t('supplierPrices.productos', 'Productos')}</b> {t('supplierPrices.incluyeTambienLosQueSurteEn', 'incluye también los que surte en exclusiva, donde ser el más barato no dice nada.')}
                </div>
              </>
            )
          )}
        </div>

        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
        </div>
      </div>
    </div>
  );
}
