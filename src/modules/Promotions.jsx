// Stackline — Promotions / Motor de Promociones
import React, { useState, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import PromoProductPicker from '../components/PromoProductPicker.jsx';
import { usePromotions } from '../hooks/useMarketing.js';
import { useBranches } from '../hooks/useMasters.js';
import { useCategories } from '../hooks/useCatalog.js';
import { categoriasEnArbol } from '../lib/categorias.js';
import { createPromotion, updatePromotion } from '../api/marketing.js';
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { usosDelMes, variacion } from '../lib/indicadores.js';
import { TODOS_LOS_DIAS, aFormulario, aGuardar, faltaEnPromocion, soloPorProducto } from '../lib/promociones.js';
import { pctTexto } from '../lib/margen.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q   = (n) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const Qs  = (n) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 0,  maximumFractionDigits: 0  })}`;
const pct = (n) => `${n}%`;

// ── Tipos de promoción ─────────────────────────────────────────────────────
const PROMO_TYPES = [
  { id: 'pct_desc',   get label() { return i18n.t('promotions.descuento', '% Descuento'); },             icon: 'tag',      get desc() { return i18n.t('promotions.porcentajeSobreElPrecioOriginal', 'Porcentaje sobre el precio original'); } },
  { id: 'monto_fijo', get label() { return i18n.t('promotions.fixedDiscountLabel', 'Descuento fijo (Q)'); },       icon: 'cash',     get desc() { return i18n.t('promotions.montoFijoEnQuetzales', 'Monto fijo en quetzales'); } },
  { id: 'nxm',        get label() { return i18n.t('promotions.nxm2x13x2', 'NxM (2x1, 3x2…)'); },         icon: 'box',      get desc() { return i18n.t('promotions.nxmDescription', 'Lleva N unidades, paga M'); } },
  { id: 'precio_esp', get label() { return i18n.t('promotions.precioEspecial', 'Precio especial'); },          icon: 'tag',      get desc() { return i18n.t('promotions.precioFijoParaElProducto', 'Precio fijo para el producto'); } },
  { id: 'combo',      label: 'Combo / Bundle',           icon: 'receipt',  get desc() { return i18n.t('promotions.descuentoAlComprarProductosJuntos', 'Descuento al comprar productos juntos'); } },
  { id: 'min_compra', get label() { return i18n.t('promotions.porMontoMinimo', 'Por monto mínimo'); },         icon: 'chart',    get desc() { return i18n.t('promotions.descuentoSiElTicketSuperaX', 'Descuento si el ticket supera X quetzales'); } },
];

const TYPE_MAP = Object.fromEntries(PROMO_TYPES.map(t => [t.id, t]));

// ── Condiciones aplicables ─────────────────────────────────────────────────
/** En qué pestaña queda según cómo está hoy. */
const TAB_DE = { active: 'activas', paused: 'activas', scheduled: 'programadas', expired: 'historial' };
const DIAS_SEMANA = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
/** Nombre corto del día (0 = lunes) en el idioma activo. */
const nombreDia = (d) => i18n.t(`agenda.weekdaysShort.${d + 1}`, DIAS_SEMANA[d]);
const CLIENT_TYPES = ['Todos', 'Consumidor final', 'Minorista', 'Mayorista', 'Exento'];
/** El tipo de cliente y la sucursal se guardan como texto; aquí solo cambia cómo se muestran. */
const CLAVE_VALOR = {
  'Todos': 'common.all', 'Todas': 'promotions.allBranches', 'Consumidor final': 'promotions.typeFinal',
  'Minorista': 'promotions.typeRetail', 'Mayorista': 'promotions.typeWholesale', 'Exento': 'promotions.typeExempt',
};
const nombreValor = (v) => (CLAVE_VALOR[v] ? i18n.t(CLAVE_VALOR[v], v) : v);

// Datos reales del backend vía usePromotions. Helpers de fecha para el wizard.
const TODAY = new Date();
const fmtDate = (d) => fechaISO(d);
const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate()+n); return r; };

const STATUS_CFG = {
  active:    { get label() { return i18n.t('promotions.activa', 'Activa'); },     pill:'success' },
  scheduled: { get label() { return i18n.t('promotions.programada', 'Programada'); }, pill:'info' },
  paused:    { get label() { return i18n.t('promotions.pausada', 'Pausada'); },    pill:'warning' },
  expired:   { get label() { return i18n.t('promotions.expirada', 'Expirada'); },   pill:'neutral' },
};

function PromoTypeBadge({ type }) {
  const t = TYPE_MAP[type];
  if (!t) return null;
  return (
    <span className="badge-m3" style={{gap:4}}>
      <Icon name={t.icon} size={10}/>{t.label}
    </span>
  );
}

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] || STATUS_CFG.expired;
  return (
    <StatusBadge tone={cfg.pill}>{cfg.label}</StatusBadge>
  );
}

// ── Nuevo promo — estado inicial del formulario ───────────────────────────
const VIGENCIA_NUEVA = {
  dias:TODOS_LOS_DIAS, horaInicio:'', horaFin:'', dateStart: fmtDate(TODAY), dateEnd: fmtDate(addDays(TODAY,30)),
};
const NEW_DEFAULTS = {
  name:'', type:'pct_desc', value:'', status:'active',
  category:'', product:'', productos:[], clientType:'Todos', branches:'Todas',
  minCompra:'', nxm_n:'2', nxm_m:'1', desc:'', ...VIGENCIA_NUEVA,
};

// ══════════════════════════════════════════════════════════════════════════════
export default function Promotions({ pushToast }) {
  const { t } = useTranslation();
  const { items: PROMOS, reload } = usePromotions();
  // Se guardan por nombre, que es como las compara el motor de promociones.
  const { items: branches } = useBranches();
  const categorias = categoriasEnArbol(useCategories());
  const [tab,      setTab]      = useState('activas');
  const [selPromo, setSelPromo] = useState(null);
  const [showNew,  setShowNew]  = useState(false);
  const [search,   setSearch]   = useState('');
  const [form,     setForm]     = useState(NEW_DEFAULTS);
  const [step,     setStep]     = useState(1); // wizard step
  const [editando, setEditando] = useState(null); // la promoción que se edita; null si es nueva

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));
  // El producto manda sobre la categoría: elegir uno quita la otra, para que se vea a qué aplica.
  const elegirProductos = (nombres) => setForm((f) => (f.type === 'combo'
    ? { ...f, productos: nombres }
    : { ...f, product: nombres[0] ?? '', category: nombres.length ? '' : f.category }));
  const abrirNueva = () => { setShowNew(true); setStep(1); };
  const abrirEdicion = (promo) => { setSelPromo(null); setEditando(promo); setForm(aFormulario(promo)); abrirNueva(); };
  const cerrarForm = () => {
    setShowNew(false); setStep(1);
    if (editando) { setEditando(null); setForm(NEW_DEFAULTS); }
  };
  const toggleDia = (d) => setF('dias', form.dias.includes(d)
    ? form.dias.filter(x => x !== d) : [...form.dias, d]);

  const activePromos    = PROMOS.filter(p => p.status === 'active');
  const scheduledPromos = PROMOS.filter(p => p.status === 'scheduled');
  const pausedPromos    = PROMOS.filter(p => p.status === 'paused');
  const expiredPromos   = PROMOS.filter(p => p.status === 'expired');

  const summary = useMemo(() => ({
    active:   activePromos.length,
    totalUses:    PROMOS.reduce((s,p) => s + p.uses, 0),
    totalSavings: PROMOS.reduce((s,p) => s + p.savings, 0),
    avgSaving:    PROMOS.filter(p=>p.uses>0).reduce((s,p)=>s+p.savings/p.uses,0) / Math.max(1, PROMOS.filter(p=>p.uses>0).length),
  }), [PROMOS]);
  const usosMes = usosDelMes(PROMOS);
  const varUsos = usosMes && variacion(usosMes.mes, usosMes.anterior);

  const tabPromos = {
    activas:    [...activePromos, ...pausedPromos],
    programadas:scheduledPromos,
    historial:  expiredPromos,
    efectividad:PROMOS.filter(p => p.uses > 0),
  }[tab] ?? activePromos;

  const filtered = tabPromos.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.id.toLowerCase().includes(search.toLowerCase())
  );

  const promoColumns = [
    { key: 'id', header: 'ID', card: 'hide', hideOnTablet: true, render: (p) => <span className="sku">{p.id}</span> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, card: 'title', render: (p) => <span className="nm" style={{ whiteSpace: 'normal', display: 'block', maxWidth: 220 }}>{p.name}</span> },
    { key: 'type', header: t('common.type', 'Tipo'), render: (p) => <PromoTypeBadge type={p.type} /> },
    { key: 'appliesTo', header: t('promotions.appliesTo', 'Aplica a'), hideOnTablet: true, render: (p) => (
      <div className="promo-scope">
        {p.category && <span className="badge-m3" style={{ marginRight: 4 }}>{p.category}</span>}
        {p.product && <span style={{ color: 'var(--muted)' }}>{p.product}</span>}
        {!p.category && !p.product && <span className="muted">{t('promotions.entireCart', 'Todo el carrito')}</span>}
      </div>
    ) },
    { key: 'conditions', header: t('promotions.conditions', 'Condiciones'), hideOnTablet: true, card: 'hide', render: (p) => (
      <div className="sku">
        <div>{p.clientType !== 'Todos' ? nombreValor(p.clientType) : t('promotions.allClients', 'Todos los clientes')}</div>
        <div>{nombreValor(p.branches)}</div>
        {p.minCompra > 0 && <div>{t('promotions.min', 'Min.')} {Q(p.minCompra)}</div>}
        {p.horaInicio && <div>{p.horaInicio}–{p.horaFin}</div>}
      </div>
    ) },
    { key: 'validity', header: t('promotions.validity', 'Vigencia'), render: (p) => (
      <div className="sku"><div>{p.dateStart}</div><div style={{ color: 'var(--muted)' }}>→ {p.dateEnd}</div></div>
    ) },
    { key: 'uses', header: t('promotions.uses', 'Usos'), align: 'right', sortable: true, hideOnTablet: true, render: (p) => p.uses.toLocaleString('es-GT') },
    { key: 'savings', header: t('promotions.savingsGenerated', 'Ahorro generado'), align: 'right', sortable: true, card: 'amount', sortValue: (p) => p.savings, render: (p) => <span className="num" style={{ color: 'var(--success)' }}>{p.savings > 0 ? Q(p.savings) : '—'}</span> },
    { key: 'status', header: t('common.status', 'Estado'), card: 'badge', render: (p) => <StatusPill status={p.status} /> },
  ];

  // Lo de la pestaña abierta: la lista con el buscador aplicado, o la efectividad.
  const condiciones = (p) => [
    p.clientType !== 'Todos' ? nombreValor(p.clientType) : t('promotions.allClients', 'Todos los clientes'), nombreValor(p.branches),
    p.minCompra > 0 && `${t('promotions.min', 'Min.')} ${Q(p.minCompra)}`, p.horaInicio && `${p.horaInicio}–${p.horaFin}`,
  ].filter(Boolean).join(' · ');
  const bloquesLista = () => [{
    titulo: t('promotions.title', 'Promociones'), moneda: [8],
    cabeceras: ['ID', t('common.name', 'Nombre'), t('common.type', 'Tipo'), t('promotions.appliesTo', 'Aplica a'), t('promotions.conditions', 'Condiciones'),
      t('exportar.desde', 'Desde'), t('exportar.hasta', 'Hasta'), t('promotions.uses', 'Usos'), t('promotions.savingsGenerated', 'Ahorro generado'), t('common.status', 'Estado')],
    filas: filtered.map((p) => [p.id, p.name, TYPE_MAP[p.type]?.label ?? p.type,
      [p.category, p.product].filter(Boolean).join(' · ') || t('promotions.entireCart', 'Todo el carrito'), condiciones(p),
      p.dateStart, p.dateEnd, p.uses, p.savings, (STATUS_CFG[p.status] || STATUS_CFG.expired).label]),
  }];
  const bloquesEfectividad = () => {
    const conUso = PROMOS.filter((p) => p.uses > 0).sort((a, b) => b.savings - a.savings);
    const usos = t('promotions.uses', 'Usos');
    const ahorro = t('promotions.totalSavings', 'Ahorro total');
    return [
      { titulo: t('promotions.rankingBySavings', 'Ranking por ahorro generado'), moneda: [4, 5],
        cabeceras: ['#', t('promotions.promotionCol', 'Promoción'), t('common.type', 'Tipo'), usos, ahorro, t('promotions.savingsPerUse', 'Ahorro/uso')],
        filas: conUso.map((p, i) => [i + 1, p.name, TYPE_MAP[p.type]?.label ?? p.type, p.uses, p.savings, p.savings / p.uses]) },
      { titulo: t('promotions.usesByPromoType', 'Usos por tipo de promo'), moneda: [2], cabeceras: [t('common.type', 'Tipo'), usos, ahorro],
        filas: PROMO_TYPES.map((tipo) => [tipo, conUso.filter((p) => p.type === tipo.id)]).filter(([, ps]) => ps.length)
          .map(([tipo, ps]) => [tipo.label, ps.reduce((s, p) => s + p.uses, 0), ps.reduce((s, p) => s + p.savings, 0)]) },
    ];
  };
  const PESTANAS = [
    { id: 'activas',     label: t('promotions.activeAndPaused', 'Activas y pausadas'), n: activePromos.length + pausedPromos.length },
    { id: 'programadas', label: t('promotions.scheduledTab', 'Programadas'), n: scheduledPromos.length },
    { id: 'historial',   label: t('promotions.history', 'Historial'), n: expiredPromos.length },
    { id: 'efectividad', label: t('promotions.effectiveness', 'Efectividad') },
  ];

  /** Dice qué falta y lleva al paso donde se corrige; true si no falta nada. */
  const completa = (paso) => {
    const falta = faltaEnPromocion(form, paso);
    if (!falta) return true;
    setStep(falta.paso);
    pushToast?.(t(...falta.mensaje), 'danger');
    return false;
  };

  const handleSave = async () => {
    if (!completa()) return;
    try {
      const guardada = editando ? await updatePromotion(editando.backendId, aGuardar(form)) : await createPromotion(aGuardar(form));
      pushToast && pushToast(editando
        ? t('promotions.updated', 'Promoción "{{name}}" actualizada', { name: form.name })
        : t('promotions.promocionCreada', 'Promoción "{{name}}" creada', { name: form.name }), 'success');
      setShowNew(false);
      setEditando(null);
      setForm(NEW_DEFAULTS);
      setStep(1);
      // Se queda a la vista: una que empieza la otra semana va a «Programadas».
      setTab(TAB_DE[guardada?.status] ?? tab);
      reload();
    } catch (err) {
      pushToast && pushToast((editando
        ? t('promotions.noSePudoActualizarLaPromocion', 'No se pudo actualizar la promoción:')
        : t('promotions.noSePudoCrearLaPromocion', 'No se pudo crear la promoción:')) + ' ' + err.message, 'danger');
    }
  };

  const handleToggle = async (promo) => {
    const nextStatus = promo.status === 'paused' ? 'active' : 'paused';
    try {
      await updatePromotion(promo.backendId, aGuardar({ ...aFormulario(promo), status: nextStatus }));
      pushToast && pushToast(nextStatus === 'active'
        ? t('promotions.activated', 'Promoción activada')
        : t('promotions.pausedDone', 'Promoción pausada'), 'success');
      setSelPromo(null);
      reload();
    } catch (err) { pushToast && pushToast(t('promotions.noSePudoActualizarLaPromocion', 'No se pudo actualizar la promoción:') + ' ' + err.message, 'danger'); }
  };

  useTourScreen({
    busy: Boolean(showNew || selPromo),
    creando: showNew,
    conDescuento: !faltaEnPromocion(form, 1),
    viendo: Boolean(selPromo),
    nuevaPromo: abrirNueva,
    cancelarPromo: cerrarForm,
    irAlPaso: setStep,
    ponerDescuento: () => setForm((f) => ({
      ...f, type: 'pct_desc', value: f.type === 'pct_desc' && f.value > 0 && f.value <= 100 ? f.value : '15',
      name: f.name.trim() ? f.name : t('tour.promotions.sampleNew', 'Semana de aniversario'),
    })),
    conAlcance: !faltaEnPromocion(form, 2),
    ponerAlcance: () => setForm((f) => {
      const uno = t('tour.sample.coffee', 'Café molido');
      if (f.type === 'combo') return { ...f, productos: [uno, t('tour.sample.water', 'Agua pura')] };
      return f.type === 'precio_esp' ? { ...f, product: uno } : { ...f, category: categorias[0]?.name ?? '' };
    }),
    conVigencia: !faltaEnPromocion(form, 3),
    ponerVigencia: () => setForm((f) => ({ ...f, ...VIGENCIA_NUEVA })),
    crearPromo: handleSave,
    verPestana: (cual) => { setSearch(''); setTab(cual); },
    abrirPromo: () => { if (tabPromos[0]) setSelPromo(tabPromos[0]); },
    cerrarPromo: () => setSelPromo(null),
    pausarPromo: () => { if (selPromo) handleToggle(selPromo); },
  });

  const porGuardar = aGuardar(form);
  const etiquetaProducto = {
    combo: t('promotions.comboProducts', 'Productos del combo'),
    precio_esp: t('common.product', 'Producto'),
  }[form.type] ?? t('promotions.specificProduct', 'Producto específico (opcional)');

  return (
    <div className="page">
      {/* Header */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('promotions.title', 'Promociones')}</h1>
          <div className="page-subtitle">
            {t('promotions.subtitle', 'Motor de reglas · Descuentos · 2×1 · Combos · Por tipo de cliente · Vigencia automática')}
          </div>
        </div>
        <div className="page-head-actions">
          <ExportMenu nombre={`promociones-${tab}-${hoyISO()}`} titulo={t('promotions.title', 'Promociones')}
            filtros={[[t('exportar.vista', 'Vista'), PESTANAS.find((p) => p.id === tab)?.label]]}
            bloques={tab === 'efectividad' ? bloquesEfectividad : bloquesLista} pushToast={pushToast} />
          <Button icon="plus" variant="accent" data-tour="promo-new" onClick={abrirNueva}>{t('promotions.newPromo', 'Nueva promoción')}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" data-tour="promo-figures" style={{gridTemplateColumns:'repeat(4,1fr)', marginBottom:16}}>
        <StatCard
          icon="tag" tone="pri"
          label={t('promotions.activePromos', 'Promociones activas')}
          valueColor={'var(--success)'}
          value={summary.active}
          foot={<>{scheduledPromos.length} {t('promotions.scheduled', 'programadas')}</>}
        />
        <StatCard
          icon="receipt" tone="ter"
          label={t('promotions.totalUsesMonth', 'Usos totales (mes)')}
          value={usosMes ? usosMes.mes.toLocaleString('es-GT') : '—'}
          trend={varUsos == null ? null : { dir: varUsos >= 0 ? 'up' : 'down', label: <>{varUsos > 0 ? '+' : ''}{pctTexto(varUsos)} {t('promotions.vsSameDaysPrevMonth', 'vs. los mismos días del mes anterior')}</> }}
          foot={varUsos == null ? t('promotions.usesAllTime', '{{n}} en total', { n: summary.totalUses.toLocaleString('es-GT') }) : null}
        />
        <StatCard
          icon="cash" tone="sec"
          label={t('promotions.totalClientSavings', 'Ahorro total clientes')}
          value={Q(summary.totalSavings)}
          foot={t('promotions.discountsApplied', 'Descuentos aplicados')}
        />
        <StatCard
          icon="chart" tone="err"
          label={t('promotions.avgSavingPerUse', 'Ahorro promedio/uso')}
          value={Q(summary.avgSaving)}
          foot={t('promotions.perPromoTicket', 'Por ticket con promo')}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        {PESTANAS.map(tab_item => (
          <button key={tab_item.id} className={`tab ${tab===tab_item.id?'active':''}`}
            onClick={() => setTab(tab_item.id)}>{tab_item.label}{tab_item.n != null ? ` (${tab_item.n})` : ''}
          </button>
        ))}
        <SlideIndicator />
      </div>

      {/* Buscador */}
      <div className="toolbar">
        <div className="search-wrap filterbar-grow">
          <Icon name="search" size={13} className="icon"/>
          <input className="search-input" placeholder={t('promotions.searchPlaceholder', 'Buscar promoción…')}
            value={search} onChange={e => setSearch(e.target.value)}/>
        </div>
        <span className="muted" style={{fontSize:11, marginLeft:'auto'}}>{filtered.length} {t('promotions.records', 'registros')}</span>
      </div>

      {/* ── TAB: LISTA ── */}
      {tab !== 'efectividad' && (
        <DataTable
          data-tour="promo-list"
          rowKey={(p) => p.id}
          columns={promoColumns}
          rows={filtered}
          density="compact"
          pageSize={12}
          onRowClick={(p) => setSelPromo(p)}
          onView={(p) => setSelPromo(p)}
          empty={t('promotions.noPromosInCategory', 'Sin promociones en esta categoría')}
        />
      )}

      {/* ── TAB: EFECTIVIDAD ── */}
      {tab === 'efectividad' && (
        <>
          <div className="grid-2 mt-12" style={{gridTemplateColumns:'2fr 1fr', gap:16}}>
            {/* Ranking */}
            <div className="card" data-tour="promo-ranking">
              <div className="card-head">
                <h3>{t('promotions.rankingBySavings', 'Ranking por ahorro generado')}</h3>
                <span className="meta">{t('promotions.allTime', 'Desde siempre')}</span>
              </div>
              <div className="card-body flush">
                <table className="mtable tbl-stack">
                  <thead>
                    <tr>
                      <th>#</th><th>{t('promotions.promotionCol', 'Promoción')}</th><th>{t('common.type', 'Tipo')}</th>
                      <th className="r">{t('promotions.uses', 'Usos')}</th>
                      <th className="r">{t('promotions.totalSavings', 'Ahorro total')}</th>
                      <th className="r">{t('promotions.savingsPerUse', 'Ahorro/uso')}</th>
                      <th>{t('promotions.effectivenessCol', 'Efectividad')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...PROMOS].filter(p=>p.uses>0)
                      .sort((a,b)=>b.savings-a.savings)
                      .map((p,i) => {
                        const maxSav = Math.max(...PROMOS.map(x=>x.savings));
                        const barW = Math.round((p.savings/maxSav)*100);
                        return (
                          <tr key={p.id}>
                            <td><span className="sku">{String(i+1).padStart(2,'0')}</span></td>
                            <td><span className="nm" style={{whiteSpace:'normal', display:'block', maxWidth:200}}>{p.name}</span></td>
                            <td><PromoTypeBadge type={p.type}/></td>
                            <td className="r num">{p.uses}</td>
                            <td className="r num" style={{ color:'var(--success)', fontWeight:500 }}>{Q(p.savings)}</td>
                            <td className="r num">{Q(p.savings/p.uses)}</td>
                            <td style={{minWidth:120}}>
                              <div className="prog" style={{width:90}}><i style={{width:`${barW}%`}}/></div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Por tipo */}
            <div className="card">
              <div className="card-head"><h3>{t('promotions.usesByPromoType', 'Usos por tipo de promo')}</h3></div>
              <div className="card-body">
                {PROMO_TYPES.map(t_item => {
                  const ps = PROMOS.filter(p => p.type === t_item.id && p.uses > 0);
                  if (!ps.length) return null;
                  const totalUses = ps.reduce((s,p)=>s+p.uses,0);
                  const totalSav  = ps.reduce((s,p)=>s+p.savings,0);
                  const maxU = Math.max(...PROMO_TYPES.map(tt =>
                    PROMOS.filter(p=>p.type===tt.id).reduce((s,p)=>s+p.uses,0)));
                  const barW = Math.round((totalUses/Math.max(maxU,1))*100);
                  return (
                    <div key={t_item.id} style={{marginBottom:14}}>
                      <div className="row" style={{justifyContent:'space-between', marginBottom:4, fontSize:12}}>
                        <span style={{fontWeight:500}}>
                          <Icon name={t_item.icon} size={11} style={{marginRight:5, color:'var(--muted)'}}/>
                          {t_item.label}
                        </span>
                        <span className="mono">{totalUses} {t('promotions.usesUnit', 'usos')} · {Q(totalSav)}</span>
                      </div>
                      <div className="bar"><div style={{width:`${barW}%`}}/></div>
                    </div>
                  );
                }).filter(Boolean)}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── DRAWER: Detalle promoción ── */}
      {selPromo && (
        <>
          <div className="drawer-overlay" onClick={() => setSelPromo(null)}/>
          <div className="drawer" style={{width:520}}>
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{selPromo.name}</div>
                <div className="muted" style={{fontSize:11, marginTop:2}}>{selPromo.id}</div>
              </div>
              <button className="icon-btn" onClick={() => setSelPromo(null)}><Icon name="x"/></button>
            </div>
            <div className="drawer-body">
              <div className="row" style={{gap:8, marginBottom:16}}>
                <StatusPill status={selPromo.status}/>
                <PromoTypeBadge type={selPromo.type}/>
              </div>

              <p style={{fontSize: 14, color:'var(--text-2)', margin:'0 0 20px'}}>{selPromo.desc}</p>

              {/* Valor de la promoción */}
              <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('promotions.promoValue', 'Valor de la promoción')}</div>
              <div className="card" style={{marginBottom:20}}>
                <div className="card-body" style={{padding:'12px 14px'}}>
                  {selPromo.type === 'pct_desc'   && <div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{pct(selPromo.value)} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.discount', 'de descuento')}</span></div>}
                  {selPromo.type === 'monto_fijo'  && <div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{Q(selPromo.value)} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.fixedDiscount', 'de descuento fijo')}</span></div>}
                  {selPromo.type === 'nxm'         && <div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{selPromo.nxm_n}×{selPromo.nxm_m} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.nxmSummary', 'lleva {{n}}, paga {{m}}', { n: selPromo.nxm_n, m: selPromo.nxm_m })}</span></div>}
                  {selPromo.type === 'precio_esp'  && <div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{Q(selPromo.value)} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.specialPrice', 'precio especial')}</span></div>}
                  {selPromo.type === 'combo'       && <div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{pct(selPromo.value)} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.inCombo', 'en combo')}</span></div>}
                  {selPromo.type === 'min_compra'  && <div><div style={{fontSize:28, fontWeight: 400, color:'var(--accent)'}}>{Q(selPromo.value)} <span style={{fontSize:14, fontWeight:400, color:'var(--muted)'}}>{t('promotions.discount', 'de descuento')}</span></div><div style={{fontSize:12, color:'var(--muted)', marginTop:4}}>{t('promotions.whenExceeding', 'al superar')} {Q(selPromo.minCompra)} {t('promotions.inTicket', 'en el ticket')}</div></div>}
                </div>
              </div>

              {/* Condiciones */}
              <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('promotions.conditions', 'Condiciones')}</div>
              <div className="detail-grid" style={{marginBottom:20}}>
                {[
                  [t('promotions.appliesTo', 'Aplica a'),       selPromo.product || selPromo.category || t('promotions.entireCart', 'Todo el carrito')],
                  [t('promotions.clientType', 'Tipo de cliente'),nombreValor(selPromo.clientType)],
                  [t('promotions.branches', 'Sucursales'),     nombreValor(selPromo.branches)],
                  [t('promotions.validDays', 'Días válidos'),   selPromo.dias.map(nombreDia).join(', ')],
                  [t('promotions.schedule', 'Horario'),        selPromo.horaInicio ? `${selPromo.horaInicio} – ${selPromo.horaFin}` : t('promotions.allDay', 'Todo el día')],
                  [t('promotions.validity', 'Vigencia'),       `${selPromo.dateStart} → ${selPromo.dateEnd}`],
                ].map(([l,v]) => (
                  <div className="detail-row" key={l}>
                    <span className="detail-label">{l}</span>
                    <span style={{fontSize:12, textAlign:'right'}}>{v}</span>
                  </div>
                ))}
              </div>

              {/* Métricas */}
              {selPromo.uses > 0 && (
                <>
                  <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8}}>{t('promotions.performance', 'Rendimiento')}</div>
                  <div className="stat-grid" style={{gridTemplateColumns:'1fr 1fr', gap:8}}>
                    <StatCard icon="receipt"
                      tone="pri"
                      label={t('promotions.totalUses', 'Usos totales')}
                      value={selPromo.uses}
                    />
                    <StatCard icon="cash"
                      tone="ter"
                      label={t('promotions.savingsGenerated', 'Ahorro generado')}
                      valueColor={'var(--success)'}
                      value={Q(selPromo.savings)}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="drawer-foot">
              <Button variant="ghost" onClick={() => setSelPromo(null)}>{t('common.close', 'Cerrar')}</Button>
              {selPromo.status !== 'expired' && (
                <Button data-tour="promo-pause" onClick={() => handleToggle(selPromo)}>
                  <Icon name={selPromo.status==='paused'?'check':'alert'} size={12}/>
                  {selPromo.status === 'paused' ? t('promotions.activate', 'Activar') : t('promotions.pause', 'Pausar')}
                </Button>
              )}
              <Button icon="edit" variant="accent" onClick={() => abrirEdicion(selPromo)}>{t('common.edit', 'Editar')}</Button>
            </div>
          </div>
        </>
      )}

      {/* ── MODAL: Nueva promoción o editar una (wizard 3 pasos) ── */}
      {showNew && (
        <div className="modal-overlay" onClick={cerrarForm}>
          <div className="modal" style={{width:580}} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editando ? t('promotions.editPromo', 'Editar promoción') : t('promotions.newPromo', 'Nueva promoción')}</h3>
              <div className="row gap-6">
                {[1,2,3].map(s => (
                  <span key={s} style={{
                    width:22, height:22, borderRadius:'50%', fontSize:11, fontWeight: 500,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    background: step === s ? 'var(--accent)' : step > s ? 'var(--success)' : 'var(--surface-3)',
                    color: step >= s ? 'var(--md-sys-color-on-primary)' : 'var(--muted)',
                  }}>{step > s ? '✓' : s}</span>
                ))}
                <button className="icon-btn" onClick={cerrarForm}>
                  <Icon name="x"/>
                </button>
              </div>
            </div>

            <div className="modal-body" data-tour="promo-form">
              {/* Paso 1: Tipo y valor */}
              {step === 1 && (
                <>
                  <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:12}}>{t('promotions.step1Title', 'Paso 1 — Tipo y valor de la promoción')}</div>
                  <div className="form-grid">
                    <div className="field span-2">
                      <label className="field-label">{t('promotions.promoName', 'Nombre de la promoción')}</label>
                      <input className="field-input" placeholder={t('promotions.promoNamePlaceholder', 'Ej. Descuento fin de semana en abarrotes')}
                        value={form.name} onChange={e => setF('name', e.target.value)}/>
                    </div>
                  </div>
                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, margin:'16px 0'}}>
                    {PROMO_TYPES.map(t_item => (
                      <button key={t_item.id} type="button"
                        onClick={() => setF('type', t_item.id)}
                        style={{
                          padding:'12px', border: form.type===t_item.id ? '2px solid var(--accent)' : '1px solid var(--border)',
                          background: form.type===t_item.id ? 'var(--accent-soft)' : 'var(--surface)',
                          borderRadius:'var(--r-md)', cursor:'pointer', textAlign:'left',
                          color: form.type===t_item.id ? 'var(--accent-ink)' : 'var(--text)',
                        }}>
                        <div style={{display:'flex', alignItems:'center', gap:7, fontWeight: 500, fontSize:12, marginBottom:3}}>
                          <Icon name={t_item.icon} size={13}/>{t_item.label}
                        </div>
                        <div style={{fontSize:11, color:'var(--muted)'}}>{t_item.desc}</div>
                      </button>
                    ))}
                  </div>

                  {/* Valor según tipo */}
                  <div className="form-grid">
                    {form.type === 'pct_desc' && (
                      <div className="field">
                        <label className="field-label">{t('promotions.discountPct', 'Porcentaje de descuento (%)')}</label>
                        <input className="field-input mono" type="number" placeholder={t('promotions.ej10', 'Ej. 10')}
                          value={form.value} onChange={e => setF('value', e.target.value)}/>
                      </div>
                    )}
                    {form.type === 'monto_fijo' && (
                      <div className="field">
                        <label className="field-label">{t('promotions.discountAmount', 'Monto de descuento (Q)')}</label>
                        <input className="field-input mono" type="number" placeholder={t('promotions.ej2500', 'Ej. 25.00')}
                          value={form.value} onChange={e => setF('value', e.target.value)}/>
                      </div>
                    )}
                    {form.type === 'nxm' && (
                      <>
                        <div className="field">
                          <label className="field-label">{t('promotions.nxmTakes', 'Lleva (unidades)')}</label>
                          <input className="field-input mono" type="number" placeholder="2"
                            value={form.nxm_n} onChange={e => setF('nxm_n', e.target.value)}/>
                        </div>
                        <div className="field">
                          <label className="field-label">{t('promotions.nxmPays', 'Paga (unidades)')}</label>
                          <input className="field-input mono" type="number" placeholder="1"
                            value={form.nxm_m} onChange={e => setF('nxm_m', e.target.value)}/>
                        </div>
                      </>
                    )}
                    {form.type === 'precio_esp' && (
                      <div className="field">
                        <label className="field-label">{t('promotions.specialPriceLabel', 'Precio especial (Q)')}</label>
                        <input className="field-input mono" type="number" placeholder={t('promotions.ej3200', 'Ej. 32.00')}
                          value={form.value} onChange={e => setF('value', e.target.value)}/>
                      </div>
                    )}
                    {form.type === 'combo' && (
                      <div className="field">
                        <label className="field-label">{t('promotions.comboDiscountPct', '% de descuento en combo')}</label>
                        <input className="field-input mono" type="number" placeholder={t('promotions.ej15', 'Ej. 15')}
                          value={form.value} onChange={e => setF('value', e.target.value)}/>
                      </div>
                    )}
                    {form.type === 'min_compra' && (
                      <>
                        <div className="field">
                          <label className="field-label">{t('promotions.minTicketAmount', 'Monto mínimo del ticket (Q)')}</label>
                          <input className="field-input mono" type="number" placeholder="500"
                            value={form.minCompra} onChange={e => setF('minCompra', e.target.value)}/>
                        </div>
                        <div className="field">
                          <label className="field-label">{t('promotions.fixedDiscountLabel', 'Descuento fijo (Q)')}</label>
                          <input className="field-input mono" type="number" placeholder="50"
                            value={form.value} onChange={e => setF('value', e.target.value)}/>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}

              {/* Paso 2: A qué aplica */}
              {step === 2 && (
                <>
                  <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:12}}>{t('promotions.step2Title', 'Paso 2 — ¿A qué aplica?')}</div>
                  <div className="form-grid">
                    {!soloPorProducto(form.type) && (
                      <div className="field">
                        <label className="field-label">{t('promotions.productCategory', 'Categoría de producto')}</label>
                        <Autocomplete value={form.category} onChange={(id) => setForm((f) => ({ ...f, category: id || '', product: id ? '' : f.product }))}
                          options={categorias.map((c) => ({ id: c.name, name: c.ruta }))}
                          placeholder={form.type === 'nxm' ? t('promotions.chooseCategory', 'Elige una categoría…') : t('promotions.allCategories', 'Todas las categorías')}
                          emptyText={t('common.noResults', 'Sin coincidencias')}
                          aria-label={t('common.category', 'Categoría')} />
                      </div>
                    )}
                    <div className={`field${form.type === 'combo' ? ' span-2' : ''}`}>
                      <label className="field-label">{etiquetaProducto}</label>
                      <PromoProductPicker multiple={form.type === 'combo'} label={etiquetaProducto} onChange={elegirProductos}
                        value={form.type === 'combo' ? form.productos : [form.product].filter(Boolean)} />
                    </div>
                    <div className="field">
                      <label className="field-label">{t('promotions.clientType', 'Tipo de cliente')}</label>
                      <Autocomplete value={form.clientType} onChange={(id) => setF('clientType', id == null ? '' : String(id))}
                        options={CLIENT_TYPES.map((c) => ({ id: c, name: nombreValor(c) }))}
                        allowClear={false} emptyText={t('promotions.sinTipos', 'Sin tipos')} aria-label={t('promotions.clientType', 'Tipo de cliente')} />
                    </div>
                    <div className="field">
                      <label className="field-label">{t('promotions.branches', 'Sucursales')}</label>
                      <Autocomplete value={form.branches} onChange={(id) => setF('branches', id == null ? '' : String(id))}
                        options={['Todas', ...branches.filter((b) => b.status === 'active').map((b) => b.name)].map((b) => ({ id: b, name: nombreValor(b) }))}
                        allowClear={false} emptyText={t('common.noBranches', 'Sin sucursales')} aria-label={t('promotions.sucursales', 'Sucursales')} />
                    </div>
                    <div className="field span-2">
                      <label className="field-label">{t('promotions.internalDesc', 'Descripción interna')}</label>
                      <input className="field-input" placeholder={t('promotions.internalDescPlaceholder', 'Descripción para el equipo…')}
                        value={form.desc} onChange={e => setF('desc', e.target.value)}/>
                    </div>
                  </div>
                </>
              )}

              {/* Paso 3: Vigencia y horario */}
              {step === 3 && (
                <>
                  <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:12}}>{t('promotions.step3Title', 'Paso 3 — Vigencia y horario')}</div>
                  <div className="form-grid">
                    <div className="field">
                      <label className="field-label">{t('promotions.startDate', 'Fecha inicio')}</label>
                      <DatePicker value={form.dateStart} onChange={(iso) => setF('dateStart', iso)}
                        aria-label={t('promotions.dateStart', 'Fecha de inicio')} />
                    </div>
                    <div className="field">
                      <label className="field-label">{t('promotions.endDate', 'Fecha fin')}</label>
                      <DatePicker value={form.dateEnd} onChange={(iso) => setF('dateEnd', iso)}
                        aria-label={t('promotions.dateEnd', 'Fecha de fin')} />
                    </div>
                    <div className="field">
                      <label className="field-label">{t('promotions.startTime', 'Hora inicio (opcional)')}</label>
                      <input className="field-input mono" type="time" value={form.horaInicio}
                        onChange={e => setF('horaInicio', e.target.value)}/>
                    </div>
                    <div className="field">
                      <label className="field-label">{t('promotions.endTime', 'Hora fin (opcional)')}</label>
                      <input className="field-input mono" type="time" value={form.horaFin}
                        onChange={e => setF('horaFin', e.target.value)}/>
                    </div>
                  </div>

                  <div style={{marginTop:16}}>
                    <div className="field-label" style={{marginBottom:8}}>{t('promotions.daysOfWeek', 'Días de la semana')}</div>
                    <div style={{display:'flex', gap:6}}>
                      {TODOS_LOS_DIAS.map((i) => (
                        <button key={i} type="button" aria-pressed={form.dias.includes(i)}
                          onClick={() => toggleDia(i)}
                          style={{
                            width:38, height:38, borderRadius:'var(--r-md)',
                            border: form.dias.includes(i) ? '2px solid var(--accent)' : '1px solid var(--border)',
                            background: form.dias.includes(i) ? 'var(--accent)' : 'var(--surface)',
                            color: form.dias.includes(i) ? 'var(--md-sys-color-on-primary)' : 'var(--text-2)',
                            cursor:'pointer', fontSize:11, fontWeight: 500,
                          }}>{nombreDia(i)}</button>
                      ))}
                    </div>
                  </div>

                  {/* Resumen */}
                  <div style={{marginTop:20, padding:'14px', background:'var(--surface-2)', borderRadius:'var(--r-md)', border:'1px solid var(--border)'}}>
                    <div style={{fontFamily:'var(--font-mono)', fontSize: 11, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8}}>{t('promotions.promoSummary', 'Resumen de la promoción')}</div>
                    <div style={{fontSize: 14, fontWeight: 500, marginBottom:6}}>{form.name || t('promotions.noName', '(Sin nombre)')}</div>
                    <div style={{display:'flex', flexWrap:'wrap', gap:6}}>
                      <PromoTypeBadge type={form.type}/>
                      {(porGuardar.product || porGuardar.category) && <span className="badge-m3">{porGuardar.product || porGuardar.category}</span>}
                      <span className="badge-m3">{nombreValor(form.clientType)}</span>
                      <span className="badge-m3">{nombreValor(form.branches)}</span>
                      <span className="badge-m3">{form.dateStart} → {form.dateEnd}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="modal-foot">
              <Button variant="ghost" onClick={cerrarForm}>{t('common.cancel', 'Cancelar')}</Button>
              {step > 1 && (
                <Button icon="chevronLeft" onClick={() => setStep(s => s - 1)}>{t('promotions.previous', 'Anterior')}
                </Button>
              )}
              {step < 3 ? (
                <Button variant="accent" onClick={() => { if (completa(step)) setStep(step + 1); }}>
                  {t('promotions.next', 'Siguiente')}<Icon name="chevronRight" size={12}/>
                </Button>
              ) : (
                <Button icon="check" variant="accent" data-tour="promo-create" onClick={handleSave}>{editando ? t('common.saveChanges', 'Guardar cambios') : t('promotions.createPromo', 'Crear promoción')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
