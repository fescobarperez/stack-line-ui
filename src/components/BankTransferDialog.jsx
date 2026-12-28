// Stackline — Transferencia entre dos cuentas de la empresa. Aquí solo se anota:
// el ERP mueve los dos saldos y registra la partida, todo junto o nada.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DatePicker from './DatePicker.jsx';
import Icon from './Icon.jsx';
import { hoyISO } from '../lib/fechas.js';
import { enMoneda, pideTraslado } from '../lib/movimientosBanco.js';
import { useTourScreen } from '../tours/TourContext.js';

/**
 * `cuentas`: las activas, como las da el ERP. `origen`: la que ya viene elegida, si hay una.
 * `onSave` recibe lo que se manda al ERP y se espera a que termine.
 */
export default function BankTransferDialog({ cuentas, origen: inicial = '', onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ origen: String(inicial), destino: '', monto: '', recibe: '', equivale: '', concepto: '', fecha: hoyISO() });
  const [aunque, setAunque] = useState(false);   // se registra aunque el saldo no alcance
  const [guardando, setGuardando] = useState(false);
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const elegir = (campo) => (id) => { setAunque(false); setForm((f) => ({ ...f, [campo]: id == null ? '' : String(id) })); };

  const cuenta = (id) => cuentas.find((c) => String(c.id) === String(id));
  const nombre = (c) => c.alias || c.accountCode;
  const origen = cuenta(form.origen);
  const destino = cuenta(form.destino);
  const pide = pideTraslado(origen, destino);
  const monto = Number(form.monto);
  const noAlcanza = Boolean(origen) && monto > Number(origen.balance || 0);
  const completa = Boolean(origen && destino && origen !== destino && monto > 0 && form.concepto.trim() && form.fecha
    && (!pide.recibe || Number(form.recibe) > 0) && (!pide.equivale || Number(form.equivale) > 0) && (!noAlcanza || aunque));

  const guardar = async () => {
    setGuardando(true);
    try {
      await onSave({
        fromAccountId: origen.id, toAccountId: destino.id, amount: monto,
        receivedAmount: pide.recibe ? Number(form.recibe) : null, baseAmount: pide.equivale ? Number(form.equivale) : null,
        transferDate: form.fecha, description: form.concepto.trim(), allowNegative: noAlcanza && aunque,
      });
    } finally { setGuardando(false); }
  };

  // Para el recorrido guiado (tours/banks.js): se respeta lo que la persona ya puso.
  useTourScreen({
    conTraslado: completa,
    ponerTraslado: ({ monto: sugerido, concepto, cambio }) => {
      const de = origen ?? cuentas.find((c) => c !== destino && (!destino || c.currency === destino.currency)) ?? cuentas.find((c) => c !== destino);
      const a = destino && destino !== de ? destino : cuentas.find((c) => c !== de && c.currency === de.currency) ?? cuentas.find((c) => c !== de);
      const falta = pideTraslado(de, a);
      const sale = monto > 0 ? form.monto : sugerido;
      const cambiado = (v) => String(Math.round((de.currency === 'GTQ' ? v / cambio : v * cambio) * 100) / 100);
      setForm((f) => ({
        ...f, origen: String(de.id), destino: String(a.id), monto: sale, concepto: f.concepto.trim() ? f.concepto : concepto, fecha: f.fecha || hoyISO(),
        recibe: falta.recibe && !(Number(f.recibe) > 0) ? cambiado(Number(sale)) : f.recibe,
        equivale: falta.equivale && !(Number(f.equivale) > 0) ? cambiado(Number(sale)) : f.equivale,
      }));
      setAunque(Number(sale) > Number(de.balance || 0));
    },
    registrarTraslado: guardar,
  });

  const opciones = (otra) => cuentas.filter((c) => String(c.id) !== otra).map((c) => ({ id: c.id, name: `${nombre(c)} (${c.currency})` }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('banks.newTransferTitle', 'Nueva transferencia')}</h3>
          <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body">
          <div className="form-grid" data-tour="ban-move">
            <div className="field span-2">
              <label>{t('banks.originAccount', 'Cuenta origen')}</label>
              <Autocomplete value={form.origen} onChange={elegir('origen')} options={opciones(form.destino)}
                placeholder={t('common.selectDots', 'Seleccionar…')} emptyText={t('banks.noAccounts', 'Sin cuentas')}
                aria-label={t('banks.from', 'Cuenta origen')} />
            </div>
            <div className="field span-2">
              <label>{t('banks.destinationAccount', 'Cuenta destino')}</label>
              <Autocomplete value={form.destino} onChange={elegir('destino')} options={opciones(form.origen)}
                placeholder={t('common.selectDots', 'Seleccionar…')} emptyText={t('banks.noAccounts', 'Sin cuentas')}
                aria-label={t('banks.to', 'Cuenta destino')} />
            </div>
            <div className="field">
              <label htmlFor="trf-monto">{pide.recibe ? t('banks.amountOut', 'Sale ({{moneda}})', { moneda: origen.currency }) : t('common.amount', 'Monto')}</label>
              <input id="trf-monto" type="number" min="0" step="0.01" placeholder="0.00" value={form.monto} onChange={poner('monto')} />
              {origen && <div className="cfg-hint">{t('banks.available', 'Disponible')}: {enMoneda(origen.balance, origen.currency)}</div>}
            </div>
            {pide.recibe && (
              <div className="field">
                <label htmlFor="trf-recibe">{t('banks.amountIn', 'Entra ({{moneda}})', { moneda: destino.currency })}</label>
                <input id="trf-recibe" type="number" min="0" step="0.01" placeholder="0.00" value={form.recibe} onChange={poner('recibe')} />
                <div className="cfg-hint">{t('banks.amountInHint', 'Lo que llegó a {{cuenta}}.', { cuenta: nombre(destino) })}</div>
              </div>
            )}
            {pide.equivale && (
              <div className="field">
                <label htmlFor="trf-equivale">{t('banks.baseAmount', 'Vale en quetzales')}</label>
                <input id="trf-equivale" type="number" min="0" step="0.01" placeholder="0.00" value={form.equivale} onChange={poner('equivale')} />
                <div className="cfg-hint">{t('banks.baseAmountHint', 'Para su partida en Contabilidad.')}</div>
              </div>
            )}
            <div className={`field ${pide.recibe || pide.equivale ? 'span-2' : ''}`}>
              <label>{t('common.date', 'Fecha')}</label>
              <DatePicker value={form.fecha} max={hoyISO()} allowClear={false} onChange={(iso) => setForm((f) => ({ ...f, fecha: iso }))}
                aria-label={t('common.date', 'Fecha')} />
            </div>
            <div className="field span-2">
              <label htmlFor="trf-concepto">{t('banks.concept', 'Concepto')}</label>
              <input id="trf-concepto" maxLength={200} placeholder={t('banks.conceptPlaceholder', 'Descripción del traslado…')} value={form.concepto} onChange={poner('concepto')} />
            </div>
            {noAlcanza && (
              <div className="cfg-note warn span-2">
                <label className="period-accept">
                  <input type="checkbox" checked={aunque} onChange={(e) => setAunque(e.target.checked)} />
                  <span>{t('banks.notEnough', '{{cuenta}} solo tiene {{saldo}}. Registrarla de todos modos y dejar su saldo en negativo.',
                    { cuenta: nombre(origen), saldo: enMoneda(origen.balance, origen.currency) })}</span>
                </label>
              </div>
            )}
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button variant="accent" icon="check" disabled={guardando || !completa} onClick={guardar} data-tour="ban-move-save">{t('banks.register', 'Registrar')}</Button>
        </div>
      </div>
    </div>
  );
}
