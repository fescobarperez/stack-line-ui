// ReceivablePaymentDialog — registrar un cobro de un cliente.
//
// Es el mismo diálogo en Cuentas por cobrar (contra un documento) y en
// Clientes (a cuenta). Antes Clientes tenía el suyo, que no pedía la cuenta
// bancaria: el ERP la exige y toda transferencia fallaba.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import BankAmountField from './BankAmountField.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { createPayment, listPaymentAccounts } from '../api/receivables.js';
import { hoyISO } from '../lib/fechas.js';
import { monedaAparte } from '../lib/movimientosBanco.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Debe coincidir con BANK_METHODS de PaymentService: efectivo va a la caja y
// la tarjeta liquida después, por una vía que este cobro no conoce.
const CON_BANCO = new Set(['transferencia', 'deposito']);
// Efectivo y cheque entran a una cuenta de caja (detalle, saldo débito).
const CON_CAJA = new Set(['efectivo', 'cheque']);

/**
 * @param cliente   { id, name }
 * @param documento { saleId, docNumber } si se abona a una factura; sin él, es a cuenta
 * @param pendiente lo que debe (de la factura o del cliente)
 * @param onDone    recibe el cobro registrado
 */
export default function ReceivablePaymentDialog({ cliente, documento = null, pendiente, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ amount: '', method: 'efectivo', reference: '', notes: '', bankAccountId: '', cashAccountId: '', bankAmount: '' });
  const [cuentas, setCuentas] = useState({ banks: [], cash: [], cargando: true, error: null });
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    let vigente = true;
    listPaymentAccounts()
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
  const conCaja = CON_CAJA.has(form.method);
  // La cuenta elegida, si no está en quetzales: también se dice cuánto entró en su moneda.
  const aparte = conBanco ? monedaAparte(cuentas.banks, form.bankAccountId) : null;

  const guardar = async (e) => {
    e?.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) { pushToast?.(t('cxc.ingresaUnMontoValido', 'Ingresa un monto válido'), 'danger'); return; }
    if (conBanco && !form.bankAccountId) {
      pushToast?.(t('cxc.eligeCuentaBancaria', 'Elige la cuenta bancaria a la que entró el dinero'), 'danger');
      return;
    }
    if (aparte && !(Number(form.bankAmount) > 0)) {
      pushToast?.(t('banks.fx.missingIn', 'Escribe cuánto entró a la cuenta, en {{moneda}}', { moneda: aparte }), 'danger');
      return;
    }
    setGuardando(true);
    try {
      const pago = await createPayment({
        clientId: cliente.id, saleId: documento?.saleId ?? null, amount,
        method: form.method, reference: form.reference.trim() || null, notes: form.notes.trim() || null,
        bankAccountId: conBanco ? Number(form.bankAccountId) : null,
        cashAccountId: conCaja && form.cashAccountId ? Number(form.cashAccountId) : null,
        bankAmount: aparte ? Number(form.bankAmount) : null,
        paymentDate: hoyISO(),
      });
      pushToast?.(t('cxc.abonoDeRegistrado', 'Abono de {{amt}} registrado', { amt: Q(amount) }), 'success');
      onDone(pago);
    } catch (err) {
      pushToast?.(t('cxc.noSePudoRegistrarElAbono', 'No se pudo registrar el abono:') + ' ' + err.message, 'danger');
      setGuardando(false);
    }
  };

  useTourScreen({
    conMonto: parseFloat(form.amount) > 0,
    ponerMonto: () => set('amount', (Number(pendiente) / 2).toFixed(2)),
    registrarCobro: guardar,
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
          <h3>{documento
            ? `${t('cxc.registrarCobro', 'Registrar cobro ·')} ${documento.docNumber}`
            : t('clients.payment.title', 'Registrar pago')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="muted body-small">
            {cliente.name} {t('cxc.pendiente', '· pendiente')} <strong>{Q(pendiente)}</strong>
          </div>
          <div className="field" data-tour="cxc-amount">
            <label htmlFor="cobro-monto">{t('cxc.montoDelAbono', 'Monto del abono')}</label>
            <input id="cobro-monto" type="number" min="0" step="0.01" placeholder="0.00" value={form.amount}
              onChange={(e) => set('amount', e.target.value)} autoFocus />
          </div>
          <div className="field" data-tour="cxc-method">
            <label>{t('cxc.metodo', 'Método')}</label>
            <Autocomplete value={form.method} onChange={(id) => set('method', id == null ? '' : String(id))}
              options={metodos} allowClear={false} emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('cxc.metodo', 'Método')} />
          </div>
          {/* Sin cuenta, el cobro baja lo que debe el cliente pero no aparece
              en ningún extracto y la conciliación no cuadra. */}
          {conBanco && (
            <div className="field" data-tour="cxc-account">
              <label>{t('cxc.cuentaBancaria', 'Cuenta bancaria *')}</label>
              {!cuentas.cargando && !cuentas.error && cuentas.banks.length === 0 ? (
                <div className="body-small" style={{ color: 'var(--danger)' }}>
                  {t('cxc.creaCuentaBancaria', 'No hay cuentas bancarias activas. Registra una en Bancos y Cuentas para cobrar por este medio.')}
                </div>
              ) : (
                <Autocomplete value={form.bankAccountId} onChange={(id) => set('bankAccountId', id == null ? '' : String(id))}
                  options={cuentas.banks} placeholder={t('common.select', 'Seleccionar…')}
                  emptyText={t('cxc.sinCuentasBancarias', 'Sin cuentas bancarias')}
                  aria-label={t('cxc.cuentaBancaria2', 'Cuenta bancaria')} />
              )}
            </div>
          )}
          {aparte && <BankAmountField moneda={aparte} monto={form.amount} valor={form.bankAmount} onChange={(v) => set('bankAmount', v)} />}
          {/* Elegir la caja resuelve el error 'posting.cash' sin ir a Configuración. */}
          {conCaja && (
            <div className="field" data-tour="cxc-account">
              <label>{t('cxc.cuentaDeCaja', 'Cuenta de caja')}</label>
              {!cuentas.cargando && !cuentas.error && cuentas.cash.length === 0 ? (
                <div className="body-small" style={{ color: 'var(--danger)' }}>
                  {t('cxc.noHayCuentasDeCajaDe', 'No hay cuentas de caja habilitadas. Créalas junto a Caja en Contabilidad → Plan de cuentas.')}
                </div>
              ) : (
                <Autocomplete value={form.cashAccountId} onChange={(id) => set('cashAccountId', id == null ? '' : String(id))}
                  options={cuentas.cash.map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                  allowClear={false} emptyText={t('cxc.sinCuentasDeCaja', 'Sin cuentas de caja')}
                  aria-label={t('cxc.cuentaDeCaja', 'Cuenta de caja')} />
              )}
            </div>
          )}
          {cuentas.error && (conBanco || conCaja) && (
            <div className="body-small" role="alert" style={{ color: 'var(--danger)' }}>
              {t('cxc.accountsFailed', 'No se pudieron cargar las cuentas: ')}{cuentas.error}
            </div>
          )}
          <div className="field">
            <label htmlFor="cobro-ref">{t('cxc.referenciaOpcional', 'Referencia (opcional)')}</label>
            <input id="cobro-ref" value={form.reference} onChange={(e) => set('reference', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cobro-notas">{t('cxc.notasOpcional', 'Notas (opcional)')}</label>
            <input id="cobro-notas" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" type="submit" disabled={guardando} data-tour="cxc-save">{t('cxc.registrarAbono', 'Registrar abono')}</Button>
        </div>
      </form>
    </div>
  );
}
