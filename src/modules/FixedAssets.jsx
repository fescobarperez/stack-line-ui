// Stackline — Fixed Assets / Activos Fijos (Guatemala · Decreto 26-92 ISR)
// Data-driven: activos desde /api/fixed-assets (hook useAssets). Lo depreciado es
// lo que está registrado en contabilidad; la partida de cada mes se registra en su
// pestaña (components/AssetDepreciation.jsx).
import React, { useState, useMemo, useEffect } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import AssetDepreciation from '../components/AssetDepreciation.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useAssets } from '../hooks/useOperations.js';
import { useAccounts } from '../hooks/useAccounting.js';
import { estaSuspendida } from '../lib/accountTree.js';
import { useBranches } from '../hooks/useMasters.js';
import { createAsset, updateAsset, disposeAsset } from '../api/wave3.js';
import { getSetting, putSetting } from '../api/wave2.js';

// Claves de configuración de las cuentas de la partida de baja (company_settings).
const DISPOSAL_KEYS = {
  asset: 'asset_disposal.asset_account',
  depr:  'asset_disposal.depreciation_account',
  loss:  'asset_disposal.loss_account',
};
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import i18n from 'i18next';
import { TASAS, depreciacion } from '../lib/activos.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q  = (n) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n) => `${((n || 0) * 100).toFixed(2)}%`;

// Backend FixedAsset.Response → forma de la UI.
function mapAsset(a, sucursales = new Map()) {
  return {
    id: a.assetCode || `AF-${a.id}`,
    apiId: a.id,
    name: a.name,
    cat: a.category || 'computo',
    purchase: Number(a.purchaseCost || 0),
    acquired: a.acquiredDate || '',
    rate: a.depreciationRate == null ? null : Number(a.depreciationRate),
    years: a.usefulLifeYears ?? null,
    acumulada: Number(a.accumulatedDepreciation || 0),
    serial: a.serial || '',
    branchId: a.branchId ?? null,
    branch: a.branchId ? (sucursales.get(a.branchId) || `#${a.branchId}`) : '—',
    status: (a.status === 'retired' || a.status === 'baja') ? 'baja' : (a.status || 'active'),
    notes: a.notes || '',
  };
}

// ── Categorías y tasas SAT (Decreto 26-92, Art. 19) ───────────────────────
const CATEGORIES = [
  { id: 'edificios',    get name() { return i18n.t('fixedassets.edificiosEInstalaciones', 'Edificios e instalaciones'); },  ...TASAS.edificios, icon: '🏢' },
  { id: 'maquinaria',   get name() { return i18n.t('fixedassets.maquinariaYEquipo', 'Maquinaria y equipo'); },        ...TASAS.maquinaria, icon: '⚙️' },
  { id: 'vehiculos',    get name() { return i18n.t('fixedassets.vehiculos', 'Vehículos'); },                  ...TASAS.vehiculos, icon: '🚛' },
  { id: 'mobiliario',   get name() { return i18n.t('fixedassets.mobiliarioYEquipo', 'Mobiliario y equipo'); },        ...TASAS.mobiliario, icon: '🪑' },
  { id: 'computo',      get name() { return i18n.t('fixedassets.equipoDeComputo', 'Equipo de cómputo'); },          ...TASAS.computo, icon: '💻' },
  { id: 'herramientas', get name() { return i18n.t('fixedassets.herramientasYUtensilios', 'Herramientas y utensilios'); },  ...TASAS.herramientas, icon: '🔧' },
  { id: 'otros',        get name() { return i18n.t('fixedassets.otrosActivos', 'Otros activos'); },              ...TASAS.otros, icon: '📦' },
];

const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

const STATUS_LABELS = { get active() { return i18n.t('fixedassets.statusActiveOne', 'Activo'); }, get baja() { return i18n.t('fixedassets.dadoDeBaja', 'Dado de baja'); }, get mantenimiento() { return i18n.t('fixedassets.enMantenimiento', 'En mantenimiento'); } };
const NUEVO = { code:'', name:'', cat:'computo', purchase:'', acquired:'', serial:'', branchId:'', notes:'', status:'active' };
const STATUS_PILL   = { active:'success', baja:'danger', mantenimiento:'warning' };

// ══════════════════════════════════════════════════════════════════════════════
export default function FixedAssets({ pushToast }) {
  const { t } = useTranslation();
  const [tab,         setTab]         = useState('activos');
  const [selAsset,    setSelAsset]    = useState(null);
  const [showNew,     setShowNew]     = useState(false);
  const [editando,    setEditando]    = useState(null);
  const [guardando,   setGuardando]   = useState(false);
  const [showBaja,    setShowBaja]    = useState(null);
  const [bajaReason,  setBajaReason]  = useState('Obsolescencia');
  const [bajaBusy,    setBajaBusy]    = useState(false);
  const [showConfig,  setShowConfig]  = useState(false);
  const [search,      setSearch]      = useState('');
  const [catFilter,   setCatFilter]   = useState('todos');
  const [statusFilter,setStatusFilter]= useState('active');
  const [newForm,     setNewForm]     = useState(NUEVO);

  const { items: assetsRaw, reload } = useAssets();
  const { items: accounts } = useAccounts();
  const { items: branches } = useBranches();
  const assets = useMemo(() => {
    const nombres = new Map(branches.map((b) => [b.id, b.name]));
    return assetsRaw.map((a) => mapAsset(a, nombres)).map(a => ({ ...a, depr: depreciacion(a, hoyISO()) }));
  }, [assetsRaw, branches]);

  const filtered = assets.filter(a => {
    if (search && !a.name.toLowerCase().includes(search.toLowerCase()) &&
        !a.id.toLowerCase().includes(search.toLowerCase())) return false;
    if (catFilter    !== 'todos'  && a.cat    !== catFilter)    return false;
    // «Activos» son todos los que siguen en uso, también los que están en mantenimiento.
    if (statusFilter === 'active' ? a.status === 'baja' : statusFilter !== 'todos' && a.status !== statusFilter) return false;
    return true;
  });

  const activeAssets = assets.filter(a => a.status !== 'baja');

  const assetColumns = [
    { key: 'id', header: t('common.code', 'Código'), card: 'subtitle', hideOnTablet: true, render: (a) => <span className="sku">{a.id}</span> },
    { key: 'name', header: t('fixedassets.asset', 'Activo'), sortable: true, card: 'title', render: (a) => (
      <div className="cell-stack"><span className="nm">{a.name}</span>{a.serial && <span className="sku">S/N {a.serial}</span>}</div>
    ) },
    { key: 'cat', header: t('common.category', 'Categoría'), sortable: true, hideOnTablet: true, render: (a) => { const cat = CAT_MAP[a.cat]; return <span><span style={{ marginRight: 5 }}>{cat?.icon}</span>{cat?.name}</span>; } },
    { key: 'branch', header: t('common.branch', 'Sucursal'), sortable: true, hideOnLaptop: true, hideOnTablet: true, render: (a) => <span style={{ color: 'var(--muted)' }}>{a.branch}</span> },
    { key: 'purchase', header: t('fixedassets.historicalCostShort', 'Costo histórico'), align: 'right', sortable: true, hideOnTablet: true, render: (a) => <span className="num">{Q(a.purchase)}</span> },
    { key: 'deprAcum', header: t('fixedassets.accDeprShort', 'Dep. acumulada'), align: 'right', hideOnTablet: true, render: (a) => <span className="num" style={{ color: 'var(--danger)' }}>{a.status !== 'baja' ? Q(a.depr.deprAcum) : '—'}</span> },
    { key: 'valorLibros', header: t('fixedassets.bookValue', 'Valor en libros'), align: 'right', sortable: true, card: 'amount', sortValue: (a) => a.depr.valorLibros, render: (a) => <span className="num" style={{ fontWeight: 500, color: a.depr.fullyDepr ? 'var(--muted)' : undefined }}>{a.status !== 'baja' ? Q(a.depr.valorLibros) : '—'}</span> },
    { key: 'pctDep', header: t('fixedassets.pctDepr', '% Dep.'), hideOnLaptop: true, render: (a) => {
      if (a.status === 'baja') return null;
      const barW = Math.round(a.depr.pctDepAcum * 100);
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 120 }}>
          <div className="prog" style={{ width: 90 }}><i style={{ width: `${barW}%`, background: barW >= 90 ? 'var(--danger)' : barW >= 60 ? 'var(--warning)' : 'var(--accent)' }} /></div>
          <span className="sku">{barW}%</span>
        </div>
      );
    } },
    { key: 'status', header: t('common.status', 'Estado'), sortable: true, card: 'badge', render: (a) => <StatusBadge tone={a.status === 'active' ? 'success' : a.status === 'baja' ? 'error' : 'warning'}>{STATUS_LABELS[a.status]}</StatusBadge> },
  ];

  const summary = useMemo(() => ({
    totalCosto:   activeAssets.reduce((s, a) => s + a.purchase,        0),
    totalLibros:  activeAssets.reduce((s, a) => s + a.depr.valorLibros, 0),
    totalAcum:    activeAssets.reduce((s, a) => s + a.depr.deprAcum,   0),
    totalMensual: activeAssets.reduce((s, a) => s + a.depr.deprMensual, 0),
    totalAnual:   activeAssets.reduce((s, a) => s + a.depr.deprAnual,  0),
    count:        activeAssets.length,
    bycat: CATEGORIES.map(c => ({
      ...c,
      count: activeAssets.filter(a => a.cat === c.id).length,
      costo: activeAssets.filter(a => a.cat === c.id).reduce((s,a) => s + a.purchase, 0),
      libros:activeAssets.filter(a => a.cat === c.id).reduce((s,a) => s + a.depr.valorLibros, 0),
      mensual: activeAssets.filter(a => a.cat === c.id).reduce((s,a) => s + a.depr.deprMensual, 0),
    })).filter(c => c.count > 0),
  }), [assets]);

  const setNew = (k, v) => setNewForm(f => ({ ...f, [k]: v }));

  const abrirNuevo = () => setShowNew(true);
  const abrirEditar = (a) => {
    setNewForm({ code: a.id, name: a.name, cat: a.cat, purchase: String(a.purchase), acquired: a.acquired, serial: a.serial,
      branchId: a.branchId ? String(a.branchId) : '', notes: a.notes, status: a.status });
    setSelAsset(null);
    setEditando(a);
  };
  // Lo que se escribió de uno nuevo se queda por si cerró sin querer; los datos de otro, no.
  const cerrarFicha = () => { setShowNew(false); if (editando) { setEditando(null); setNewForm(NUEVO); } };
  // Al editar se conserva la tasa que tiene, salvo que cambie de categoría.
  const tasaFicha = editando && editando.cat === newForm.cat && editando.rate != null
    ? { rate: editando.rate, years: editando.years ?? CAT_MAP[newForm.cat]?.years }
    : CAT_MAP[newForm.cat] ?? TASAS.otros;

  const handleSaveNew = async () => {
    if (guardando) return;
    if (!newForm.name || !newForm.purchase || !newForm.acquired) {
      pushToast && pushToast(t('fixedassets.completaNombreValorYFechaDe', 'Completa nombre, valor y fecha de adquisición'), 'danger');
      return;
    }
    const datos = {
      assetCode: newForm.code.trim() || null,
      name: newForm.name,
      category: newForm.cat,
      purchaseCost: parseFloat(newForm.purchase) || 0,
      acquiredDate: newForm.acquired,
      serial: newForm.serial || null,
      branchId: newForm.branchId ? Number(newForm.branchId) : null,
      status: newForm.status,
      depreciationRate: tasaFicha.rate,
      usefulLifeYears: tasaFicha.years ?? null,
      notes: newForm.notes || null,
    };
    setGuardando(true);
    try {
      if (editando) await updateAsset(editando.apiId, datos); else await createAsset(datos);
      await reload();
      pushToast && pushToast(editando ? t('fixedassets.assetSaved', 'Cambios de «{{name}}» guardados', { name: newForm.name })
        : t('fixedassets.activoRegistrado', 'Activo "{{name}}" registrado', { name: newForm.name }), 'success');
      cerrarFicha();
      setNewForm(NUEVO);
    } catch (err) {
      pushToast && pushToast((editando ? t('fixedassets.assetNotSaved', 'No se pudieron guardar los cambios:')
        : t('fixedassets.noSePudoRegistrarElActivo', 'No se pudo registrar el activo:')) + ' ' + err.message, 'danger');
    } finally { setGuardando(false); }
  };

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  useTourScreen({
    busy: Boolean(showNew || editando || selAsset || showBaja || showConfig),
    pestanaActivos: tab,
    creandoActivo: showNew,
    conActivo: Boolean(newForm.name && newForm.purchase && newForm.acquired),
    verPestanaActivos: setTab,
    nuevoActivo: abrirNuevo,
    cerrarActivo: () => setShowNew(false),
    // Lo que la persona ya escribió se queda; la categoría acompaña al nombre de ejemplo.
    ponerActivo: ({ name, cat, purchase, acquired }) => setNewForm((f) => ({
      ...f, ...(f.name ? {} : { name, cat }), purchase: f.purchase || purchase, acquired: f.acquired || acquired,
    })),
    guardarActivo: handleSaveNew,
  });

  const handleBaja = async () => {
    setBajaBusy(true);
    try {
      const res = await disposeAsset(showBaja.apiId, {
        disposalDate: hoyISO(),
        notes: `Baja: ${bajaReason}`,
      });
      await reload();
      pushToast && pushToast(
        t('fixedassets.activoDadoDeBajaPartidaContable', 'Activo dado de baja · partida contable #{{disposalJournalEntryId}} generada', { disposalJournalEntryId: res.disposalJournalEntryId }),
        'success');
      setShowBaja(null);
      setSelAsset(null);
    } catch (err) {
      pushToast && pushToast(t('fixedassets.noSePudoDarDeBaja', 'No se pudo dar de baja:') + ' ' + err.message, 'danger');
    } finally { setBajaBusy(false); }
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('fixedassets.title', 'Activos Fijos')}</h1>
          <div className="page-subtitle">
            {t('fixedassets.subtitle', 'Depreciación línea recta · Decreto 26-92 ISR Guatemala')}
          </div>
        </div>
        <div className="page-head-actions">
          <Button icon="settings" onClick={() => setShowConfig(true)}>{t('fixedassets.accountConfig', 'Configuración contable')}
          </Button>
          <Button icon="plus" variant="accent" data-tour="fa-new" onClick={abrirNuevo}>{t('fixedassets.newAsset', 'Nuevo activo')}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        {[
          { id:'activos',      label:`${t('fixedassets.tabs.assets', 'Activos')} (${activeAssets.length})` },
          { id:'depreciacion', label: t('fixedassets.tabs.depreciation', 'Depreciación del período') },
          { id:'categorias',   label: t('fixedassets.tabs.categories', 'Categorías SAT') },
          { id:'bajas',        label: t('fixedassets.tabs.retirements', 'Bajas') },
        ].map(t2 => (
          <button key={t2.id} className={`tab ${tab === t2.id ? 'active':''}`} data-tour={t2.id === 'depreciacion' ? 'fa-tab-depr' : undefined}
            onClick={() => setTab(t2.id)}>{t2.label}
          </button>
        ))}
        <SlideIndicator />
      </div>

      {/* ── TAB: ACTIVOS ── */}
      {tab === 'activos' && (
        <>
          {/* KPIs */}
          <div className="stat-grid" data-tour="fa-figures" style={{gridTemplateColumns:'repeat(4,1fr)', marginBottom:16}}>
            <StatCard
              icon="box" tone="pri"
              label={t('fixedassets.historicalCost', 'Costo histórico total')}
              value={Q(summary.totalCosto)}
              foot={<>{summary.count} {t('fixedassets.activeAssets', 'activos activos')}</>}
            />
            <StatCard
              icon="chart" tone="ter"
              label={t('fixedassets.bookValue', 'Valor en libros')}
              value={Q(summary.totalLibros)}
              foot={<>{pct(summary.totalLibros / summary.totalCosto)} {t('fixedassets.ofCost', 'del costo')}</>}
            />
            <StatCard
              icon="arrowDown" tone="sec"
              label={t('fixedassets.accumulatedDepr', 'Depreciación acumulada')}
              valueColor={'var(--danger)'}
              value={Q(summary.totalAcum)}
              foot={<>{pct(summary.totalAcum / summary.totalCosto)} {t('fixedassets.depreciated', 'depreciado')}</>}
            />
            <StatCard
              icon="calendar" tone="err"
              label={t('fixedassets.monthlyDepr', 'Depreciación mensual')}
              valueColor={'var(--accent)'}
              value={Q(summary.totalMensual)}
              foot={<>{Q(summary.totalAnual)} {t('fixedassets.annual', 'anual')}</>}
            />
          </div>

          {/* Filtros */}
          <div className="toolbar">
            <div className="search-wrap" style={{flex:1, maxWidth:320}}>
              <Icon name="search" size={13} className="icon"/>
              <input className="search-input" placeholder={t('fixedassets.searchPlaceholder', 'Buscar activo…')}
                value={search} onChange={e => setSearch(e.target.value)}/>
            </div>
            <Autocomplete value={catFilter}
              onChange={(id) => setCatFilter(id == null || id === '' ? 'todos' : String(id))}
              options={[{ id: 'todos', name: t('fixedassets.allCategories', 'Todas las categorías') },
                ...CATEGORIES.map((c) => ({ id: c.id, name: c.name }))]}
              allowClear={false}
              emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('common.category', 'Categoría')} />
            <Autocomplete value={statusFilter}
              onChange={(id) => setStatusFilter(id == null || id === '' ? 'todos' : String(id))}
              options={[{ id: 'todos', name: t('fixedassets.allStatuses', 'Todos los estados') }, { id: 'active', name: t('fixedassets.statusActive', 'Activos') }, { id: 'mantenimiento', name: STATUS_LABELS.mantenimiento }, { id: 'baja', name: t('fixedassets.statusRetired', 'Dados de baja') }]}
              allowClear={false}
              emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('common.status', 'Estado')} />
            <span className="muted" style={{fontSize:11, marginLeft:'auto'}}>{filtered.length} {t('fixedassets.records', 'registros')}</span>
          </div>

          {/* Tabla */}
          <div data-tour="fa-list">
          <DataTable
            rowKey={(a) => a.id}
            columns={assetColumns}
            rows={filtered}
            density="compact"
            pageSize={12}
            onRowClick={(a) => setSelAsset(a)}
            onView={(a) => setSelAsset(a)}
            empty={t('fixedassets.noAssets', 'Sin activos')}
          />
          </div>
        </>
      )}

      {/* ── TAB: DEPRECIACIÓN DEL PERÍODO ── */}
      {tab === 'depreciacion' && (
        <AssetDepreciation assets={assets} categorias={CAT_MAP} onRegistered={reload} pushToast={pushToast} />
      )}

      {/* ── TAB: CATEGORÍAS SAT ── */}
      {tab === 'categorias' && (
        <div className="grid-2" style={{gridTemplateColumns:'1fr 1fr', gap:16}}>
          {CATEGORIES.map(cat => {
            const info = summary.bycat.find(c => c.id === cat.id);
            return (
              <div className="card" key={cat.id}>
                <div className="card-head">
                  <h3>
                    <span style={{marginRight:8}}>{cat.icon}</span>{cat.name}
                  </h3>
                  <span className="badge-m3 accent mono">{pct(cat.rate)}/{t('fixedassets.year', 'año')}</span>
                </div>
                <div className="card-body">
                  <div className="detail-grid">
                    <div className="detail-row">
                      <span className="detail-label">{t('fixedassets.usefulLife', 'Vida útil')}</span>
                      <span className="mono">{cat.years} {t('fixedassets.years', 'años')}</span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">{t('fixedassets.satAnnualRate', 'Tasa anual SAT')}</span>
                      <span className="mono">{pct(cat.rate)}</span>
                    </div>
                    <div className="detail-row">
                      <span className="detail-label">{t('fixedassets.registeredAssets', 'Activos registrados')}</span>
                      <span className="mono">{info?.count ?? 0}</span>
                    </div>
                    {info && (
                      <>
                        <div className="detail-row">
                          <span className="detail-label">{t('fixedassets.totalCost', 'Costo total')}</span>
                          <span className="mono">{Q(info.costo)}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">{t('fixedassets.bookValue', 'Valor en libros')}</span>
                          <span className="mono" style={{color:'var(--accent)'}}>{Q(info.libros)}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">{t('fixedassets.totalMonthlyDepr', 'Dep. mensual total')}</span>
                          <span className="mono">{Q(info.mensual)}</span>
                        </div>
                      </>
                    )}
                  </div>
                  {info && (
                    <div className="bar" style={{marginTop:10}}>
                      <div style={{width:`${Math.round((1 - info.libros/info.costo)*100)}%`}}/>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {/* Referencia legal */}
          <div className="card" style={{gridColumn:'1 / -1'}}>
            <div className="card-head"><h3>{t('fixedassets.legalReference', 'Referencia legal · Decreto 26-92 Art. 19')}</h3></div>
            <div className="card-body">
              <div className="alert">
                <Icon name="alert" size={13}/>
                {t('fixedassets.legalNote', 'Tasas máximas permitidas por la SAT para el régimen general. El método de línea recta es el más utilizado. La depreciación inicia desde el mes de adquisición. El valor residual para efectos fiscales es Q0.')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: BAJAS ── */}
      {tab === 'bajas' && (
        <div className="table-wrap">
          <table className="data-table tbl-stack">
            <thead>
              <tr>
                <th>{t('common.code', 'Código')}</th><th>{t('fixedassets.asset', 'Activo')}</th><th>{t('common.category', 'Categoría')}</th>
                <th className="num">{t('fixedassets.historicalCostShort', 'Costo histórico')}</th>
                <th className="num">{t('fixedassets.accDeprAtRetirement', 'Dep. acumulada al dar de baja')}</th>
                <th className="num">{t('fixedassets.bookValue', 'Valor en libros')}</th>
                <th>{t('fixedassets.reason', 'Motivo')}</th>
              </tr>
            </thead>
            <tbody>
              {assets.filter(a => a.status === 'baja').map(a => {
                const cat = CAT_MAP[a.cat];
                return (
                  <tr key={a.id}>
                    <td className="mono">{a.id}</td>
                    <td style={{fontWeight:500}}>{a.name}</td>
                    <td>{cat?.icon} {cat?.name}</td>
                    <td className="num">{Q(a.purchase)}</td>
                    <td className="num" style={{color:'var(--danger)'}}>{Q(a.depr.deprAcum)}</td>
                    <td className="num">{Q(a.depr.valorLibros)}</td>
                    <td className="muted" style={{maxWidth:220, whiteSpace:'normal'}}>{a.notes}</td>
                  </tr>
                );
              })}
              {assets.filter(a => a.status === 'baja').length === 0 && (
                <tr><td colSpan={7} className="empty">{t('fixedassets.noRetirements', 'Sin activos dados de baja')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── DRAWER: Detalle de activo ── */}
      {selAsset && (
        <>
          <div className="drawer-overlay" onClick={() => setSelAsset(null)}/>
          <div className="drawer" style={{width:540}}>
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{selAsset.name}</div>
                <div className="muted" style={{fontSize:11, marginTop:2}}>
                  {selAsset.id} · {CAT_MAP[selAsset.cat]?.icon} {CAT_MAP[selAsset.cat]?.name}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSelAsset(null)}><Icon name="x"/></button>
            </div>
            <div className="drawer-body">
              <div className="row" style={{marginBottom:16, gap:8}}>
                <StatusBadge tone={STATUS_PILL[selAsset.status]}>
                  {STATUS_LABELS[selAsset.status]}
                </StatusBadge>
                {selAsset.branch && selAsset.branch !== '—' && <span className="badge-m3">{selAsset.branch}</span>}
              </div>

              {/* Datos */}
              <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('fixedassets.assetData', 'Datos del activo')}</div>
              <div className="detail-grid" style={{marginBottom:20}}>
                {[
                  [t('fixedassets.acquisitionDate', 'Fecha de adquisición'), selAsset.acquired],
                  [t('fixedassets.serialPlate', 'No. serie / placa'),    selAsset.serial || '—'],
                  [t('common.branch', 'Sucursal'),             selAsset.branch],
                  [t('fixedassets.historicalCostShort', 'Costo histórico'),      Q(selAsset.purchase)],
                  [t('common.notes', 'Notas'),                selAsset.notes || '—'],
                ].map(([l,v]) => (
                  <div className="detail-row" key={l}>
                    <span className="detail-label">{l}</span>
                    <span style={{fontSize:12, textAlign:'right', maxWidth:260, wordBreak:'break-word'}}>{v}</span>
                  </div>
                ))}
              </div>

              {/* Depreciación */}
              {selAsset.status !== 'baja' && (() => {
                const d = selAsset.depr;
                const barW = Math.round(d.pctDepAcum * 100);
                return (
                  <>
                    <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('fixedassets.accumulatedDepr', 'Depreciación acumulada')}</div>
                    <div style={{marginBottom:10}}>
                      <div className="row" style={{justifyContent:'space-between', marginBottom:4, fontSize:11}}>
                        <span className="mono muted">0%</span>
                        <span className="mono" style={{fontWeight: 500}}>{barW}% {t('fixedassets.depreciated', 'depreciado')}</span>
                        <span className="mono muted">100%</span>
                      </div>
                      <div className="bar" style={{height:10}}>
                        <div style={{width:`${barW}%`,
                          background: barW >= 90 ? 'var(--danger)' : barW >= 60 ? 'var(--warning)' : 'var(--accent)'}}/>
                      </div>
                    </div>
                    <div className="card" style={{marginBottom:16}}>
                      <div className="card-body" style={{padding:0}}>
                        <table className="mtable tbl-stack">
                          <tbody>
                            <tr><td>{t('fixedassets.deprRate', 'Tasa de depreciación')}</td><td className="num">{pct(d.rate)}/{t('fixedassets.year', 'año')}</td></tr>
                            <tr><td>{t('fixedassets.annualDeprFull', 'Depreciación anual')}</td><td className="num">{Q(d.deprAnual)}</td></tr>
                            <tr><td>{t('fixedassets.monthlyDepr', 'Depreciación mensual')}</td><td className="num" style={{color:'var(--accent)'}}>{Q(d.deprMensual)}</td></tr>
                            <tr><td>{t('fixedassets.monthsInUse', 'Meses en uso')}</td><td className="num">{d.monthsOwned} {t('fixedassets.months', 'meses')}</td></tr>
                            <tr><td>{t('fixedassets.accDeprToDate', 'Dep. acumulada a la fecha')}</td><td className="num" style={{color:'var(--danger)'}}>{Q(d.deprAcum)}</td></tr>
                            <tr style={{background:'var(--surface-2)', fontWeight: 500}}>
                              <td style={{padding:'9px 12px'}}>{t('fixedassets.bookValue', 'Valor en libros')}</td>
                              <td className="num" style={{ padding:'9px 12px',
                                color: d.fullyDepr ? 'var(--muted)' : 'var(--text)' }}>
                                {Q(d.valorLibros)}
                                {d.fullyDepr && <span className="badge-m3 warning" style={{ marginLeft:8 }}>{t('fixedassets.fullyDepreciated', 'Totalmente depreciado')}</span>}
                              </td>
                            </tr>
                            {d.porRegistrar > 0 && (
                              <tr>
                                <td>{t('fixedassets.stillToRegister', 'Falta registrar hasta este mes')}</td>
                                <td className="num">{Q(d.porRegistrar)}</td>
                              </tr>
                            )}
                            {!d.fullyDepr && (
                              <tr>
                                <td>{t('fixedassets.remainingYears', 'Años restantes (estimado)')}</td>
                                <td className="num">{d.yearsLeft.toFixed(1)} {t('fixedassets.years', 'años')}</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="drawer-foot">
              <Button variant="ghost" onClick={() => setSelAsset(null)}>{t('common.close', 'Cerrar')}</Button>
              {selAsset.status !== 'baja' && (
                <Button icon="trash" variant="danger" onClick={() => { setBajaReason('Obsolescencia'); setShowBaja(selAsset); setSelAsset(null); }}>{t('fixedassets.retire', 'Dar de baja')}
                </Button>
              )}
              {selAsset.status !== 'baja' && (
                <Button icon="edit" variant="accent" onClick={() => abrirEditar(selAsset)}>{t('common.edit', 'Editar')}</Button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ── MODAL: Nuevo activo o cambios de uno ── */}
      {(showNew || editando) && (
        <div className="modal-overlay" onClick={cerrarFicha}>
          <div className="modal" style={{width:560}} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editando ? t('fixedassets.editAsset', 'Editar activo fijo') : t('fixedassets.registerNewAsset', 'Registrar nuevo activo fijo')}</h3>
              <button className="icon-btn" onClick={cerrarFicha}><Icon name="x"/></button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field span-2" data-tour="as-name">
                  <label className="field-label">{t('fixedassets.nameDescription', 'Nombre / descripción')}</label>
                  <input className="field-input" placeholder={t('fixedassets.namePlaceholder', 'Ej. Camión Isuzu 2026')}
                    value={newForm.name} onChange={e => setNew('name', e.target.value)}/>
                </div>
                <div className="field">
                  <label className="field-label">{t('fixedassets.satCategory', 'Categoría SAT')}</label>
                  <Autocomplete value={newForm.cat} onChange={(id) => setNew('cat', id == null ? '' : String(id))}
                    options={CATEGORIES.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` }))}
                    allowClear={false}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('common.category', 'Categoría')} />
                </div>
                <div className="field">
                  <label className="field-label">{t('common.branch', 'Sucursal')}</label>
                  <Autocomplete value={newForm.branchId} onChange={(id) => setNew('branchId', id == null ? '' : String(id))}
                    options={branches.filter((b) => b.status === 'active').map((b) => ({ id: b.id, name: b.name }))}
                    placeholder={t('common.selectDots', 'Seleccionar…')} emptyText={t('common.noBranches', 'Sin sucursales')} aria-label={t('common.branch', 'Sucursal')} />
                </div>
                <div className="field">
                  <label className="field-label">{t('fixedassets.acquisitionCost', 'Costo de adquisición (Q)')}</label>
                  <input className="field-input mono" type="number" placeholder="0.00"
                    value={newForm.purchase} onChange={e => setNew('purchase', e.target.value)}/>
                </div>
                <div className="field" data-tour="as-acquired">
                  <label className="field-label">{t('fixedassets.acquisitionDate', 'Fecha de adquisición')}</label>
                  <DatePicker value={newForm.acquired} onChange={(iso) => setNew('acquired', iso)}
                    aria-label={t('fixedassets.acquired', 'Fecha de adquisición')} />
                </div>
                <div className="field">
                  <label className="field-label">{t('common.code', 'Código')}</label>
                  <input className="field-input mono" maxLength={20} placeholder={t('fixedassets.codePlaceholder', 'Se genera solo')} aria-label={t('common.code', 'Código')}
                    value={newForm.code} onChange={e => setNew('code', e.target.value)}/>
                </div>
                <div className="field">
                  <label className="field-label">{t('fixedassets.serialPlateOptional', 'No. de serie / placa (opcional)')}</label>
                  <input className="field-input mono" placeholder={t('fixedassets.serialPlaceholder', 'Ej. ABC-1234')}
                    value={newForm.serial} onChange={e => setNew('serial', e.target.value)}/>
                </div>
                <div className="field span-2">
                  <label className="field-label">{t('common.notes', 'Notas')}</label>
                  <input className="field-input" placeholder={t('fixedassets.additionalDesc', 'Descripción adicional…')}
                    value={newForm.notes} onChange={e => setNew('notes', e.target.value)}/>
                </div>
                {editando && (
                  <div className="field span-2">
                    <label className="field-label">{t('common.status', 'Estado')}</label>
                    <Autocomplete value={newForm.status} onChange={(id) => setNew('status', id === 'mantenimiento' ? 'mantenimiento' : 'active')} allowClear={false}
                      options={[{ id: 'active', name: STATUS_LABELS.active }, { id: 'mantenimiento', name: STATUS_LABELS.mantenimiento }]}
                      emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('common.status', 'Estado')} />
                    <span className="cfg-hint">{t('fixedassets.statusHint', 'En mantenimiento sigue perdiendo valor cada mes. Para quitarlo de tus activos usa «Dar de baja».')}</span>
                  </div>
                )}
              </div>

              {/* Preview tasa seleccionada */}
              {newForm.cat && newForm.purchase && (
                <div data-tour="as-preview" style={{marginTop:16, padding:'12px 14px', background:'var(--accent-soft)', borderRadius:'var(--r-md)'}}>
                  <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--accent-ink)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:6}}>
                    {t('fixedassets.deprPreview', 'Vista previa depreciación')}
                  </div>
                  {(() => {
                    const cat = tasaFicha;
                    const val = parseFloat(newForm.purchase) || 0;
                    return (
                      <div className="row" style={{gap:20, flexWrap:'wrap'}}>
                        <span style={{fontSize:12, color:'var(--accent-ink)'}}>
                          {t('fixedassets.rate', 'Tasa')}: <strong>{pct(cat.rate)}/{t('fixedassets.year', 'año')}</strong>
                        </span>
                        <span style={{fontSize:12, color:'var(--accent-ink)'}}>
                          {t('fixedassets.annualDepr', 'Dep. anual')}: <strong>{Q(val * cat.rate)}</strong>
                        </span>
                        <span style={{fontSize:12, color:'var(--accent-ink)'}}>
                          {t('fixedassets.monthlyDeprShort', 'Dep. mensual')}: <strong>{Q(val * cat.rate / 12)}</strong>
                        </span>
                        <span style={{fontSize:12, color:'var(--accent-ink)'}}>
                          {t('fixedassets.usefulLife', 'Vida útil')}: <strong>{cat.years} {t('fixedassets.years', 'años')}</strong>
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={cerrarFicha}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" disabled={guardando} onClick={handleSaveNew} data-tour="as-save">{editando ? t('common.saveChanges', 'Guardar cambios') : t('fixedassets.registerAsset', 'Registrar activo')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Baja de activo ── */}
      {showBaja && (
        <div className="modal-overlay" onClick={() => setShowBaja(null)}>
          <div className="modal" style={{width:460}} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{t('fixedassets.retireAsset', 'Dar de baja activo')}</h3>
              <button className="icon-btn" onClick={() => setShowBaja(null)}><Icon name="x"/></button>
            </div>
            <div className="modal-body">
              <div className="alert" style={{marginBottom:16}}>
                <Icon name="alert" size={13}/>
                {t('fixedassets.retireNote', 'Esta acción registrará la baja en contabilidad y lo moverá al historial.')}
              </div>
              <div className="detail-grid">
                <div className="detail-row"><span className="detail-label">{t('fixedassets.asset', 'Activo')}</span>
                  <span style={{fontWeight: 500}}>{showBaja.name}</span></div>
                <div className="detail-row"><span className="detail-label">{t('fixedassets.historicalCostShort', 'Costo histórico')}</span>
                  <span className="mono">{Q(showBaja.purchase)}</span></div>
                <div className="detail-row"><span className="detail-label">{t('fixedassets.accDeprShort', 'Dep. acumulada')}</span>
                  <span className="mono" style={{color:'var(--danger)'}}>{Q(showBaja.depr.deprAcum)}</span></div>
                <div className="detail-row"><span className="detail-label">{t('fixedassets.bookValue', 'Valor en libros')}</span>
                  <span className="mono" style={{fontWeight: 500}}>{Q(showBaja.depr.valorLibros)}</span></div>
              </div>
              <div className="field" style={{marginTop:16}}>
                <label className="field-label">{t('fixedassets.retirementReason', 'Motivo de la baja')}</label>
                <Autocomplete value={bajaReason}
                  onChange={(id) => setBajaReason(id == null ? '' : String(id))}
                  options={[
                    { id: 'Obsolescencia', name: t('fixedassets.reasons.obsolescence', 'Obsolescencia') },
                    { id: 'Falla irreparable', name: t('fixedassets.reasons.irreparableFault', 'Falla irreparable') },
                    { id: 'Venta del activo', name: t('fixedassets.reasons.sale', 'Venta del activo') },
                    { id: 'Robo o pérdida', name: t('fixedassets.reasons.theft', 'Robo o pérdida') },
                    { id: 'Donación', name: t('fixedassets.reasons.donation', 'Donación') },
                    { id: 'Otro', name: t('fixedassets.reasons.other', 'Otro') },
                  ]}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('fixedassets.motivoDeBaja', 'Motivo de baja')} />
              </div>

              {/* Partida contable de disposición (automática) */}
              <div style={{marginTop:16, padding:'10px 14px', background:'var(--surface-2)', borderRadius:'var(--r-md)', fontSize: 12}}>
                <div style={{fontWeight: 500, marginBottom:6}}>
                  <Icon name="receipt" size={12} style={{marginRight:6, verticalAlign:'-1px'}}/>
                  {t('fixedassets.autoEntry', 'Se generará la partida contable automáticamente')}
                </div>
                <div className="row" style={{justifyContent:'space-between', color:'var(--muted)'}}>
                  <span>Dr {t('fixedassets.accDeprShort', 'Dep. acumulada')}</span><span className="mono">{Q(showBaja.depr.deprAcum)}</span>
                </div>
                {showBaja.depr.valorLibros > 0 && (
                  <div className="row" style={{justifyContent:'space-between', color:'var(--muted)'}}>
                    <span>Dr {t('fixedassets.lossShort', 'Pérdida en baja')}</span><span className="mono">{Q(showBaja.depr.valorLibros)}</span>
                  </div>
                )}
                <div className="row" style={{justifyContent:'space-between', color:'var(--muted)'}}>
                  <span>Cr {t('fixedassets.assetCostShort', 'Activo fijo (costo)')}</span><span className="mono">{Q(showBaja.purchase)}</span>
                </div>
                <div style={{marginTop:8, display:'flex', alignItems:'center', justifyContent:'space-between', gap:8}}>
                  <span style={{fontSize: 11, color:'var(--muted)'}}>
                    {t('fixedassets.usesConfigAccounts', 'Usa las cuentas definidas en Configuración contable.')}
                  </span>
                  <Button icon="settings" variant="ghost" size="sm" onClick={() => { setShowBaja(null); setShowConfig(true); }}>{t('fixedassets.configure', 'Configurar')}
                  </Button>
                </div>
              </div>
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setShowBaja(null)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="trash" variant="danger" disabled={bajaBusy} onClick={handleBaja}>{t('fixedassets.confirmRetirement', 'Confirmar baja')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Configuración contable de la baja ── */}
      {showConfig && (
        <DisposalConfigModal accounts={accounts} pushToast={pushToast} onClose={() => setShowConfig(false)} />
      )}
    </div>
  );
}

// ── Configuración contable de la baja de activos ─────────────────────────────
// Guarda en company_settings las 3 cuentas que usará la partida automática.
function DisposalConfigModal({ accounts, pushToast, onClose }) {
  const { t } = useTranslation();
  const [sel, setSel] = useState({ asset: '', depr: '', loss: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async (key) => getSetting(key).then(r => r?.settingValue || '').catch(() => '');
    Promise.all([load(DISPOSAL_KEYS.asset), load(DISPOSAL_KEYS.depr), load(DISPOSAL_KEYS.loss)])
      .then(([asset, depr, loss]) => setSel({ asset, depr, loss }))
      .finally(() => setLoading(false));
  }, []);

  const valid = sel.asset && sel.depr && sel.loss;

  const save = async () => {
    setSaving(true);
    try {
      await Promise.all([
        putSetting(DISPOSAL_KEYS.asset, { settingValue: String(sel.asset), category: 'accounting' }),
        putSetting(DISPOSAL_KEYS.depr,  { settingValue: String(sel.depr),  category: 'accounting' }),
        putSetting(DISPOSAL_KEYS.loss,  { settingValue: String(sel.loss),  category: 'accounting' }),
      ]);
      pushToast && pushToast(t('fixedassets.configuracionContableGuardada', 'Configuración contable guardada'), 'success');
      onClose();
    } catch (err) {
      pushToast && pushToast(t('fixedassets.noSePudoGuardar', 'No se pudo guardar:') + ' ' + err.message, 'danger');
    } finally { setSaving(false); }
  };

  const AccountSelect = ({ label, value, onChange }) => (
    <div className="field" style={{ marginBottom: 12 }}>
      <label className="field-label">{label}</label>
      <Autocomplete value={value} onChange={(id) => onChange(id == null ? '' : String(id))}
        options={accounts.filter((ac) => !estaSuspendida(ac) || String(ac.id) === value).map((ac) => ({ id: ac.id,
          name: `${ac.code} · ${ac.name}${estaSuspendida(ac) ? ` (${t('accounting.suspended', 'Suspendida')})` : ''}` }))}
        placeholder={t('common.selectDots', 'Seleccionar…')}
        emptyText={t('accounting.noAccounts', 'Sin cuentas')}
        aria-label={t('accounting.account', 'Cuenta')} />
    </div>
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('fixedassets.accountConfigTitle', 'Configuración contable — baja de activos')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>
            {t('fixedassets.configIntro', 'Estas cuentas se usan para generar automáticamente la partida contable al dar de baja un activo.')}
          </div>
          {loading ? (
            <div className="empty" style={{ padding: 20 }}>{t('common.loading', 'Cargando…')}</div>
          ) : (
            <>
              <AccountSelect label={t('fixedassets.assetAccount', 'Activo fijo — costo (crédito)')} value={sel.asset} onChange={v => setSel(s => ({ ...s, asset: v }))} />
              <AccountSelect label={t('fixedassets.accDepr', 'Depreciación acumulada (débito)')} value={sel.depr} onChange={v => setSel(s => ({ ...s, depr: v }))} />
              <span className="cfg-hint fa-same-account">{t('fixedassets.sameAccount', 'Que sea la misma donde entra la depreciación de cada mes (Contabilidad → Partidas automáticas).')}</span>
              <AccountSelect label={t('fixedassets.lossAccount', 'Pérdida en baja de activos (débito)')} value={sel.loss} onChange={v => setSel(s => ({ ...s, loss: v }))} />
            </>
          )}
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid || saving} onClick={save}>{t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}
