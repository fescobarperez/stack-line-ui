// SupplierPaymentDialog — registrar un pago a un proveedor contra su factura.
//
// Pide de dónde sale el dinero: con eso el ERP deja el retiro en el banco y la
// partida contable contra esa cuenta. Es el espejo de ReceivablePaymentDialog.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import BankAmountField from './BankAmountField.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { createSupplierPayment, listSupplierPaymentAccounts } from '../api/wave2.js';
import { hoyISO } from '../lib/fechas.js';
import { monedaAparte } from '../lib/movimientosBanco.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Debe coincidir con CON_BANCO de PayableService. El cheque también sale del
// banco: aquí lo gira la empresa. La tarjeta es opcional: se liquida después.
const CON_BANCO = new Set(['transferencia', 'deposito', 'cheque']);

/**
 * @param factura { id, apiId, supplierId, supplierName, balance }
 * @param onDone  se llama ya registrado el pago
 */
export default function SupplierPaymentDialog({ factura, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ amount: Number(factura.balance).toFixed(2), method: 'efectivo', reference: '', bankAccountId: '', cashAccountId: '', bankAmount: '' });
  const [cuentas, setCuentas] = useState({ banks: [], cash: [], cargando: true, error: null });
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    let vigente = true;
    listSupplierPaymentAccounts()
      .then((r) => {
        if (!vigente) return;
        const banks = r?.banks ?? [];
        const cash = r?.cash ?? [];
        setCuentas({ banks, cash, cargando: false, error: null });
        // La primera es la de la plantilla de Partidas automáticas.
        const caja = cash[0];
        setForm((f) => ({
          ...f,
          cashAccountId: f.cashAccountId || (caja ? String(caja.id) : ''),
          bankAccountId: f.bankAccountId || (banks.length === 1 ? String(banks[0].id) : ''),
        }));
      })
      .catch((err) => { if (vigente) setCuentas({ banks: [], cash: [], cargando: false, error: err.message }); });
    return () => { vigente = false; };
  }, []);

  const conBanco = CON_BANCO.has(form.method);
  const conTarjeta = form.method === 'tarjeta';
  const conCaja = form.method === 'efectivo';
  // La cuenta elegida, si no está en quetzales: también se dice cuánto salió en su moneda.
  const aparte = conBanco || conTarjeta ? monedaAparte(cuentas.banks, form.bankAccountId) : null;
  const monto = parseFloat(form.amount);
  const valido = monto > 0 && monto <= factura.balance + 0.004;

  const guardar = async (e) => {
    e?.preventDefault();
    if (!valido) return;
    if (conBanco && !form.bankAccountId) {
      pushToast?.(t('cxp.eligeCuentaBancaria', 'Elige la cuenta bancaria de la que salió el dinero'), 'danger');
      return;
    }
    if (aparte && !(Number(form.bankAmount) > 0)) {
      pushToast?.(t('banks.fx.missingOut', 'Escribe cuánto salió de la cuenta, en {{moneda}}', { moneda: aparte }), 'danger');
      return;
    }
    setGuardando(true);
    try {
      await createSupplierPayment({
        supplierId: factura.supplierId, purchaseInvoiceId: factura.apiId, amount: monto,
        paymentDate: hoyISO(), method: form.method, reference: form.reference.trim() || null,
        notes: `Pago a ${factura.id}`,
        bankAccountId: (conBanco || conTarjeta) && form.bankAccountId ? Number(form.bankAccountId) : null,
        cashAccountId: conCaja && form.cashAccountId ? Number(form.cashAccountId) : null,
        bankAmount: aparte ? Number(form.bankAmount) : null,
      });
      pushToast?.(t('cxp.pagoDeRegistrado', 'Pago de {{amt}} registrado — {{id}}', { amt: Q(monto), id: factura.id }), 'success');
      onDone();
    } catch (err) {
      pushToast?.(t('cxp.noSePudoRegistrarElPago', 'No se pudo registrar el pago:') + ' ' + err.message, 'danger');
      setGuardando(false);
    }
  };

  useTourScreen({
    conPago: valido,
    ponerPago: () => set('amount', Number(factura.balance).toFixed(2)),
    registrarPago: guardar,
  });

  const metodos = [
    { id: 'efectivo', name: t('cxc.efectivo', 'Efectivo') }, { id: 'transferencia', name: t('cxc.transferencia', 'Transferencia') },
    { id: 'deposito', name: t('cxc.deposito', 'Depósito') }, { id: 'cheque', name: t('cxc.cheque', 'Cheque') },
    { id: 'tarjeta', name: t('cxc.tarjeta', 'Tarjeta') },
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="modal-head">
          <h3>{t('cxp.registrarPago', 'Registrar pago')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-tour="cxp-payment">
          <div className="muted body-small">
            {factura.supplierName} · {factura.id} {t('cxc.pendiente', '· pendiente')} <strong>{Q(factura.balance)}</strong>
          </div>
          <div className="field">
            <label htmlFor="pago-monto">{t('cxp.montoAPagarQ', 'Monto a pagar (Q)')}</label>
            <input id="pago-monto" type="number" min="0.01" max={factura.balance} step="0.01" value={form.amount}
              onChange={(e) => set('amount', e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label>{t('cxp.metodoDePago', 'Método de pago')}</label>
            <Autocomplete value={form.method} onChange={(id) => set('method', id == null ? '' : String(id))}
              options={metodos} allowClear={false} emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('cxp.metodoDePago', 'Método de pago')} />
          </div>
          {(conBanco || (conTarjeta && cuentas.banks.length > 0)) && (
            <div className="field">
              <label>{conBanco ? t('cxp.saleDelBanco', 'Sale de la cuenta *') : t('cxp.saleDelBancoOpcional', 'Sale de la cuenta (opcional)')}</label>
              {!cuentas.cargando && !cuentas.error && cuentas.banks.length === 0 ? (
                <div className="body-small" style={{ color: 'var(--danger)' }}>
                  {t('cxp.creaCuentaBancaria', 'No hay cuentas bancarias activas. Registra una en Bancos y Cuentas para pagar por este medio.')}
                </div>
              ) : (
                <Autocomplete value={form.bankAccountId} onChange={(id) => set('bankAccountId', id == null ? '' : String(id))}
                  options={cuentas.banks} placeholder={t('common.select', 'Seleccionar…')}
                  emptyText={t('cxc.sinCuentasBancarias', 'Sin cuentas bancarias')}
                  aria-label={t('cxc.cuentaBancaria2', 'Cuenta bancaria')} />
              )}
            </div>
          )}
          {aparte && <BankAmountField moneda={aparte} monto={form.amount} valor={form.bankAmount} onChange={(v) => set('bankAmount', v)} sale />}
          {conCaja && cuentas.cash.length > 0 && (
            <div className="field">
              <label>{t('cxc.cuentaDeCaja', 'Cuenta de caja')}</label>
              <Autocomplete value={form.cashAccountId} onChange={(id) => set('cashAccountId', id == null ? '' : String(id))}
                options={cuentas.cash.map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                allowClear={false} emptyText={t('cxc.sinCuentasDeCaja', 'Sin cuentas de caja')}
                aria-label={t('cxc.cuentaDeCaja', 'Cuenta de caja')} />
            </div>
          )}
          {cuentas.error && (
            <div className="body-small" role="alert" style={{ color: 'var(--danger)' }}>
              {t('cxc.accountsFailed', 'No se pudieron cargar las cuentas: ')}{cuentas.error}
            </div>
          )}
          {!conCaja && (
            <div className="field">
              <label htmlFor="pago-ref">{t('clients.payment.reference', 'Referencia / No. cheque / transferencia')}</label>
              <input id="pago-ref" value={form.reference} onChange={(e) => set('reference', e.target.value)}
                placeholder={t('cxp.ejTrf49102', 'Ej. TRF-49102')} />
            </div>
          )}
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" type="submit" disabled={!valido || guardando} data-tour="cxp-pay">{t('cxp.registrarPago', 'Registrar pago')}</Button>
        </div>
      </form>
    </div>
  );
}
