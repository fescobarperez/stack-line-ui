// Stackline — Lo que el banco cobró o pagó por su cuenta: una comisión, un interés.
// Los cobros, los pagos y las transferencias ya dejan su movimiento; esto es lo demás.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DatePicker from './DatePicker.jsx';
import Icon from './Icon.jsx';
import { useAccounts } from '../hooks/useAccounting.js';
import { estaSuspendida } from '../lib/accountTree.js';
import { hoyISO } from '../lib/fechas.js';
import { CLASES_MOVIMIENTO, enMoneda, enOtraMoneda } from '../lib/movimientosBanco.js';

/**
 * `cuentas`: las activas, como las da el ERP. `inicial`: lo que ya se sabe
 * ({ cuenta, clase, monto, fecha }). `fija`: la cuenta no se puede cambiar.
 * `onSave(cuentaId, datos)` recibe lo que se manda al ERP y se espera a que termine.
 */
export default function BankMovementDialog({ cuentas, inicial = {}, fija = false, onSave, onClose }) {
  const { t } = useTranslation();
  const { items: contables } = useAccounts();
  const [form, setForm] = useState({
    cuenta: String(inicial.cuenta ?? (cuentas.length === 1 ? cuentas[0].id : '')), clase: inicial.clase ?? 'comision',
    monto: inicial.monto ? String(inicial.monto) : '', equivale: '', fecha: inicial.fecha ?? hoyISO(), contra: '', concepto: '', referencia: '',
  });
  const [guardando, setGuardando] = useState(false);
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const elegir = (campo) => (id) => setForm((f) => ({ ...f, [campo]: id == null ? '' : String(id) }));

  const cuenta = cuentas.find((c) => String(c.id) === form.cuenta);
  const clase = CLASES_MOVIMIENTO[form.clase];
  const aparte = Boolean(cuenta) && enOtraMoneda(cuenta.currency);
  const monto = Number(form.monto);
  const completa = Boolean(cuenta && monto > 0 && form.fecha && (!aparte || Number(form.equivale) > 0) && (!clase.pideContra || form.contra));

  const guardar = async () => {
    setGuardando(true);
    try {
      await onSave(cuenta.id, {
        kind: form.clase, amount: monto, baseAmount: aparte ? Number(form.equivale) : null,
        contraAccountId: clase.pideContra ? Number(form.contra) : null, movementDate: form.fecha,
        description: form.concepto.trim() || null, reference: form.referencia.trim() || null,
      });
    } finally { setGuardando(false); }
  };

  const contrapartidas = contables.filter((c) => c.allowsEntries !== false && !estaSuspendida(c) && c.id !== cuenta?.glAccountId)
    .map((c) => ({ id: c.id, name: `${c.code} · ${c.name}` }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal bank-movement" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('banks.note.title', 'Comisión o interés')}</h3>
          <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="field span-2">
              <label>{t('banks.account', 'Cuenta')}</label>
              <Autocomplete value={form.cuenta} onChange={elegir('cuenta')} disabled={fija} allowClear={false}
                options={cuentas.map((c) => ({ id: c.id, name: `${c.alias || c.accountCode} (${c.currency})` }))}
                placeholder={t('common.selectDots', 'Seleccionar…')} emptyText={t('banks.noAccounts', 'Sin cuentas')}
                aria-label={t('banks.note.account', 'Cuenta del movimiento')} />
            </div>
            <div className="field span-2">
              <label>{t('banks.note.kind', '¿Qué fue?')}</label>
              <Autocomplete value={form.clase} onChange={elegir('clase')} allowClear={false}
                options={[
                  { id: 'comision', name: t('banks.note.fee', 'Comisión que cobró el banco') }, { id: 'interes', name: t('banks.note.interest', 'Interés que pagó el banco') },
                  { id: 'cargo', name: t('banks.note.otherOut', 'Otro cargo') }, { id: 'abono', name: t('banks.note.otherIn', 'Otro abono') },
                ]}
                emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('banks.note.kind', '¿Qué fue?')} />
              <div className="cfg-hint">{clase.entra ? t('banks.note.goesIn', 'Entra a la cuenta y queda en Contabilidad.') : t('banks.note.goesOut', 'Sale de la cuenta y queda en Contabilidad.')}</div>
            </div>
            <div className="field">
              <label htmlFor="mov-monto">{aparte ? t('banks.note.amountIn', 'Monto ({{moneda}})', { moneda: cuenta.currency }) : t('common.amount', 'Monto')}</label>
              <input id="mov-monto" type="number" min="0" step="0.01" placeholder="0.00" value={form.monto} onChange={poner('monto')} autoFocus />
              {cuenta && <div className="cfg-hint">{t('banks.currentBalance', 'Saldo actual')}: {enMoneda(cuenta.balance, cuenta.currency)}</div>}
            </div>
            <div className="field">
              <label>{t('common.date', 'Fecha')}</label>
              <DatePicker value={form.fecha} max={hoyISO()} allowClear={false} onChange={(iso) => setForm((f) => ({ ...f, fecha: iso }))}
                aria-label={t('common.date', 'Fecha')} />
            </div>
            {aparte && (
              <div className="field span-2">
                <label htmlFor="mov-equivale">{t('banks.baseAmount', 'Vale en quetzales')}</label>
                <input id="mov-equivale" type="number" min="0" step="0.01" placeholder="0.00" value={form.equivale} onChange={poner('equivale')} />
                <div className="cfg-hint">{t('banks.baseAmountHint', 'Para su partida en Contabilidad.')}</div>
              </div>
            )}
            {clase.pideContra && (
              <div className="field span-2">
                <label>{t('banks.note.contra', 'Contra la cuenta contable')}</label>
                <Autocomplete value={form.contra} onChange={elegir('contra')} options={contrapartidas}
                  placeholder={t('common.selectDots', 'Seleccionar…')} emptyText={t('accounting.noAccounts', 'Sin cuentas')}
                  aria-label={t('banks.note.contra', 'Contra la cuenta contable')} />
                <div className="cfg-hint">{t('banks.note.contraHint', 'De qué es: un impuesto, un gasto, un reintegro…')}</div>
              </div>
            )}
            <div className="field">
              <label htmlFor="mov-concepto">{t('banks.concept', 'Concepto')} ({t('common.optional', 'opcional')})</label>
              <input id="mov-concepto" maxLength={200} value={form.concepto} onChange={poner('concepto')} />
            </div>
            <div className="field">
              <label htmlFor="mov-referencia">{t('common.reference', 'Referencia')} ({t('common.optional', 'opcional')})</label>
              <input id="mov-referencia" maxLength={80} placeholder={t('banks.note.referencePlaceholder', 'Como sale en el estado de cuenta')} value={form.referencia} onChange={poner('referencia')} />
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button variant="accent" icon="check" disabled={guardando || !completa} onClick={guardar}>{t('banks.register', 'Registrar')}</Button>
        </div>
      </div>
    </div>
  );
}
