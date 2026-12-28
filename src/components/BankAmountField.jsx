// BankAmountField — cuánto se movió en una cuenta que no está en quetzales.
//
// Un cobro o un pago siempre va en quetzales. Si pasa por una cuenta en dólares, el
// ERP pide también cuántos dólares fueron: con un solo número, un pago de Q 780 le
// sacaba $ 780 al banco.
import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * @param moneda la de la cuenta (lib/movimientosBanco.js, monedaAparte)
 * @param monto  lo que se cobra o se paga, en quetzales
 * @param sale   true si el dinero sale de la cuenta
 */
export default function BankAmountField({ moneda, monto, valor, onChange, sale = false }) {
  const { t } = useTranslation();
  const cambio = Number(monto) > 0 && Number(valor) > 0 ? Number(monto) / Number(valor) : null;
  return (
    <div className="field">
      <label htmlFor="banco-monto">{sale ? t('banks.fx.out', 'Salió del banco ({{moneda}}) *', { moneda }) : t('banks.fx.in', 'Entró al banco ({{moneda}}) *', { moneda })}</label>
      <input id="banco-monto" type="number" min="0" step="0.01" placeholder="0.00" value={valor} onChange={(e) => onChange(e.target.value)} />
      <div className="cfg-hint">{cambio
        ? t('banks.fx.rate', 'A un cambio de Q {{cambio}} por {{moneda}}.', { cambio: cambio.toFixed(cambio < 0.1 ? 5 : 2), moneda })
        : t('banks.fx.hint', 'Esa cuenta no está en quetzales: escribe lo que dice el banco.')}</div>
    </div>
  );
}
