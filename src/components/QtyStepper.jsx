// La cantidad de un renglón de venta: «−», el número (que se puede escribir) y «+».
// Los botones avanzan de a lo que se vende el producto.
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { useLector } from '../hooks/useLector.js';
import { leerCantidad, redondear } from '../lib/cantidades.js';

/**
 * @param {number}   p.step      «se vende de a»
 * @param {Function} p.onChange  la cantidad nueva (0 = quitar), o null si lo escrito no es un número
 * @param {Function} p.onDone    al dar Enter
 * @param {Function} p.onCodigo  se escaneó un producto con el cursor aquí: la cantidad queda como estaba
 */
export default function QtyStepper({ name, qty, step = 1, onChange, onDone, onCodigo }) {
  const { t } = useTranslation();
  const [escrito, setEscrito] = useState(null);
  // Al dar Enter el cursor se va, y eso también guarda: con la referencia no se guarda dos veces.
  const borrador = useRef(null);
  const poner = (v) => { borrador.current = v; setEscrito(v); };
  const guardar = () => {
    const v = borrador.current;
    poner(null);
    if (v == null || v.trim() === '' || v === String(qty)) return;
    onChange(leerCantidad(v));
  };
  const lector = useLector((codigo) => { poner(null); onCodigo?.(codigo); });
  const ultimo = qty <= step;

  return (
    <div className="pos-stepper" role="group" aria-label={t('pos.qtyOf', 'Cantidad de {{name}}', { name })}>
      <button type="button" onClick={() => onChange(ultimo ? 0 : redondear(qty - step))} aria-label={ultimo ? t('pos.remove', 'Quitar') : t('pos.less', 'Menos')}>
        {ultimo ? <Icon name="trash" size={16} /> : '−'}
      </button>
      <input
        className="n" type="text" inputMode="decimal" autoComplete="off"
        value={escrito ?? String(qty)} size={Math.max(2, (escrito ?? String(qty)).length)}
        aria-label={t('common.quantity', 'Cantidad')}
        onFocus={(e) => { poner(String(qty)); e.target.select(); }}
        onChange={(e) => poner(e.target.value)}
        onBlur={guardar}
        onKeyDown={(e) => {
          if (lector(e)) { e.preventDefault(); return; }
          if (e.key === 'Enter') { e.preventDefault(); guardar(); e.target.blur(); onDone?.(); }
          if (e.key === 'Escape') { e.stopPropagation(); poner(null); e.target.blur(); }
        }}
      />
      <button type="button" onClick={() => onChange(redondear(qty + step))} aria-label={t('pos.more', 'Más')}>+</button>
    </div>
  );
}
