// Stackline — App shell (ES module)
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { usePendingAuthorizations } from './hooks/useOperations.js';
import { useTranslation } from 'react-i18next';
import { canView } from './lib/permissions.js';
import Icon from './components/Icon.jsx';
import Button from './components/Button.jsx';
import {
  useTweaks,
  TweaksPanel,
  TweakSection,
  TweakRadio,
  TweakButton,
} from './components/TweaksPanel.jsx';
import Logo from './components/Logo.jsx';

import { useNotifications, NotificationsPanel } from './components/NotificationsPanel.jsx';
import GlobalSearch from './components/GlobalSearch.jsx';
import TopbarMoreMenu from './components/TopbarMoreMenu.jsx';
import FelModeBadge from './components/FelModeBadge.jsx';
import { useLayout, useMediaQuery } from './hooks/useLayout.js';
import { sidebarMode } from './lib/breakpoints.js';
import { vigilarTablasApiladas } from './lib/stackLabels.js';
import Dashboard from './modules/Dashboard.jsx';
import POS from './modules/POS.jsx';
import Billing from './modules/Billing.jsx';
import Inventory from './modules/Inventory.jsx';
import Catalog from './modules/Catalog.jsx';
import AssistantWidget from './assistant/AssistantWidget.jsx';
import { useTour } from './tours/useTour.jsx';
import { screenEnabled, moduleEnabled } from './lib/modules.js';
import { navCounter, sectionCounter } from './lib/navCounters.js';
import { useNavCounters } from './hooks/useNavCounters.js';
import Reports from './modules/Reports.jsx';
import Maintenance from './modules/Maintenance.jsx';
import Clients from './modules/Clients.jsx';
import Purchases from './modules/Purchases.jsx';
import CashRegister from './modules/CashRegister.jsx';
import Config from './modules/Config.jsx';
import Accounting from './modules/Accounting.jsx';
import PostingTemplates from './modules/PostingTemplates.jsx';
import Transfers from './modules/Transfers.jsx';
import CxC from './modules/CxC.jsx';
import CxP from './modules/CxP.jsx';
import Audit from './modules/Audit.jsx';
import Projects from './modules/Projects.jsx';
import Authorizations from './modules/Authorizations.jsx';
import Returns from './modules/Returns.jsx';
import Variants from './modules/Variants.jsx';
import StockCount from './modules/StockCount.jsx';
import Ledger from './modules/Ledger.jsx';
import FinancialStatements from './modules/FinancialStatements.jsx';
import BankReconciliation from './modules/BankReconciliation.jsx';
import Banks from './modules/Banks.jsx';
import UOM from './modules/UOM.jsx';
import CostCenters from './modules/CostCenters.jsx';
import Quotes from './modules/Quotes.jsx';
import Payroll from './modules/Payroll.jsx';
import FixedAssets from './modules/FixedAssets.jsx';
import PriceLists from './modules/PriceLists.jsx';
import Promotions from './modules/Promotions.jsx';
import Presupuestos from './modules/Presupuestos.jsx';
import Loyalty from './modules/Loyalty.jsx';
import Users from './modules/Users.jsx';
import Patients from './modules/Patients.jsx';
import Agenda from './modules/Agenda.jsx';
import SaludFollowUps from './modules/SaludFollowUps.jsx';
import SaludCaja from './modules/SaludCaja.jsx';
import SaludReports from './modules/SaludReports.jsx';

const NAV = [
  {
    section: 'OPERACIÓN',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'pos', label: 'Punto de venta', icon: 'pos', kbd: '⌘P' },
      { id: 'billing',  label: 'Facturación',          icon: 'receipt' },
      { id: 'returns',  label: 'Devoluciones',          icon: 'return'  },
      { id: 'cash', label: 'Caja y Cortes', icon: 'cash' },
    ],
  },
  {
    section: 'INVENTARIO',
    items: [
      { id: 'inventory',  label: 'Productos y stock', icon: 'box'      },
      { id: 'rawmaterials', label: 'Materia prima', icon: 'folder' },
      { id: 'variants',    label: 'Variantes',              icon: 'settings'          },
      { id: 'stockcount', label: 'Conteo físico',          icon: 'check'             },
      { id: 'uom',        label: 'Unidades de Medida',     icon: 'settings'          },
      { id: 'purchases',  label: 'Compras y OCs',          icon: 'truck'    },
      { id: 'transfers',  label: 'Transferencias',        icon: 'transfer' },
    ],
  },
  {
    section: 'ANÁLISIS',
    items: [
      { id: 'reports', label: 'Reportería',  icon: 'chart'    },
      { id: 'quotes',      label: 'Cotizaciones', icon: 'receipt' },
      { id: 'projects',    label: 'Proyectos',    icon: 'box'              },
      { id: 'promotions',  label: 'Promociones',  icon: 'tag'              },
      { id: 'pricelists',  label: 'Listas de precios', icon: 'price_change' },
    ],
  },
  {
    section: 'CRM',
    items: [
      { id: 'clients', label: 'Clientes',     icon: 'user' },
      { id: 'loyalty', label: 'Fidelización', icon: 'tag'  },
      { id: 'cxc',     label: 'Cuentas por Cobrar', icon: 'card' },
      { id: 'cxp',     label: 'Cuentas por Pagar',  icon: 'receipt' },
    ],
  },
  {
    // Stackline Salud: solo aparece si la empresa tiene el módulo `salud`.
    section: 'SALUD',
    items: [
      { id: 'patients', label: 'Pacientes', icon: 'health' },
      { id: 'agenda',   label: 'Agenda',    icon: 'calendar' },
      { id: 'salud_billing', label: 'Caja de la clínica', icon: 'cash' },
      { id: 'salud_followup', label: 'Seguimiento', icon: 'bell' },
      { id: 'salud_reports',  label: 'Reportes de salud', icon: 'chart' },
    ],
  },
  {
    section: 'CONTABILIDAD',
    items: [
      { id: 'accounting',    label: 'Contabilidad',          icon: 'receipt' },
      { id: 'postingtemplates', label: 'Partidas automáticas', icon: 'automation' },
      { id: 'costcenters',  label: 'Centros de Costo',      icon: 'chart'   },
      { id: 'presupuestos', label: 'Presupuestos',          icon: 'chart'   },
      { id: 'ledger',       label: 'Mayor General',         icon: 'chart'   },
      { id: 'financials',   label: 'Estados Financieros',   icon: 'receipt' },
      { id: 'banks',        label: 'Bancos y Cuentas',  icon: 'card'    },
      { id: 'bankrec',      label: 'Conciliación Bancaria', icon: 'card'    },
    ],
  },
  {
    section: 'ADMINISTRACIÓN',
    items: [
      { id: 'maintenance', label: 'Mantenimientos', icon: 'settings' },
      { id: 'users',       label: 'Usuarios y roles', icon: 'users' },
      { id: 'payroll',      label: 'Planilla',        icon: 'users'    },
      { id: 'fixedassets',  label: 'Activos Fijos',  icon: 'box'      },
      { id: 'audit',       label: 'Auditoría',      icon: 'clock' },
      { id: 'config',      label: 'Configuración',  icon: 'bolt' },
    ],
  },
];

const MODULE_MAP = {
  dashboard:    Dashboard,
  pos:          POS,
  billing:      Billing,
  inventory:    Inventory,
  rawmaterials: Catalog,
  purchases:    Purchases,
  reports:      Reports,
  maintenance:  Maintenance,
  users:        Users,
  cash:         CashRegister,
  config:       Config,
  accounting:   Accounting,
  postingtemplates: PostingTemplates,
  transfers:    Transfers,
  clients:      Clients,
  cxc:          CxC,
  cxp:          CxP,
  authorizations: Authorizations,
  projects:     Projects,
  audit:        Audit,
  returns:      Returns,
  variants:     Variants,
  stockcount:   StockCount,
  ledger:       Ledger,
  financials:   FinancialStatements,
  banks:        Banks,
  bankrec:      BankReconciliation,
  uom:          UOM,
  costcenters:  CostCenters,
  quotes:       Quotes,
  payroll:      Payroll,
  fixedassets:  FixedAssets,
  promotions:   Promotions,
  pricelists:   PriceLists,
  presupuestos: Presupuestos,
  loyalty:      Loyalty,
  // FEL · SAT quedó dentro de Facturación: la dirección vieja abre la vista unificada.
  fel:          Billing,
  patients:     Patients,
  agenda:       Agenda,
  salud_followup: SaludFollowUps,
  salud_billing:  SaludCaja,
  salud_reports:  SaludReports,
};

const TWEAK_DEFAULTS = {
  theme: 'light',
  style: 'editorial',
  density: 'high',
  showSparklines: true,
};

export default function App({ session, onLogout }) {
  const navigate = useNavigate();
  // El escudo solo existe para quien puede aprobar algo. Un cajero sin nivel
  // de autoridad no debería ver una bandeja donde no puede decidir nada.
  const canApprove = session?.user?.authLevelId != null;
  // Pendientes de autorización: el contador del escudo en la barra superior.
  const { items: pendingAuths } = usePendingAuthorizations();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const route = location.pathname.slice(1) || 'dashboard';
  // Pendientes reales por opción del menú (GET /api/nav/counters).
  const { counters: navCounters } = useNavCounters(route);
  // Cómo se certifica, según el ERP; sin FEL en el plan no se avisa nada.
  const felMode = screenEnabled('fel', session.enabledModules) ? navCounters?.felMode ?? null : null;

  const [toasts, setToasts] = useState([]);
  const [tweaks, setTweak] = useTweaks(TWEAK_DEFAULTS);
  // Acordeón: una sola sección abierta a la vez (null = todas plegadas).
  const [openSection, setOpenSection] = useState(() => NAV.find(s => s.items.some(i => i.id === route))?.section ?? null);
  // Laptops de menos de 1440 px arrancan con el menú en riel: con el menú
  // expandido (320 px) las tablas anchas no caben. El usuario lo puede abrir.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1440);
  // Tablet y teléfono: el menú se abre encima del contenido, como cajón.
  const layout = useLayout();
  const compacto = layout !== 'desktop';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menu = sidebarMode(layout, { collapsed: sidebarCollapsed, drawerOpen });
  const enRiel = menu === 'collapsed';
  // El tooltip del riel solo con mouse: en pantalla táctil quedaría pegado.
  const conHover = useMediaQuery('(hover: hover)', true);
  const alternarMenu = () => (compacto ? setDrawerOpen((v) => !v) : setSidebarCollapsed((v) => !v));
  const [navTooltip, setNavTooltip] = useState(null);
  const [showSearch, setShowSearch] = useState(false);

  const branch = session.user.branch;
  const perms = session.user.perms || ['*'];

  // Facturación reúne lo que eran Facturación y FEL · SAT: quien tenía
  // cualquiera de los dos permisos la sigue viendo.
  const puedeVer = (id) => canView(id, perms) || (id === 'billing' && canView('fel', perms));
  // Lo que el usuario puede abrir: arma el menú y filtra la campana.
  const puedeAbrir = (id) => puedeVer(id) && screenEnabled(id, session.enabledModules);
  const { notifications, unreadCount, markRead, markAllRead, arrived, clearArrived } = useNotifications(puedeAbrir, route);

  const toggleLang = () => i18n.changeLanguage(i18n.language === 'es' ? 'en' : 'es');

  const enRecorrido = useRef(false);
  const abrirBusqueda = useCallback(() => setShowSearch(true), []);
  const cerrarBusqueda = useCallback(() => setShowSearch(false), []);

  // Atajo ⌘K / Ctrl+K para abrir búsqueda global
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        // Durante un recorrido guiado quedaría detrás de lo oscuro.
        if (!enRecorrido.current) setShowSearch(s => !s);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // El cajón se cierra al navegar, con Escape y al volver a escritorio.
  useEffect(() => { setDrawerOpen(false); }, [route, layout]);
  useEffect(() => {
    if (menu !== 'drawer') return undefined;
    const alTeclear = (e) => { if (e.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [menu]);

  // Tablas hechas a mano con .tbl-stack: etiquetas para apilarlas en el teléfono.
  useEffect(() => vigilarTablasApiladas(document.body), []);

  // Aplicar tema/estilo al <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', tweaks.theme);
    document.documentElement.setAttribute('data-style', tweaks.style);
  }, [tweaks.theme, tweaks.style]);

  // Auto-expandir la sección que contiene la ruta activa
  useEffect(() => {
    const sec = NAV.find(s => s.items.some(i => i.id === route));
    if (sec) setOpenSection(sec.section);
  }, [route]);

  const visibleNav = NAV.map(sec => ({
    ...sec,
    items: sec.items.filter(it => puedeAbrir(it.id)),
  })).filter(sec => sec.items.length > 0);

  const pushToast = useCallback((msg, kind = '') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  // Practicando no se avisa «venta registrada»: no hubo tal. Los errores sí.
  const avisoDePractica = useCallback((msg, kind = '') => { if (kind === 'danger') pushToast(msg, kind); }, [pushToast]);

  const ModuleComponent = MODULE_MAP[route];
  const permitida = Boolean(ModuleComponent) && puedeAbrir(route);
  // Recorrido guiado: sale solo la primera vez que se abre una pantalla que lo tenga.
  const tour = useTour({ session, route, permitida, pushToast });
  enRecorrido.current = Boolean(tour.recorrido);
  const module = !ModuleComponent
    ? <div className="page">{t('shell.underConstruction')}</div>
    : !screenEnabled(route, session.enabledModules)
    ? <NotInPlan />
    : !puedeVer(route)
    ? <AccessDenied />
    : tour.envolver(<ModuleComponent pushToast={tour.practicando ? avisoDePractica : pushToast} />);

  const currentNav = NAV.flatMap((s) => s.items).find((i) => i.id === route);

  return (
    <div className="app" data-screen-label={`Module · ${currentNav?.label}`} data-layout={layout} data-sidebar={menu}>
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          {/* En riel el logo es el botón para expandir: la flecha se oculta ahí. */}
          {enRiel ? (
            <button
              type="button"
              className="drawer-mark-btn"
              title={t('shell.expandMenu', 'Expandir menú')}
              aria-label={t('shell.expandMenu', 'Expandir menú')}
              onClick={alternarMenu}
            >
              <Logo size={40} className="drawer-mark" />
            </button>
          ) : (
            <Logo size={40} className="drawer-mark" />
          )}
          <div className="sidebar-brand-text">
            <div className="drawer-wordmark">Stack<span className="wm-l">line</span></div>
            <div className="tier">STACKLINE · RETAIL v4.0</div>
          </div>
          <button
            className="icon-btn sidebar-toggle"
            style={{ marginLeft: 'auto' }}
            title={menu === 'drawer' ? t('shell.closeMenu', 'Cerrar menú') : sidebarCollapsed ? t('app.expandirSidebar', 'Expandir sidebar') : t('app.colapsarSidebar', 'Colapsar sidebar')}
            aria-label={menu === 'drawer' ? t('shell.closeMenu', 'Cerrar menú') : undefined}
            onClick={alternarMenu}
          >
            <Icon name="chevronDown" size={13} style={{ transform: enRiel ? 'rotate(-90deg)' : 'rotate(90deg)', transition: 'transform 0.2s' }} />
          </button>
        </div>

        <div className="sidebar-nav">
          {visibleNav.map((sec) => {
            const isCollapsed = openSection !== sec.section;
            const ids = sec.items.map((it) => it.id);
            // Plegada: la suma de sus pendientes, para que no se escapen.
            const resumen = isCollapsed ? sectionCounter(ids, navCounters) : null;
            const actual = ids.includes(route);
            return (
              <div key={sec.section} className="nav-group">
                <button
                  type="button"
                  className={`nav-section${actual ? ' current' : ''}`}
                  aria-expanded={!isCollapsed}
                  onClick={() => setOpenSection(prev => (prev === sec.section ? null : sec.section))}
                >
                  <span className="nav-section-label">{t(`nav.sections.${sec.section}`, sec.section)}</span>
                  {resumen && (
                    <span className={`nav-section-count${resumen.alert ? ' alert' : ''}`}>{resumen.text}</span>
                  )}
                  <span className={`nav-section-chevron${isCollapsed ? ' closed' : ''}`} aria-hidden="true">
                    <Icon name="chevronDown" size={20} />
                  </span>
                </button>
                {/* En el riel no hay títulos para desplegar: se muestran todas las
                    opciones aunque la sección esté plegada en el menú abierto. */}
                {(!isCollapsed || enRiel) && (
                <div className="nav-group-items">
                {sec.items.map((it) => (
                  <div
                    key={it.id}
                    className={`nav-item ${route === it.id ? 'active' : ''}`}
                    onClick={() => navigate('/' + it.id)}
                    onMouseEnter={enRiel && conHover ? (e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setNavTooltip({ label: t(`nav.${it.id}`, it.label), y: r.top + r.height / 2 });
                    } : undefined}
                    onMouseLeave={enRiel && conHover ? () => setNavTooltip(null) : undefined}
                  >
                    <Icon name={it.icon} size={24} fill={route === it.id} className="icon" />
                    <span className="nav-item-label">{t(`nav.${it.id}`, it.label)}</span>
                    {(() => {
                      const c = navCounter(it.id, navCounters);
                      return c && <span className={`badge${c.alert ? ' alert' : ''}`}>{c.text}</span>;
                    })()}
                    {it.kbd && route !== it.id && <span className="badge mono">{it.kbd}</span>}
                  </div>
                ))}
                </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sidebar-footer">
          <div className="avatar">{session.user.initials}</div>
          <div className="user-info">
            <div className="nm">{session.user.name}</div>
            <div className="rl">{session.user.role} · {branch}</div>
          </div>
          <button className="icon-btn" title={t('common.logout')} onClick={onLogout}>
            <Icon name="lock" />
          </button>
        </div>
      </aside>
      {menu === 'drawer' && <div className="sidebar-scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

      {/* Main */}
      <main className="main">
        <header className="topbar">
          {/* Escritorio y tablet abren el menú desde el propio drawer (logo en el
              riel). En el teléfono el drawer está oculto: este es su único acceso. */}
          {layout === 'phone' && (
            <button className="icon-btn" title={t('shell.openMenu', 'Menú')} aria-label={t('shell.openMenu', 'Menú')}
              aria-expanded={drawerOpen} onClick={alternarMenu}>
              <Icon name="menu" size={24} />
            </button>
          )}
          <GlobalSearch
            open={showSearch}
            navItems={visibleNav.flatMap(sec => sec.items.map(i => ({
              ...i,
              label: t(`nav.${i.id}`, i.label),
              section: t(`nav.sections.${sec.section}`, sec.section),
              // Se encuentra por su nombre en cualquiera de los dos idiomas.
              otroNombre: i.label,
            })))}
            onOpen={abrirBusqueda}
            onClose={cerrarBusqueda}
            onNavigate={(route) => navigate('/' + route)}
          />
          <div className="topbar-spacer"></div>
          <div className="topbar-actions">
            <FelModeBadge mode={felMode} className="topbar-status" />
            <Button variant="ghost" className="topbar-lang" title={t('common.language')} onClick={toggleLang} style={{ minWidth: 44, padding: '0 10px' }}>
              {i18n.language === 'es' ? 'ES' : 'EN'}
            </Button>
            {canApprove && (
              <button
                className="icon-btn"
                title={pendingAuths.length
                  ? t('authz.pendingTitle', 'Autorizaciones · {{total}} pendientes', { total: pendingAuths.length })
                  : t('authz.title', 'Autorizaciones')}
                aria-label={t('authz.title', 'Autorizaciones')}
                onClick={() => navigate('/authorizations')}
              >
                <Icon name="shield" size={24} />
                {pendingAuths.length > 0 && (
                  <span className="icon-btn-badge">
                    {pendingAuths.length > 9 ? '9+' : pendingAuths.length}
                  </span>
                )}
              </button>
            )}
            <NotificationsPanel
              notifications={notifications}
              unreadCount={unreadCount}
              onMarkRead={markRead}
              onMarkAllRead={markAllRead}
              arrived={arrived}
              onClearArrived={clearArrived}
            />
            <button
              className="icon-btn topbar-theme"
              title={t('common.theme')}
              onClick={() => setTweak('theme', tweaks.theme === 'dark' ? 'light' : 'dark')}
            >
              <Icon name={tweaks.theme === 'dark' ? 'light_mode' : 'moon'} size={24} />
            </button>
            <button className="icon-btn topbar-help" title={t('common.help', 'Ayuda')} aria-label={t('common.help', 'Ayuda')} onClick={tour.abrir}>
              <Icon name="help" size={24} />
            </button>
            <div className="avatar topbar-avatar" title={session.user.name} style={{ width: 32, height: 32, fontSize: 12, marginLeft: 8 }}>
              {session.user.initials}
            </div>
            {/* Teléfono: lo que se oculta de la barra queda en este menú. */}
            <TopbarMoreMenu
              user={{ name: session.user.name, initials: session.user.initials, role: session.user.role, branch }}
              language={i18n.language === 'en' ? 'en' : 'es'}
              theme={tweaks.theme}
              felMode={felMode}
              onToggleLanguage={toggleLang}
              onToggleTheme={() => setTweak('theme', tweaks.theme === 'dark' ? 'light' : 'dark')}
              onHelp={tour.abrir}
              onLogout={onLogout}
            />
          </div>
        </header>

        <div className="content" data-route={route} key={`${route}·${tour.vuelta}`}>
          {module}
        </div>
      </main>

      {/* Tooltip sidebar colapsado */}
      {enRiel && navTooltip && (
        <div style={{
          position: 'fixed',
          left: 60,
          top: navTooltip.y,
          transform: 'translateY(-50%)',
          background: 'var(--text)',
          color: 'var(--surface)',
          padding: '5px 10px',
          borderRadius: 6,
          fontSize: 12,
          fontWeight: 500,
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          zIndex: 9999,
          boxShadow: '0 2px 8px rgba(0,0,0,.2)',
        }}>
          {navTooltip.label}
        </div>
      )}

      {/* Asistente comercial: flota sobre cualquier módulo */}
      {moduleEnabled('ai', session.enabledModules) && <AssistantWidget pushToast={pushToast} />}

      {tour.recorrido}

      {/* Toasts */}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'success' && <Icon name="check" size={14} />}
            {t.kind === 'danger' && <Icon name="alert" size={14} />}
            {t.msg}
          </div>
        ))}
      </div>

      {/* Tweaks panel (sólo desarrollo) */}
      {import.meta.env.DEV && (
        <TweaksPanel title={t('app.tweaksStackline', 'Tweaks · Stackline')}>
          <TweakSection label={t('common.theme', 'Tema')}>
            <TweakRadio
              label={t('app.modo', 'Modo')}
              value={tweaks.theme}
              onChange={(v) => setTweak('theme', v)}
              options={[
                { value: 'light', label: t('app.claro', 'Claro') },
                { value: 'dark', label: t('app.oscuro', 'Oscuro') },
              ]}
            />
          </TweakSection>
          <TweakSection label={t('app.variacionesDeEstilo', 'Variaciones de estilo')}>
            <TweakRadio
              label={t('app.estiloVisual', 'Estilo visual')}
              value={tweaks.style || 'editorial'}
              onChange={(v) => setTweak('style', v)}
              options={[
                { value: 'editorial', label: t('app.editorialDenso', 'Editorial denso') },
                { value: 'spacious', label: t('app.espaciado', 'Espaciado') },
              ]}
            />
          </TweakSection>
          <TweakSection label={t('app.atajos', 'Atajos')}>
            <TweakButton label={t('app.dashboard', '→ Dashboard')} onClick={() => navigate('/dashboard')} />
            <TweakButton label={t('app.puntoDeVenta', '→ Punto de venta')} onClick={() => navigate('/pos')} />
            <TweakButton label={t('app.inventario', '→ Inventario')} onClick={() => navigate('/inventory')} />
            <TweakButton label={t('app.reporteria', '→ Reportería')} onClick={() => navigate('/reports')} />
          </TweakSection>
        </TweaksPanel>
      )}
    </div>
  );
}

/** La pantalla existe pero el plan de la empresa no la incluye. */
function NotInPlan() {
  const { t } = useTranslation();
  return (
    <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <div style={{ textAlign: 'center', maxWidth: 420 }}>
        <div className="title-medium" style={{ marginBottom: 6 }}>{t('shell.notInPlan', 'Tu plan no incluye este módulo')}</div>
        <div className="muted body-medium">{t('shell.notInPlanDesc', 'Para activarlo, contacta a Stackline.')}</div>
      </div>
    </div>
  );
}

function AccessDenied() {
  const { t } = useTranslation();
  return (
    <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <div style={{ textAlign: 'center' }}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 16 }}>
          <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <div style={{ fontWeight: 500, fontSize: 16, marginBottom: 6 }}>{t('shell.accessDenied')}</div>
        <div className="muted" style={{ fontSize: 14 }}>{t('shell.accessDeniedDesc')}</div>
      </div>
    </div>
  );
}
