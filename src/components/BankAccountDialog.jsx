// Stackline — Cuenta bancaria: una nueva o la corrección de una que ya existe.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DatePicker from './DatePicker.jsx';
import Icon from './Icon.jsx';
import { estaSuspendida } from '../lib/accountTree.js';
import { hoyISO } from '../lib/fechas.js';
import { enOtraMoneda } from '../lib/movimientosBanco.js';
import { useTourScreen } from '../tours/TourContext.js';

const VACIA = { alias: '', banco: '', tipo: 'monetaria', numero: '', moneda: 'GTQ', saldo: '', conPartida: true, equivale: '', contable: '', estado: 'active', recibeTarjeta: false, recibeTransferencias: false };
/** Lo que guarda el ERP: el código de la cuenta admite 20 caracteres y el número 40. */
const LARGO_CODIGO = 20;

/**
 * `cuenta`: la del ERP si se corrige; null si es nueva. `conMovimientos` impide cambiarle la moneda.
 * `otras`: las demás cuentas, para decir cuál recibe hoy la tarjeta o las transferencias.
 * `onSave` recibe lo que se manda al ERP y se espera a que termine.
 */
export default function BankAccountDialog({ cuenta, contables, conMovimientos = false, otras = [], onSave, onClose }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => (cuenta ? {
    alias: cuenta.alias || cuenta.accountCode, banco: cuenta.bankName ?? '', tipo: cuenta.accountType || 'monetaria',
    numero: cuenta.accountNumber || cuenta.accountCode, moneda: cuenta.currency || 'GTQ', saldo: '',
    contable: cuenta.glAccountId ?? '', estado: cuenta.status,
    recibeTarjeta: Boolean(cuenta.receivesCard), recibeTransferencias: Boolean(cuenta.receivesTransfer),
  } : { ...VACIA, saldoAl: hoyISO() }));
  const [guardando, setGuardando] = useState(false);
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const elegir = (campo) => (id) => setForm((f) => ({ ...f, [campo]: id == null ? '' : id }));

  const opciones = contables.filter((c) => c.allowsEntries !== false && !estaSuspendida(c)).map((c) => ({ id: c.id, name: `${c.code} · ${c.name}` }));
  // La que ya tiene siempre se ve, aunque hoy no se pudiera elegir.
  if (form.contable && !opciones.some((o) => String(o.id) === String(form.contable))) {
    const c = contables.find((x) => String(x.id) === String(form.contable));
    opciones.unshift({ id: form.contable, name: c ? `${c.code} · ${c.name}` : `#${form.contable}` });
  }

  // El saldo inicial entra al libro mayor con su propia partida, salvo que ya esté en la de apertura.
  const conSaldo = !cuenta && Number(form.saldo || 0) !== 0;
  const partida = conSaldo && form.conPartida;
  const pideEquivale = partida && enOtraMoneda(form.moneda);
  const completa = Boolean(form.alias.trim() && form.banco.trim() && form.numero.trim() && (!pideEquivale || Number(form.equivale) > 0));
  // Las ventas son en quetzales y solo entran a una cuenta activa.
  const puedeRecibir = !enOtraMoneda(form.moneda) && form.estado === 'active';
  const RECIBE = [
    ['recibeTarjeta', 'receivesCard', t('banks.receivesCard', 'Aquí entra lo cobrado con tarjeta')],
    ['recibeTransferencias', 'receivesTransfer', t('banks.receivesTransfer', 'Aquí entran las transferencias de las ventas')],
  ].map(([campo, delErp, texto]) => ({ campo, texto, deOtra: otras.find((c) => c[delErp] && c.id !== cuenta?.id) }));

  const cambiaContable = Boolean(cuenta && conMovimientos && String(cuenta.glAccountId ?? '') !== String(form.contable));

  const guardar = async () => {
    const numero = form.numero.trim();
    // El código sigue al número solo si nació de él.
    const codigo = cuenta && cuenta.accountCode !== (cuenta.accountNumber ?? '').slice(-LARGO_CODIGO) ? cuenta.accountCode : numero.slice(-LARGO_CODIGO);
    setGuardando(true);
    try {
      await onSave({
        accountCode: codigo, bankName: form.banco.trim(), accountType: form.tipo, currency: form.moneda,
        accountNumber: numero, alias: form.alias.trim(), balance: cuenta ? null : Number(form.saldo || 0),
        receivesCard: puedeRecibir && form.recibeTarjeta, receivesTransfer: puedeRecibir && form.recibeTransferencias,
        status: form.estado, openedDate: cuenta?.openedDate ?? null, glAccountId: form.contable ? Number(form.contable) : null,
        ...(partida ? { postOpening: true, openingDate: form.saldoAl, openingBaseAmount: pideEquivale ? Number(form.equivale) : null } : {}),
      });
    } finally { setGuardando(false); }
  };

  // Para el recorrido guiado (tours/banks.js): se respeta lo que la persona ya puso.
  useTourScreen({
    conCuenta: completa,
    ponerCuenta: ({ cambio, ...datos }) => setForm((f) => {
      const n = { ...f, ...Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, f[k].trim() ? f[k] : v])) };
      return enOtraMoneda(n.moneda) && !(Number(n.equivale) > 0) ? { ...n, equivale: String(Math.round(Math.abs(Number(n.saldo)) * cambio * 100) / 100) } : n;
    }),
    guardarCuenta: guardar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{cuenta ? t('banks.editBankAccount', 'Editar cuenta bancaria') : t('banks.newBankAccount', 'Nueva cuenta bancaria')}</h3>
          <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="modal-body">
          <div className="form-grid" data-tour="ban-form">
            <div className="field span-2">
              <label htmlFor="ban-alias">{t('banks.aliasName', 'Alias / Nombre')}</label>
              <input id="ban-alias" maxLength={160} placeholder={t('banks.aliasPlaceholder', 'Ej. Cuenta Principal GTQ')} value={form.alias} onChange={poner('alias')} />
            </div>
            <div className="field">
              <label htmlFor="ban-banco">{t('banks.bank', 'Banco')}</label>
              <input id="ban-banco" maxLength={80} placeholder={t('banks.bankPlaceholder', 'Ej. Banco Industrial')} value={form.banco} onChange={poner('banco')} />
            </div>
            <div className="field">
              <label>{t('common.type', 'Tipo')}</label>
              <Autocomplete value={form.tipo} onChange={elegir('tipo')} allowClear={false}
                options={[{ id: 'monetaria', name: t('banks.types.monetary', 'Monetaria') }, { id: 'ahorro', name: t('banks.types.savings', 'Ahorro') }, { id: 'inversion', name: t('banks.types.investment', 'Inversión') }]}
                emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('banks.tipoDeCuenta', 'Tipo de cuenta')} />
            </div>
            <div className="field">
              <label htmlFor="ban-numero">{t('banks.accountNumber', 'N.° de cuenta')}</label>
              <input id="ban-numero" maxLength={40} placeholder="0000000-0" value={form.numero} onChange={poner('numero')} />
            </div>
            <div className="field">
              <label>{t('banks.currency', 'Moneda')}</label>
              <Autocomplete value={form.moneda} onChange={elegir('moneda')} allowClear={false} disabled={conMovimientos}
                options={[{ id: 'GTQ', name: t('banks.gtq', 'GTQ — Quetzal') }, { id: 'USD', name: t('banks.usd', 'USD — Dólar') }]}
                emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('banks.currency', 'Moneda')} />
              {conMovimientos && <div className="cfg-hint">{t('banks.currencyLocked', 'Ya tiene movimientos: no se puede cambiar.')}</div>}
            </div>
            {cuenta ? (
              <div className="field span-2">
                <label>{t('common.status', 'Estado')}</label>
                <Autocomplete value={form.estado} onChange={elegir('estado')} allowClear={false}
                  options={[{ id: 'active', name: t('banks.accountActive', 'Activa') }, { id: 'inactive', name: t('banks.accountInactive', 'Inactiva') }]}
                  emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('common.status', 'Estado')} />
                {form.estado === 'inactive' && <div className="cfg-hint">{t('banks.inactiveHint', 'Deja de salir al cobrar, pagar y transferir. Conserva su saldo y sus movimientos.')}</div>}
              </div>
            ) : (
              <div className={`field${partida ? '' : ' span-2'}`}>
                <label htmlFor="ban-saldo">{t('banks.openingBalance', 'Saldo inicial')}</label>
                <input id="ban-saldo" type="number" step="0.01" placeholder="0.00" value={form.saldo} onChange={poner('saldo')} />
              </div>
            )}
            {partida && (
              <div className="field">
                <label>{t('banks.openingAt', 'Saldo al día')}</label>
                <DatePicker value={form.saldoAl} max={hoyISO()} allowClear={false} onChange={(iso) => setForm((f) => ({ ...f, saldoAl: iso }))}
                  aria-label={t('banks.openingAt', 'Saldo al día')} />
              </div>
            )}
            {pideEquivale && (
              <div className="field span-2">
                <label htmlFor="ban-equivale">{t('banks.baseAmount', 'Vale en quetzales')}</label>
                <input id="ban-equivale" type="number" min="0" step="0.01" placeholder="0.00" value={form.equivale} onChange={poner('equivale')} />
                <div className="cfg-hint">{t('banks.baseAmountHint', 'Para su partida en Contabilidad.')}</div>
              </div>
            )}
            {conSaldo && (
              <div className="field span-2">
                <label className="period-accept">
                  <input type="checkbox" checked={form.conPartida} onChange={(e) => setForm((f) => ({ ...f, conPartida: e.target.checked }))} />
                  <span>{t('banks.openingPost', 'Registrar también su partida en Contabilidad')}</span>
                </label>
                <div className="cfg-hint">{t('banks.openingPostHint', 'Quítalo si ese dinero ya está en tu partida de apertura: se contaría dos veces.')}</div>
              </div>
            )}
            <div className="field span-2">
              <label>{t('banks.ledgerAccount', 'Cuenta contable')} ({t('common.optional', 'opcional')})</label>
              <Autocomplete value={form.contable} onChange={elegir('contable')} options={opciones}
                placeholder={t('banks.ledgerDefault', 'La general de bancos')} emptyText={t('accounting.noAccounts', 'Sin cuentas')}
                aria-label={t('banks.ledgerAccount', 'Cuenta contable')} />
              <div className="cfg-hint">{cambiaContable
                ? t('banks.ledgerChanged', 'Cuenta de aquí en adelante: las partidas que ya existen se quedan en la anterior.')
                : t('banks.ledgerHint', 'Donde se anotan sus cobros, pagos y transferencias.')}</div>
            </div>
            {puedeRecibir && (
              <div className="field span-2 bank-receives">
                {RECIBE.map(({ campo, texto, deOtra }) => (
                  <label key={campo} className="period-accept">
                    <input type="checkbox" checked={form[campo]} onChange={(e) => setForm((f) => ({ ...f, [campo]: e.target.checked }))} />
                    <span>{texto}{form[campo] && deOtra && <span className="cfg-hint">{t('banks.receivesMoves', 'Hoy la recibe {{cuenta}}: pasará a esta.', { cuenta: deOtra.alias || deOtra.accountCode })}</span>}</span>
                  </label>
                ))}
                <div className="cfg-hint">{t('banks.receivesHint', 'Lo del POS, los proyectos y la clínica sale aquí y se puede conciliar. Sin marcar, se queda en Caja.')}</div>
              </div>
            )}
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={guardando || !completa} onClick={guardar} data-tour="ban-create">
            {cuenta ? t('common.save', 'Guardar') : t('banks.createAccount', 'Crear cuenta')}
          </Button>
        </div>
      </div>
    </div>
  );
}
