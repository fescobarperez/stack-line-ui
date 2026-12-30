// Elegir un producto del catálogo sin tenerlo cargado: se busca en el ERP por
// nombre, SKU, código de barras, marca o categoría.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Icon from './Icon.jsx';
import { productoDe, useProductSearch } from '../hooks/useProductSearch.js';

/**
 * Un campo que se queda con el elegido.
 *
 * @param {object}   selected  el que ya estaba guardado ({ id, name, sku? }): se ve aunque no salga en la búsqueda
 * @param {string}   itemType  busca solo los de ese tipo
 * @param {Function} onPick    (producto|null)
 */
export default function ProductPicker({ value = '', selected, loaded, onPick, filter = () => true, itemType, placeholder, allowClear = true, label }) {
  const { t } = useTranslation();
  const busqueda = useProductSearch(loaded, { sugerir: !loaded, itemType });
  const lista = busqueda.candidates.filter(filter);
  const opciones = selected && !lista.some((p) => String(p.id) === String(selected.id)) ? [selected, ...lista] : lista;
  return (
    <Autocomplete value={value}
      options={opciones.map((p) => ({ id: p.id, name: [p.name, p.sku].filter(Boolean).join(' · ') }))}
      onQueryChange={busqueda.setQuery}
      onChange={(id) => onPick(busqueda.remember(id))}
      allowClear={allowClear}
      placeholder={placeholder ?? t('purchases.pickProduct', 'Elegir producto…')}
      emptyText={t('common.noMatches', 'Sin coincidencias')}
      aria-label={label ?? t('common.product', 'Producto')} />
  );
}

/**
 * Buscador que agrega: cada elegido va a la lista de abajo y el campo queda listo
 * para el siguiente. Con Enter —el que manda un lector— entra el del código, o el
 * único que coincide; si hay varios, se elige en la lista.
 *
 * @param {Function} detalle  (producto) => lo que se ve a la derecha de cada opción
 */
export function ProductAdder({ onPick, placeholder, detalle }) {
  const { t } = useTranslation();
  const [texto, setTexto] = useState('');
  const { found, setQuery } = useProductSearch();
  const escribir = (v) => { setTexto(v); setQuery(v); };
  const elegir = (p) => { onPick(p); escribir(''); };
  const opciones = texto.trim().length > 1 ? found : null;

  const alTeclear = (e) => {
    if (e.key !== 'Enter') return;
    // Está dentro de un formulario: sin esto, el Enter del lector lo guardaría.
    e.preventDefault();
    const pedido = texto;
    if (!pedido.trim()) return;
    // Se vacía ya: el siguiente código puede llegar antes que la respuesta.
    escribir('');
    const devolver = () => setTexto((v) => { if (v) return v; setQuery(pedido); return pedido; });
    productoDe(pedido).then((p) => (p ? onPick(p) : devolver())).catch(devolver);
  };

  return (
    <div className="product-adder">
      <div className="search-wrap">
        <Icon name="search" className="icon" size={13} />
        <input className="search-input" placeholder={placeholder} aria-label={placeholder} value={texto}
          onChange={(e) => escribir(e.target.value)} onKeyDown={alTeclear} />
      </div>
      {opciones && (
        <div className="product-adder-list" role="listbox">
          {opciones.length === 0 && <div className="product-adder-empty muted">{t('common.noMatches', 'Sin coincidencias')}</div>}
          {opciones.slice(0, 8).map((p) => (
            <button type="button" key={p.id} role="option" aria-selected="false" onClick={() => elegir(p)}>
              <span className="nm">{p.name}</span>
              <span className="mono muted">{p.sku}</span>
              <span className="mono muted end">{detalle(p)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
