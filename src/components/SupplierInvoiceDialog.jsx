// SupplierInvoiceDialog — registrar la factura que mandó un proveedor.
//
// Se abre desde Cuentas por Pagar y desde el detalle de una orden de compra. Lo
// que corresponde a mercadería de la orden salda lo recibido; lo demás —un
// servicio, un flete, una diferencia de precio— va a la cuenta de gasto.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DatePicker from './DatePicker.jsx';
import Icon from './Icon.jsx';
import { createPurchaseInvoice, getSupplierInvoiceForm } from '../api/wave2.js';
import { useSuppliers } from '../hooks/useMasters.js';
import { hoyISO } from '../lib/fechas.js';
import { useTourScreen } from '../tours/TourContext.js';
import { diasDePlazo, ivaIncluido, repartirFactura, sumarDias, totalDeOrden } from '../lib/facturaProveedor.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * @param orden  { id, docNumber, supplierId } si la factura es de una orden de compra ya elegida
 * @param onDone recibe la factura registrada
 */
export default function SupplierInvoiceDialog({ orden = null, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const { items: proveedores } = useSuppliers();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [f, setF] = useState({
    supplierId: orden?.supplierId ?? '', orderId: orden?.id ?? '', docNumber: '', invoiceDate: hoyISO(), dueDate: '',
    total: '', iva: '', expenseAccountId: '', cierra: false,
  });
  // Lo que se propone deja de recalcularse en cuanto la persona lo escribe.
  const [tocado, setTocado] = useState({ total: false, iva: false, vence: false });

  useEffect(() => {
    let vigente = true;
    getSupplierInvoiceForm()
      .then((r) => { if (vigente) setDatos(r); })
      .catch((err) => { if (vigente) setError(err.message); });
    return () => { vigente = false; };
  }, []);

  const tasa = Number(datos?.taxRate ?? 0);
  const recupera = datos?.recoversTax !== false;
  // La orden desde la que se abrió puede no tener nada pendiente: una de puros
  // servicios, o una ya facturada. Igual se puede elegir.
  const ordenes = useMemo(() => {
    const lista = datos?.orders ?? [];
    if (!orden || lista.some((o) => o.id === orden.id)) return lista;
    return [{ id: orden.id, docNumber: orden.docNumber, supplierId: orden.supplierId, pending: 0 }, ...lista];
  }, [datos, orden]);
  const elegida = ordenes.find((o) => String(o.id) === String(f.orderId)) || null;
  const pendiente = Number(elegida?.pending || 0);

  const totalPropuesto = pendiente > 0 ? totalDeOrden(pendiente, tasa, recupera) : 0;
  const total = tocado.total ? f.total : (totalPropuesto ? totalPropuesto.toFixed(2) : '');
  const iva = tocado.iva ? f.iva : (Number(total) > 0 ? ivaIncluido(total, tasa).toFixed(2) : '');
  const plazo = diasDePlazo(proveedores.find((s) => String(s.id) === String(f.supplierId))?.paymentTerms);
  const vence = tocado.vence ? f.dueDate : (plazo != null && f.invoiceDate ? sumarDias(f.invoiceDate, plazo) : '');

  const r = repartirFactura({ total, iva, recupera, pendiente, cierra: f.cierra });
  const hayMonto = Number(total) > 0;
  const ivaMal = Number(iva) < 0 || (hayMonto && Number(iva) >= Number(total));
  const valido = datos && f.supplierId && f.docNumber.trim() && hayMonto && !ivaMal;

  const elegirProveedor = (id) => {
    const nuevo = id == null ? '' : id;
    setF((x) => ({ ...x, supplierId: nuevo, orderId: elegida && String(elegida.supplierId) !== String(nuevo) ? '' : x.orderId }));
  };
  const elegirOrden = (id) => {
    const o = ordenes.find((x) => String(x.id) === String(id));
    setF((x) => ({ ...x, orderId: o ? o.id : '', supplierId: o?.supplierId ?? x.supplierId, cierra: false }));
  };

  const guardar = async (e) => {
    e?.preventDefault();
    if (!valido || guardando) return;
    setGuardando(true);
    try {
      const factura = await createPurchaseInvoice({
        docNumber: f.docNumber.trim(), supplierId: Number(f.supplierId),
        purchaseOrderId: elegida ? Number(elegida.id) : null,
        invoiceDate: f.invoiceDate || null, dueDate: vence || null,
        amount: Number(total), taxAmount: Number(iva) || 0,
        expenseAccountId: r.gasto !== 0 && f.expenseAccountId ? Number(f.expenseAccountId) : null,
        closesOrder: f.cierra && r.falta > 0,
      });
      pushToast?.(t('supplierInvoice.done', 'Factura {{doc}} registrada', { doc: factura?.docNumber || f.docNumber.trim() }), 'success');
      onDone(factura);
    } catch (err) {
      pushToast?.(t('supplierInvoice.failed', 'No se pudo registrar la factura:') + ' ' + err.message, 'danger');
      setGuardando(false);
    }
  };

  useTourScreen({
    conProveedor: Boolean(f.supplierId && f.docNumber.trim()),
    conTotal: hayMonto && !ivaMal,
    ponerProveedor: () => setF((x) => ({
      ...x, supplierId: x.supplierId || (proveedores[0]?.id ?? ''), docNumber: x.docNumber.trim() || 'EJ-F-1050',
    })),
    ponerTotal: () => { setTocado((x) => ({ ...x, total: true, iva: false })); setF((x) => ({ ...x, total: '1120.00' })); },
    registrarFactura: guardar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal" style={{ width: 560 }} onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="modal-head">
          <h3>{t('supplierInvoice.title', 'Registrar factura de proveedor')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body">
          {error && (
            <div className="body-small" role="alert" style={{ color: 'var(--danger)', marginBottom: 12 }}>
              {t('supplierInvoice.loadFailed', 'No se pudieron cargar los datos para registrarla:')} {error}
            </div>
          )}
          <div className="form-grid">
            <div className="field span-2" data-tour="cxp-supplier">
              <label>{t('common.supplier', 'Proveedor')} *</label>
              <Autocomplete value={f.supplierId} onChange={elegirProveedor} disabled={!!orden?.supplierId}
                options={proveedores.map((s) => ({ id: s.id, name: s.name }))}
                placeholder={t('common.select', 'Seleccionar…')} emptyText={t('purchases.noSuppliers', 'Sin proveedores')}
                aria-label={t('common.supplier', 'Proveedor')} />
            </div>
            <div className="field span-2">
              <label>{t('supplierInvoice.order', 'Orden de compra (si aplica)')}</label>
              <Autocomplete value={f.orderId} onChange={elegirOrden} disabled={!!orden}
                options={ordenes.filter((o) => !f.supplierId || String(o.supplierId) === String(f.supplierId))
                  .map((o) => ({ id: o.id, name: Number(o.pending) > 0
                    ? t('supplierInvoice.orderOption', '{{doc}} · falta facturar {{amount}}', { doc: o.docNumber, amount: Q(o.pending) })
                    : o.docNumber }))}
                placeholder={t('supplierInvoice.noOrder', 'Sin orden de compra')}
                emptyText={t('supplierInvoice.noPendingOrders', 'No hay órdenes por facturar')}
                aria-label={t('supplierInvoice.order', 'Orden de compra (si aplica)')} />
            </div>
            <div className="field span-2" data-tour="cxp-number">
              <label htmlFor="factura-numero">{t('supplierInvoice.number', 'Número de factura')} *</label>
              <input id="factura-numero" className="mono" maxLength={40} value={f.docNumber}
                onChange={(e) => setF((x) => ({ ...x, docNumber: e.target.value }))} autoFocus />
            </div>
            <div className="field">
              <label>{t('cxp.fechaEmision', 'Fecha emisión')}</label>
              <DatePicker value={f.invoiceDate} onChange={(v) => setF((x) => ({ ...x, invoiceDate: v || '' }))} />
            </div>
            <div className="field" data-tour="cxp-due">
              <label>{t('cxp.vencimiento', 'Vencimiento')}</label>
              <DatePicker value={vence} onChange={(v) => { setTocado((x) => ({ ...x, vence: true })); setF((x) => ({ ...x, dueDate: v || '' })); }} />
            </div>
            <div className="field" data-tour="cxp-total">
              <label htmlFor="factura-total">{t('supplierInvoice.total', 'Total de la factura (Q)')} *</label>
              <input id="factura-total" type="number" min="0.01" step="0.01" placeholder="0.00" value={total}
                onChange={(e) => { setTocado((x) => ({ ...x, total: true })); setF((x) => ({ ...x, total: e.target.value })); }} />
            </div>
            <div className="field">
              <label htmlFor="factura-iva">{t('supplierInvoice.tax', 'IVA incluido (Q)')}</label>
              <input id="factura-iva" type="number" min="0" step="0.01" placeholder="0.00" value={iva} aria-invalid={ivaMal || undefined}
                onChange={(e) => { setTocado((x) => ({ ...x, iva: true })); setF((x) => ({ ...x, iva: e.target.value })); }} />
            </div>

            {ivaMal && (
              <div className="body-small span-2" role="alert" style={{ color: 'var(--danger)' }}>
                {t('supplierInvoice.badTax', 'El IVA debe ser menor que el total de la factura.')}
              </div>
            )}
            {datos && !recupera && (
              <div className="body-small muted span-2">
                {t('supplierInvoice.taxInCost', 'Tu empresa no recupera el IVA: se suma al costo o al gasto.')}
              </div>
            )}
            {hayMonto && r.mercaderia > 0 && (
              <div className="body-small muted span-2" role="status">
                {t('supplierInvoice.coversOrder', '{{amount}} corresponden a la mercadería de la orden.', { amount: Q(r.mercaderia) })}
                {r.gasto > 0 && ` ${t('supplierInvoice.extra', '{{amount}} van a la cuenta de gasto.', { amount: Q(r.gasto) })}`}
                {r.gasto < 0 && ` ${t('supplierInvoice.less', 'La diferencia de {{amount}} a tu favor baja la cuenta de gasto.', { amount: Q(-r.gasto) })}`}
                {r.falta > 0 && !f.cierra && ` ${t('supplierInvoice.remains', 'Quedan {{amount}} de la orden por facturar.', { amount: Q(r.falta) })}`}
              </div>
            )}
            {hayMonto && r.falta > 0 && (
              <label className="period-accept span-2">
                <input type="checkbox" checked={f.cierra} onChange={(e) => setF((x) => ({ ...x, cierra: e.target.checked }))} />
                {t('supplierInvoice.closesOrder', 'Ya no vendrá otra factura de esta orden')}
              </label>
            )}
            {datos && (r.gasto !== 0 || !elegida) && (
              <div className="field span-2">
                <label>{t('supplierInvoice.expenseAccount', 'Cuenta de gasto')}</label>
                <Autocomplete value={f.expenseAccountId} onChange={(id) => setF((x) => ({ ...x, expenseAccountId: id == null ? '' : id }))}
                  options={(datos.expenseAccounts ?? []).map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                  placeholder={t('supplierInvoice.templateAccount', 'La de la plantilla de Partidas automáticas')}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('supplierInvoice.expenseAccount', 'Cuenta de gasto')} />
              </div>
            )}
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" type="submit" disabled={!valido || guardando} data-tour="cxp-save">{t('supplierInvoice.save', 'Registrar factura')}</Button>
        </div>
      </form>
    </div>
  );
}
