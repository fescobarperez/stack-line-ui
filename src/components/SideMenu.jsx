// Stackline — Menú lateral de una pantalla (submenú de un módulo)
//
// Mismo lenguaje que el menú principal (App.jsx): contenedor redondeado con
// borde, opciones en pastilla M3 de 56 px con icono de 24 px —relleno en la
// activa— y un botón que lo contrae a un riel de iconos con tooltip. Antes cada
// módulo pintaba sus `.nav-item` sueltos con iconos de 13 px.
//
//   <SideMenu title={t('config.menuTitle', 'Secciones')} storageKey="config"
//             items={[{ id: 'empresa', label: 'Empresa', icon: 'settings' }]}
//             active={tab} onSelect={setTab} />
//
// Contraído o expandido se recuerda por navegador (localStorage, si existe);
// sin preferencia guardada arranca contraído solo en el teléfono.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { useLayout, useMediaQuery } from '../hooks/useLayout.js';

const clave = (storageKey) => `stackline.sideMenu.${storageKey}`;

function leerContraido(storageKey) {
  if (!storageKey) return null;
  try {
    const v = window.localStorage.getItem(clave(storageKey));
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

function guardarContraido(storageKey, contraido) {
  if (!storageKey) return;
  try { window.localStorage.setItem(clave(storageKey), contraido ? '1' : '0'); } catch { /* sin almacenamiento */ }
}

export default function SideMenu({
  items,                // [{ id, label, icon, badge? }]
  active,               // id de la opción activa
  onSelect,             // (id) => void
  title = null,         // encabezado de sección (se oculta en el riel)
  storageKey = null,    // recuerda contraído/expandido por pantalla
  className = '',
  ...resto              // p. ej. data-tour
}) {
  const { t } = useTranslation();
  const layout = useLayout();
  const [contraido, setContraido] = useState(() => leerContraido(storageKey) ?? layout === 'phone');
  // El tooltip del riel solo con mouse: en pantalla táctil quedaría pegado.
  const conHover = useMediaQuery('(hover: hover)', true);
  const [tooltip, setTooltip] = useState(null);

  const alternar = () => {
    setContraido((v) => { guardarContraido(storageKey, !v); return !v; });
    setTooltip(null);
  };
  const accion = contraido ? t('sideMenu.expand', 'Expandir menú') : t('sideMenu.collapse', 'Contraer menú');

  return (
    <nav
      className={['side-menu', className].filter(Boolean).join(' ')}
      data-collapsed={contraido ? 'true' : 'false'}
      aria-label={title || undefined}
      {...resto}
    >
      <div className="side-menu-head">
        {title && <span className="side-menu-title">{title}</span>}
        <button type="button" className="icon-btn side-menu-toggle" title={accion} aria-label={accion}
          aria-expanded={!contraido} onClick={alternar}>
          <Icon name="chevronDown" size={20} className={contraido ? 'is-collapsed' : undefined} />
        </button>
      </div>
      <div className="side-menu-items">
        {items.map((it) => {
          const activo = it.id === active;
          return (
            <button
              key={it.id}
              type="button"
              className={`nav-item${activo ? ' active' : ''}`}
              aria-current={activo ? 'page' : undefined}
              aria-label={contraido ? it.label : undefined}
              onClick={() => { setTooltip(null); onSelect?.(it.id); }}
              onMouseEnter={contraido && conHover ? (e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setTooltip({ label: it.label, x: r.right + 8, y: r.top + r.height / 2 });
              } : undefined}
              onMouseLeave={contraido && conHover ? () => setTooltip(null) : undefined}
            >
              {it.icon && <Icon name={it.icon} size={24} fill={activo} className="icon" />}
              <span className="nav-item-label">{it.label}</span>
              {it.badge != null && <span className="badge">{it.badge}</span>}
            </button>
          );
        })}
      </div>
      {contraido && tooltip && (
        <div className="side-menu-tooltip" role="presentation" style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.label}
        </div>
      )}
    </nav>
  );
}

export { SideMenu };
