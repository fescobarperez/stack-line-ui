import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CategoryIcon, { IconoSvg } from './CategoryIcon.jsx';
import { claveEmoji, useIconosCategoria } from '../lib/categoryIconSet.js';

// Paleta del fondo del ícono. Tonos medios: sirven de color para un ícono de
// línea y, mezclados al 18% (ver .cat-icon.con-color), de fondo suave.
export const COLORES_CATEGORIA = [
  ['#E53935', 'red', 'Rojo'],
  ['#F4511E', 'deepOrange', 'Naranja oscuro'],
  ['#FB8C00', 'orange', 'Naranja'],
  ['#F9A825', 'yellow', 'Amarillo'],
  ['#7CB342', 'lime', 'Verde lima'],
  ['#43A047', 'green', 'Verde'],
  ['#00897B', 'teal', 'Turquesa'],
  ['#039BE5', 'lightBlue', 'Celeste'],
  ['#1E88E5', 'blue', 'Azul'],
  ['#3949AB', 'indigo', 'Índigo'],
  ['#8E24AA', 'purple', 'Morado'],
  ['#D81B60', 'pink', 'Rosa'],
  ['#6D4C41', 'brown', 'Café'],
  ['#546E7A', 'gray', 'Gris'],
];

const sinAcentos = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Clave de traducción de un ícono: su nombre sin tildes ni espacios. */
const claveIcono = (nombre) => sinAcentos(nombre).replace(/[^a-z0-9]+/g, '_');

/**
 * Elige el ícono (del set a color, o un emoji / nombre de Material Symbols
 * escrito a mano) y el color de fondo de una categoría.
 * onChange recibe solo lo que cambió: { icon } o { color }.
 */
export default function CategoryIconPicker({ icon, color, onChange }) {
  const { t } = useTranslation();
  const iconos = useIconosCategoria();
  const [buscar, setBuscar] = useState('');
  const elegido = claveEmoji(icon);
  const delSet = iconos?.porEmoji.get(elegido);

  const nombreIcono = (i) => t(`maintenance.icons.${claveIcono(i.nombre)}`, i.nombre);

  const grupos = useMemo(() => {
    if (!iconos) return [];
    const q = sinAcentos(buscar.trim());
    if (!q) return iconos.grupos;
    const hallados = iconos.grupos.flatMap((g) => g.iconos.filter((i) =>
      sinAcentos(`${i.nombre} ${i.palabras} ${g.nombre} ${t(`maintenance.icons.${claveIcono(i.nombre)}`, i.nombre)}`).includes(q)));
    return [{ id: 'resultados', nombre: t('maintenance.iconPicker.results', 'Resultados'), iconos: hallados }];
  }, [iconos, buscar, t]);

  const nombreGrupo = (g) => (g.id === 'resultados' ? g.nombre : t(`maintenance.iconGroups.${g.id}`, g.nombre));
  const otro = icon && !delSet ? icon : '';

  return (
    <div className="cat-picker">
      <div className="cat-picker-head">
        <CategoryIcon value={icon} color={color} fallback="📦" size={48} />
        <div className="cat-picker-sel">
          <div className="nm">{(delSet && nombreIcono(delSet)) || otro || t('maintenance.iconPicker.none', 'Sin ícono')}</div>
          <div className="body-small muted">{t('maintenance.iconPicker.hint', 'Así se verá en el punto de venta.')}</div>
        </div>
        {icon && (
          <button type="button" className="cat-picker-clear" onClick={() => onChange({ icon: '' })}>
            {t('maintenance.iconPicker.clear', 'Quitar ícono')}
          </button>
        )}
      </div>

      <div className="cat-picker-colors" role="radiogroup" aria-label={t('maintenance.iconPicker.color', 'Color de fondo')}>
        <button type="button" role="radio" aria-checked={!color} className={`cat-swatch none ${!color ? 'on' : ''}`}
          onClick={() => onChange({ color: '' })} title={t('maintenance.iconPicker.noColor', 'Sin color')}
          aria-label={t('maintenance.iconPicker.noColor', 'Sin color')} />
        {COLORES_CATEGORIA.map(([hex, clave, nombre]) => (
          <button key={hex} type="button" role="radio" aria-checked={color === hex}
            className={`cat-swatch ${color === hex ? 'on' : ''}`} style={{ '--cat-color': hex }}
            onClick={() => onChange({ color: hex })} title={t(`maintenance.colors.${clave}`, nombre)}
            aria-label={t(`maintenance.colors.${clave}`, nombre)} />
        ))}
      </div>

      <input className="field-input" type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)}
        placeholder={t('maintenance.iconPicker.search', 'Buscar ícono: sofá, puerta, madera…')}
        aria-label={t('maintenance.iconPicker.searchLabel', 'Buscar ícono')} />

      <div className="cat-picker-grid-wrap">
        {!iconos && <div className="body-small muted">{t('maintenance.iconPicker.loading', 'Cargando íconos…')}</div>}
        {grupos.map((g) => (
          <section key={g.id}>
            <div className="cat-picker-group">{nombreGrupo(g)}</div>
            {g.iconos.length === 0
              ? <div className="body-small muted">{t('maintenance.iconPicker.noResults', 'Ningún ícono coincide. Prueba otra palabra.')}</div>
              : (
                <div className="cat-picker-grid">
                  {g.iconos.map((i) => (
                    <button key={i.emoji} type="button" title={nombreIcono(i)} aria-label={nombreIcono(i)}
                      aria-pressed={claveEmoji(i.emoji) === elegido}
                      className={`cat-picker-opt ${claveEmoji(i.emoji) === elegido ? 'on' : ''}`}
                      onClick={() => onChange({ icon: i.emoji })}>
                      <IconoSvg svg={i.svg} size={26} />
                    </button>
                  ))}
                </div>
              )}
          </section>
        ))}
      </div>

      <label className="cat-picker-other">
        <span className="body-small muted">{t('maintenance.iconPicker.other', 'Otro: un emoji o el nombre de un ícono de Material Symbols')}</span>
        <input className="field-input" value={otro} placeholder="home, door_front, 🪵"
          onChange={(e) => onChange({ icon: e.target.value })}
          aria-label={t('maintenance.iconPicker.otherLabel', 'Otro ícono')} />
      </label>
    </div>
  );
}
