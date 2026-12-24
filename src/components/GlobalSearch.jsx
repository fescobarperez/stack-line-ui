// Stackline — Búsqueda global ⌘K
//
// Vive en la barra superior. En reposo es solo la lupa; al pulsarla (o con ⌘K)
// se desenrolla hasta convertirse en el campo donde se escribe, y los
// resultados bajan de ahí. App decide si está abierta, por el atajo.
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { getSearch } from '../api/search.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function computeResults(query, navItems, t, remote) {
  const q = query.toLowerCase().trim();

  const QUICK_ACTIONS = [
    { key: 'qa-pos',       title: t('search.qa.newSale'),     subtitle: t('search.qa.newSaleDesc'),       icon: 'pos',     route: 'pos',       tag: t('search.tags.quickAction') },
    { key: 'qa-billing',   title: t('search.qa.newInvoice'),  subtitle: t('search.qa.newInvoiceDesc'),    icon: 'receipt', route: 'billing',   tag: t('search.tags.quickAction') },
    { key: 'qa-client',    title: t('search.qa.newClient'),   subtitle: t('search.qa.newClientDesc'),     icon: 'user',    route: 'clients',   tag: t('search.tags.quickAction') },
    { key: 'qa-purchase',  title: t('search.qa.newPurchase'), subtitle: t('search.qa.newPurchaseDesc'),   icon: 'truck',   route: 'purchases', tag: t('search.tags.quickAction') },
    { key: 'qa-inventory', title: t('search.qa.viewInventory'), subtitle: t('search.qa.viewInventoryDesc'), icon: 'box',  route: 'inventory', tag: t('search.tags.quickAction') },
    { key: 'qa-quotes',    title: t('search.qa.newQuote'),    subtitle: t('search.qa.newQuoteDesc'),      icon: 'receipt', route: 'quotes',    tag: t('search.tags.quickAction') },
  ];

  if (!q) {
    return [{ label: t('search.groups.quickActions'), items: QUICK_ACTIONS }];
  }

  const groups = [];

  const navMatches = navItems
    .filter(n => `${n.label} ${n.otroNombre || ''}`.toLowerCase().includes(q))
    .slice(0, 6)
    .map(n => ({
      key: 'nav-' + n.id,
      title: n.label,
      subtitle: n.section,
      icon: n.icon,
      route: n.id,
      tag: t('search.tags.module'),
    }));
  if (navMatches.length) groups.push({ label: t('search.groups.modules'), items: navMatches });

  const actionMatches = QUICK_ACTIONS.filter(
    a => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
  );
  if (actionMatches.length) groups.push({ label: t('search.groups.actions'), items: actionMatches });

  // Productos y clientes vienen del backend (búsqueda global), con fallback al mock.
  const productMatches = (remote?.products || []).slice(0, 5).map(p => ({
    key: 'prod-' + p.id,
    title: p.name,
    subtitle: 'SKU ' + p.sku + ' · ' + Q(p.price),
    icon: 'box',
    route: 'inventory',
    tag: t('search.tags.product'),
  }));
  if (productMatches.length) groups.push({ label: t('search.groups.products'), items: productMatches });

  const clientMatches = (remote?.clients || []).slice(0, 5).map(c => ({
    key: 'client-' + c.id,
    title: c.name,
    subtitle: 'NIT ' + c.nit,
    icon: 'user',
    route: 'clients',
    tag: t('search.tags.client'),
  }));
  if (clientMatches.length) groups.push({ label: t('search.groups.clients'), items: clientMatches });

  return groups;
}

const ATAJO = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '') ? '⌘K' : 'Ctrl+K';
const SIN_REMOTOS = { products: [], clients: [] };

export function GlobalSearch({ open, navItems, onOpen, onClose, onNavigate }) {
  const { t } = useTranslation();
  const [query, setQuery]       = useState('');
  const [remote, setRemote]     = useState(SIN_REMOTOS);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef   = useRef(null);
  const lupaRef   = useRef(null);
  const inputRef  = useRef(null);
  const activeRef = useRef(null);
  // Dónde estaba el foco antes de abrir: en el POS es el campo del lector de
  // códigos, y al cerrar con Escape tiene que volver ahí.
  const volverA   = useRef(null);

  useLayoutEffect(() => {
    if (!open) { setQuery(''); setActiveIdx(0); return; }
    const previo = document.activeElement;
    volverA.current = previo && previo !== document.body ? previo : lupaRef.current;
    // Sin preventScroll el navegador corre el campo para mostrar el cursor
    // mientras todavía se está desenrollando.
    inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Busca productos/clientes en el backend (debounced).
  useEffect(() => {
    const q = query.trim();
    if (!q) { setRemote(SIN_REMOTOS); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await getSearch(q);
        if (!cancelled) setRemote({ products: res.products || [], clients: res.clients || [] });
      } catch {
        if (!cancelled) setRemote(SIN_REMOTOS);
      }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);

  // Un toque fuera la cierra.
  useEffect(() => {
    if (!open) return undefined;
    const alPulsar = (e) => { if (!rootRef.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', alPulsar);
    return () => document.removeEventListener('pointerdown', alPulsar);
  }, [open, onClose]);

  const results   = useMemo(() => (open ? computeResults(query, navItems, t, remote) : []), [open, query, navItems, t, remote]);
  const flatItems = useMemo(() => results.flatMap(g => g.items), [results]);

  // Reset active cuando cambia el query
  useEffect(() => { setActiveIdx(0); }, [query]);

  // Scroll al ítem activo
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIdx]);

  const cerrar = () => {
    const destino = volverA.current?.isConnected ? volverA.current : lupaRef.current;
    onClose();
    destino?.focus({ preventScroll: true });
  };

  const handleSelect = (item) => {
    onNavigate(item.route);
    onClose();
  };

  // Teclado: ↑↓ Enter Escape (y ⌘K otra vez, que cierra como Escape)
  const alTeclear = (e) => {
    if (!open) return;
    if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, Math.max(flatItems.length - 1, 0)));
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, 0));
    }
    if (e.key === 'Enter' && e.target === inputRef.current) {
      e.preventDefault();
      const item = flatItems[activeIdx];
      if (item) handleSelect(item);
    }
  };

  // Salir con Tab también la cierra; cambiar de ventana no (relatedTarget nulo).
  const alSalir = (e) => {
    if (open && e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) onClose();
  };

  const etiqueta = t('search.placeholder', 'Buscar módulos, productos, clientes…');
  let globalIdx = -1;

  return (
    <div ref={rootRef} className={`topbar-search${open ? ' open' : ''}`} role="search"
      onKeyDown={alTeclear} onBlur={alSalir}>
      <div className="topbar-search-field">
        {/* El mousedown no toma el foco: así `volverA` recuerda el campo anterior y no la lupa. */}
        <button ref={lupaRef} type="button" className="topbar-search-btn"
          title={open ? undefined : `${t('common.search', 'Buscar')} (${ATAJO})`}
          aria-label={t('common.search', 'Buscar')} aria-expanded={open}
          onMouseDown={e => e.preventDefault()}
          onClick={() => (open ? inputRef.current?.focus() : onOpen())}>
          <Icon name="search" size={24} />
        </button>
        {open && (
          <>
            <input
              ref={inputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={etiqueta}
              className="topbar-search-input"
              role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="gsearch-lista"
              aria-activedescendant={flatItems[activeIdx] ? `gsearch-op-${activeIdx}` : undefined}
              aria-label={etiqueta}
              autoComplete="off" spellCheck="false"
            />
            <button type="button" className="topbar-search-btn" title={`${t('common.close', 'Cerrar')} (Esc)`}
              aria-label={t('common.close', 'Cerrar')} onClick={cerrar}>
              <Icon name="x" size={20} />
            </button>
          </>
        )}
      </div>

      {open && (
        // Pulsar dentro del panel no le quita el foco al campo.
        <div className="gsearch-panel" onMouseDown={e => e.preventDefault()}>
          <div className="gsearch-results" id="gsearch-lista" role="listbox" aria-label={t('common.search', 'Buscar')}>
            {results.length === 0 && (
              <div className="gsearch-empty">
                <Icon name="search" size={24} />
                <div>{t('search.noResults')} <strong>"{query}"</strong></div>
                <div className="gsearch-empty-hint">{t('search.noResultsHint')}</div>
              </div>
            )}
            {results.map(group => (
              <div key={group.label} role="group" aria-label={group.label}>
                <div className="gsearch-group">{group.label}</div>
                {group.items.map(item => {
                  globalIdx++;
                  const idx = globalIdx;
                  const isActive = idx === activeIdx;
                  return (
                    <div
                      key={item.key}
                      id={`gsearch-op-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      ref={isActive ? activeRef : null}
                      className={`gsearch-item${isActive ? ' active' : ''}`}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setActiveIdx(idx)}
                    >
                      <span className="gsearch-item-icon">
                        <Icon name={item.icon} size={14} />
                      </span>
                      <div className="gsearch-item-text">
                        <span className="gsearch-item-title">{item.title}</span>
                        {item.subtitle && (
                          <span className="gsearch-item-sub">{item.subtitle}</span>
                        )}
                      </div>
                      {item.alert && (
                        <span className="gsearch-item-alert">{item.alert}</span>
                      )}
                      <span className="gsearch-item-tag">{item.tag}</span>
                      {isActive && (
                        <span className="gsearch-item-enter">
                          <Icon name="return" size={11} />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Footer de atajos */}
          <div className="gsearch-footer">
            <span className="gsearch-hint"><kbd>↑↓</kbd> {t('search.hints.navigate')}</span>
            <span className="gsearch-hint"><kbd>Enter</kbd> {t('search.hints.open')}</span>
            <span className="gsearch-hint"><kbd>Esc</kbd> {t('search.hints.close')}</span>
            <span className="gsearch-count">{t('common.results', { count: flatItems.length })}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default GlobalSearch;
