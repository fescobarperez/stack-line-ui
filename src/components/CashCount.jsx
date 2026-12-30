// Stackline — Billetes y monedas de un conteo de efectivo
// Con `onChange` se escribe cuántos hay de cada valor; sin él, se ve un conteo ya guardado.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { claveDe } from '../lib/conteo.js';

const monto = (centavos) => (centavos / 100).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** «Q 200», pero «Q 0.50». */
const nombre = (centavos) => `Q ${centavos % 100 ? monto(centavos) : (centavos / 100).toLocaleString('es-GT')}`;

/** Enter pasa a la siguiente cantidad: a medio conteo no debe cerrar la caja. */
function pasarAlSiguiente(e) {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const campos = [...e.currentTarget.querySelectorAll('input')];
  (campos[campos.indexOf(e.target) + 1] ?? e.currentTarget.closest('form')?.querySelector('[type="submit"]'))?.focus();
}

export default function CashCount({ denominaciones, cantidades, onChange }) {
  const { t } = useTranslation();
  const grupos = [
    ['bill', t('cash.bills', 'Billetes'), (valor) => t('cash.billsOf', 'Billetes de {{valor}}', { valor })],
    ['coin', t('cash.coins', 'Monedas'), (valor) => t('cash.coinsOf', 'Monedas de {{valor}}', { valor })],
  ].filter(([tipo]) => denominaciones[tipo].length > 0);

  return (
    <div className="conteo" onKeyDown={onChange ? pasarAlSiguiente : undefined}>
      {grupos.map(([tipo, titulo, rotulo], g) => {
        const cuantos = (valor) => cantidades[claveDe(tipo, valor)] ?? '';
        return (
          <div key={tipo} className="conteo-grupo" role="group" aria-label={titulo}>
            <div className="conteo-titulo">
              <span>{titulo}</span>
              <span className="mono">{monto(denominaciones[tipo].reduce((s, valor) => s + valor * Number(cuantos(valor) || 0), 0))}</span>
            </div>
            {denominaciones[tipo].map((valor, i) => (
              <div key={valor} className="conteo-fila">
                <span>{nombre(valor)}</span>
                {onChange ? (
                  <input className="field-input mono" type="text" inputMode="numeric" autoComplete="off" placeholder="0"
                    aria-label={rotulo(nombre(valor))} autoFocus={g === 0 && i === 0}
                    value={cuantos(valor)} onFocus={(e) => e.target.select()}
                    onChange={(e) => onChange({ ...cantidades, [claveDe(tipo, valor)]: e.target.value.replace(/\D/g, '').slice(0, 5) })} />
                ) : <span className="mono">× {cuantos(valor)}</span>}
                <span className={`mono${Number(cuantos(valor)) ? '' : ' muted'}`}>{monto(valor * Number(cuantos(valor) || 0))}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
