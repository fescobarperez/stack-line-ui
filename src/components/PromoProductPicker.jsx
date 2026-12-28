// Los productos de una promoción. Se buscan en el catálogo en vez de escribirse:
// el motor compara el nombre exacto, y uno mal escrito nunca se aplicaría.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Autocomplete from './Autocomplete.jsx';
import { useProductSearch } from '../hooks/useProductSearch.js';

/**
 * @param {string[]} value     nombres elegidos
 * @param {boolean}  multiple  varios (un combo) o solo uno
 */
export default function PromoProductPicker({ value, onChange, multiple = false, label }) {
  const { t } = useTranslation();
  const busqueda = useProductSearch([]);
  const [texto, setTexto] = useState('');
  const encontrados = busqueda.candidates.filter((p) => p.itemType !== 'raw_material').map((p) => p.name);
  const opciones = [...new Set(multiple ? encontrados.filter((n) => !value.includes(n)) : [...value, ...encontrados])];

  return (
    <>
      <Autocomplete value={multiple ? '' : value[0] ?? ''}
        onChange={(nombre) => onChange(!nombre ? [] : multiple ? [...value, nombre] : [nombre])}
        onQueryChange={(q) => { setTexto(q); busqueda.setQuery(q); }} options={opciones.map((n) => ({ id: n, name: n }))}
        placeholder={t('promotions.searchProduct', 'Buscar producto…')} aria-label={label}
        emptyText={texto.trim().length < 2 ? t('promotions.typeToSearch', 'Escribe el nombre para buscarlo') : t('common.noResults', 'Sin coincidencias')} />
      {multiple && value.length > 0 && (
        <ul className="promo-products">
          {value.map((n) => (
            <li key={n} className="badge-m3">
              <span>{n}</span>
              <button type="button" className="promo-product-remove" aria-label={t('promotions.removeProduct', 'Quitar {{name}}', { name: n })}
                onClick={() => onChange(value.filter((x) => x !== n))}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
