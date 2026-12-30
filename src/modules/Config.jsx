// Stackline — Módulo de Configuración del sistema
import React, { useState, useEffect } from 'react';
import Autocomplete from '../components/Autocomplete.jsx';
import InvoiceDesignSettings from '../components/InvoiceDesignSettings.jsx';
import { PRICE_DISPLAY_OPTIONS } from '../components/QuoteDraftEditModal.jsx';
import QuoteConditionsEditor from '../components/QuoteConditionsEditor.jsx';
import Icon from '../components/Icon.jsx';
import SideMenu from '../components/SideMenu.jsx';
import Button from '../components/Button.jsx';
import { useTranslation } from 'react-i18next';
import DefaultChargesEditor from '../components/DefaultChargesEditor.jsx';
import { parseDefaultCharges, serializeDefaultCharges, validateDefaultCharges, emptyProfit } from '../lib/defaultCharges.js';
import StockLocationsManager from '../components/StockLocationsManager.jsx';
import { testInventoryWhatsapp } from '../api/inventory.js';
import { PERM_ITEMS } from '../lib/permissions.js';
import { moduleEnabled, screenEnabled } from '../lib/modules.js';
import { AVISOS_DEFAULTS } from '../lib/notifications.js';
import { AvisosActivos, AvisosPlazos } from '../components/NotificationSettings.jsx';
import Switch from '../components/Switch.jsx';
import { useTourScreen } from '../tours/TourContext.js';
import { ALERT_TYPES, DEFAULTS as ALERT_DEFAULTS, HOURS, WEEKDAYS, parseDays, parseTypes, permissionOptions, toggleDay, toggleType } from '../lib/inventoryAlerts.js';
import { SIN_EXISTENCIA } from '../lib/existencia.js';
import { BILLETES, MONEDAS, leerValores } from '../lib/conteo.js';
import { nombreDelRegimen, opcionesDeRegimen } from '../lib/regimen.js';
import { getCompany } from '../api/org.js';
import { getInvoiceDesigns, saveInvoiceDesigns } from '../api/invoiceDesigns.js';
import { listSettings, putSetting, uploadCompanyLogo, getMailSettings, saveMailSettings, testMailSettings } from '../api/wave2.js';

// Clave en company_settings de cada campo. Lo que no esté aquí no se persiste.
// `tax.iva_rate` es la que consume TaxService en el backend.
const SETTING_KEYS = {
  // Con cuál sale en cada documento lo decide el ERP (CompanyNames).
  legalName: 'company.legal_name', tradeName: 'company.trade_name',
  nit: 'company.nit', address: 'company.address', phone: 'company.phone', email: 'company.email',
  logoUrl: 'company.logo_url', primaryColor: 'brand.primary_color', secondaryColor: 'brand.secondary_color',
  tagline: 'company.tagline',
  priceDisplay: 'quotes.price_display',
  profitBase: 'quotes.profit_base',
  // Si el precio del catálogo lleva el IVA dentro, como en la caja (lo aplica QuoteChargeService).
  pricesIncludeTax: 'quotes.prices_include_tax',
  defaultProfitPct: 'quotes.default_profit_pct',
  // JSON con la lista; el editor la maneja aparte (defaultChargeRows).
  defaultCharges: 'quotes.default_charges',
  validityDays: 'quotes.validity_days',
  roundingStep: 'quotes.rounding_step', roundingMode: 'quotes.rounding_mode',
  sizeFixedPct: 'quotes.size_fixed_pct', sizeTolerancePct: 'quotes.size_tolerance_pct',
  signatureEnabled: 'quotes.signature.enabled', signatureName: 'quotes.signature.name', signatureLabel: 'quotes.signature.label',
  // El certificador no va aquí: se registra y se asigna en la consola de Stackline.
  felSeries: 'fel.series', felResolution: 'fel.resolution',
  // Plazo para anular una venta (horas desde su emisión); vacío = sin plazo. Lo aplica SaleVoidService.
  annulMaxHours: 'fel.annul_max_hours',
  satCategory: 'fel.sat_category', establishment: 'fel.establishment',
  taxRegime: 'tax.regime', ivaRate: 'tax.iva_rate',
  ocPrefix: 'seq.oc_prefix', transferPrefix: 'seq.transfer_prefix',
  // Lotes: qué pasa al elegir a mano un lote vencido (lo aplica StockService) y
  // los días del semáforo de vencimientos de Inventario → Lotes.
  expiredPolicy: 'inventory.expired_policy',
  expiryCriticalDays: 'inventory.expiry_critical_days', expiryWarningDays: 'inventory.expiry_warning_days',
  // Resumen diario de alertas por WhatsApp (lo envía InventoryAlertNotifier por TINO).
  alertsWhatsapp: 'inventory.alerts.whatsapp.enabled', alertsHour: 'inventory.alerts.whatsapp.hour',
  alertsDays: 'inventory.alerts.whatsapp.days', alertsPermission: 'inventory.alerts.whatsapp.permission',
  alertsTypes: 'inventory.alerts.whatsapp.types',
  // Qué se le puede vender a un cliente bloqueado (lo aplica ClientCreditPolicy).
  blockedScope: 'clients.blocked_scope',
  // Campana: avisos apagados y con cuántos días salen (los lee AvisosRules en el ERP).
  notifDisabled: 'notifications.disabled', notifPayableDays: 'notifications.payable_days',
  notifQuoteDays: 'notifications.quote_days', notifRecentDays: 'notifications.recent_days',
  notifCashMin: 'notifications.cash_min_difference', notifPackageDays: 'notifications.package_days',
  notifProjectPct: 'notifications.project_pct', notifBudgetPct: 'notifications.budget_pct',
  notifReconcileDay: 'notifications.reconcile_day',
  // Recorridos guiados: si salen solos la primera vez (lo lee UserTourService). Sin guardar = activo.
  toursEnabled: 'tours.enabled',
  // Micrófono del chat de Tino (lo lee ChatColumn). Sin guardar = activo.
  voiceDictation: 'assistant.voice_dictation.enabled',
  chatAttachments: 'assistant.attachments.enabled',
  attachmentRetentionDays: 'assistant.attachments.retention_days',
  // Cómo vende la caja (lo aplican PosCreditService y SaleStockPolicy).
  posCreditEnabled: 'pos.credit_enabled', posCreditRequiresLimit: 'pos.credit_requires_limit', posStockPolicy: 'pos.stock_policy',
  // Qué billetes y monedas se cuentan al cerrar la caja (los lee lib/conteo).
  posCashBills: 'pos.cash_bills', posCashCoins: 'pos.cash_coins',
  purchaseCostIncludesTax: 'purchasing.cost_includes_tax',
  purchaseRecoverableTaxes: 'purchasing.recoverable_taxes',
};
const CATEGORY_OF = (key) => key.split('.')[0];

// Con qué arranca lo que la empresa no ha guardado. Los datos de la empresa van
// vacíos: lo que se ponga aquí se guarda como suyo al tocar «Guardar cambios».
const POR_DEFECTO = {
  legalName: '',
  tradeName: '',
  nit: '',
  address: '',
  phone: '',
  email: '',
  logoUrl: '',
  primaryColor: '#8b1e3f',
  secondaryColor: '#d47a5a',
  tagline: '',
  priceDisplay: 'detailed',
  profitBase: 'total_cost',
  pricesIncludeTax: 'false',
  defaultProfitPct: '',
  defaultCharges: '[]',
  validityDays: '15',
  roundingStep: '0',
  sizeFixedPct: '30',
  sizeTolerancePct: '25',
  roundingMode: 'down',
  signatureEnabled: 'false',
  signatureName: '',
  signatureLabel: '',
  felSeries: 'A',
  felResolution: '',
  annulMaxHours: '',
  satCategory: '',
  establishment: '',
  taxRegime: 'General',
  ivaRate: '12',   // porcentaje, no fracción
  ocPrefix: 'OC',
  transferPrefix: 'TR',
  expiredPolicy: 'block',
  expiryCriticalDays: '30',
  expiryWarningDays: '90',
  alertsWhatsapp: 'false',
  alertsHour: ALERT_DEFAULTS.hour,
  alertsDays: ALERT_DEFAULTS.days,
  alertsPermission: ALERT_DEFAULTS.permission,
  alertsTypes: ALERT_DEFAULTS.types,
  blockedScope: 'all',
  notifDisabled: '',
  notifPayableDays: AVISOS_DEFAULTS.payableDays,
  notifQuoteDays: AVISOS_DEFAULTS.quoteDays,
  notifRecentDays: AVISOS_DEFAULTS.recentDays,
  notifCashMin: AVISOS_DEFAULTS.cashMin,
  notifPackageDays: AVISOS_DEFAULTS.packageDays,
  notifProjectPct: AVISOS_DEFAULTS.projectPct,
  notifBudgetPct: AVISOS_DEFAULTS.budgetPct,
  notifReconcileDay: AVISOS_DEFAULTS.reconcileDay,
  voiceDictation: 'true',
  chatAttachments: 'true',
  attachmentRetentionDays: '7',
  posCreditEnabled: 'false',
  posCreditRequiresLimit: 'true',
  posStockPolicy: SIN_EXISTENCIA.AVISAR,
  posCashBills: BILLETES,
  posCashCoins: MONEDAS,
  purchaseCostIncludesTax: 'false',
  purchaseRecoverableTaxes: 'IVA',
};

function Section({ title, icon, children, ...resto }) {
  return (
    <div className="cfg-section" {...resto}>
      <div className="cfg-section-head">
        <Icon name={icon} size={18} />
        <span className="cfg-section-title">{title}</span>
      </div>
      <div className="form-grid">{children}</div>
    </div>
  );
}

/**
 * Campo de secreto con el ojo para mostrar y ocultar.
 *
 * El `type` alterna en vez de usar un input de texto aparte: cambiar de
 * elemento haría que el navegador perdiera el cursor y el historial de
 * deshacer a cada clic.
 */
function SecretInput({ value, onChange, placeholder, mono = false, autoComplete = 'new-password' }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  return (
    <div className="secret-field">
      <input
        className={`field-input${mono ? ' mono' : ''}`}
        type={visible ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
      />
      <button type="button" className="secret-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t('config.ocultar', 'Ocultar') : t('config.quotes.signatureOn', 'Mostrar')}
        title={visible ? t('config.ocultar', 'Ocultar') : t('config.quotes.signatureOn', 'Mostrar')}>
        <Icon name={visible ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </div>
  );
}

function Field({ label, hint, span = 1, children, ...resto }) {
  return (
    <div className={`field${span === 2 ? ' span-2' : ''}`} {...resto}>
      {label && <label className="field-label">{label}</label>}
      {children}
      {hint && <div className="cfg-hint">{hint}</div>}
    </div>
  );
}

export default function Config({ pushToast }) {
  const { t } = useTranslation();
  // Como lo arma el ERP (DocumentSequenceService).
  const ejemploDeNumero = (prefijo, defecto) => t('config.fields.prefixHint', 'Así sale: {{numero}}', { numero: `${prefijo.trim().toUpperCase().replace(/-+$/, '') || defecto}-000001` });
  const [tab, setTab] = useState('empresa');
  const [config, setConfig] = useState(POR_DEFECTO);
  // Cargos por defecto: filas del editor; se guardan como JSON en config.defaultCharges.
  const [cargosDefecto, setCargosDefecto] = useState([]);
  const [cargosErrores, setCargosErrores] = useState({});
  const [gananciaDefecto, setGananciaDefecto] = useState(emptyProfit());
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Sin lo guardado no se puede guardar: se escriben todas las claves, y las que
  // no se leyeron quedarían con el valor por defecto encima del suyo.
  const [carga, setCarga] = useState('cargando');   // 'lista' | 'error'
  const [intento, setIntento] = useState(0);
  // Con qué nombre y NIT se registró la empresa: es lo que sale si se deja vacío.
  const [registrada, setRegistrada] = useState({});
  useEffect(() => { getCompany().then((c) => setRegistrada(c || {})).catch(() => {}); }, []);

  useEffect(() => {
    let cancelled = false;
    setCarga('cargando');
    listSettings()
      .then((rows) => {
        if (cancelled) return;
        if (!Array.isArray(rows)) { setCarga('error'); return; }
        const byKey = Object.fromEntries(rows.map((r) => [r.settingKey, r.settingValue]));
        setConfig((c) => {
          const next = { ...c };
          Object.entries(SETTING_KEYS).forEach(([field, key]) => {
            if (byKey[key] != null) next[field] = byKey[key];
          });
          return next;
        });
        // La ganancia sugerida anterior (quotes.default_profit_pct) pasa a la fila de ganancia.
        const cargos = parseDefaultCharges(byKey['quotes.default_charges'], byKey['quotes.default_profit_pct'] ?? '');
        setCargosDefecto(cargos.rows);
        setGananciaDefecto(cargos.profit);
        setCarga('lista');
      })
      .catch(() => { if (!cancelled) setCarga('error'); });
    return () => { cancelled = true; };
  }, [intento]);

  // Qué se ha tocado desde que se cargó o se guardó.
  const [tocado, setTocado] = useState({});
  const tocar = (k) => setTocado((prev) => ({ ...prev, [k]: true }));
  const set = (k, v) => { setConfig((prev) => ({ ...prev, [k]: v })); tocar(k); };
  // «Enviarme una prueba» del resumen de alertas por WhatsApp.
  const [probandoWa, setProbandoWa] = useState(false);
  const probarWhatsapp = async () => {
    setProbandoWa(true);
    try {
      const r = await testInventoryWhatsapp();
      pushToast?.(r?.summary ? `${r.message} (${r.summary})` : r?.message, r?.sent ? 'success' : 'danger');
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setProbandoWa(false);
    }
  };

  // Sube el archivo elegido a S3 (URL prefirmada) y guarda la URL pública.
  // No persiste el resto de la config; el usuario aún debe 'Guardar cambios'.
  const handleLogoFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';           // permite re-elegir el mismo archivo
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      pushToast?.(t('config.branding.badFormat', 'Formato no permitido. Usa PNG, JPG, WEBP o SVG.'), 'danger');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      pushToast?.(t('config.branding.tooBig', 'El archivo supera 2 MB.'), 'danger');
      return;
    }
    setUploadingLogo(true);
    try {
      const url = await uploadCompanyLogo(file);
      set('logoUrl', url);
      pushToast?.(t('config.branding.uploaded', 'Logo subido. No olvides Guardar cambios.'), 'success');
    } catch (err) {
      pushToast?.(t('config.branding.uploadFailed', 'No se pudo subir el logo: ') + err.message, 'danger');
    } finally {
      setUploadingLogo(false);
    }
  };

  // Antes esto solo mostraba un toast de éxito sin guardar nada: se podía
  // poner el IVA al 5% y seguía facturando al 12%.
  // El correo no vive en company_settings: tiene su propia tabla y su propio
  // endpoint, porque la contraseña no puede salir en el GET que devuelve
  // todos los ajustes. Por eso también su propio estado y su propio guardado.
  const [mail, setMail] = useState({
    host: '', port: 587, username: '', password: '',
    fromEmail: '', fromName: '', security: 'starttls', enabled: false,
  });
  const [hasPassword, setHasPassword] = useState(false);
  // Copia de lo último que se guardó, para saber si la prueba aplica a lo que
  // el usuario tiene en pantalla o a otra cosa.
  const [mailGuardado, setMailGuardado] = useState(null);
  const [probando, setProbando] = useState(false);
  const [prueba, setPrueba] = useState(null);   // { ok, message }
  const setM = (k, v) => { setMail((m) => ({ ...m, [k]: v })); tocar('correo'); };

  useEffect(() => {
    let vigente = true;
    getMailSettings()
      .then((d) => {
        if (!vigente || !d) return;
        setMail({
          host: d.host || '', port: d.port ?? 587, username: d.username || '',
          password: '', fromEmail: d.fromEmail || '', fromName: d.fromName || '',
          security: d.security || 'starttls', enabled: !!d.enabled,
        });
        setHasPassword(!!d.hasPassword);
        setMailGuardado({
          host: d.host || '', port: d.port ?? 587, username: d.username || '',
          fromEmail: d.fromEmail || '', fromName: d.fromName || '',
          security: d.security || 'starttls', enabled: !!d.enabled,
        });
      })
      .catch(() => { /* sin configurar: se queda el formulario vacío */ });
    return () => { vigente = false; };
  }, []);

  // El diseño de las facturas tampoco: es por área y tiene su propio endpoint. Se lee al abrir su sección.
  const [disenos, setDisenos] = useState(null);
  const [errorDisenos, setErrorDisenos] = useState(null);
  const [guardados, setGuardados] = useState(0);   // cuántas veces se guardó: la muestra se vuelve a pedir
  const leerDisenos = async () => {
    setErrorDisenos(null);
    // Si ya hay algo en pantalla, puede tener cambios: una respuesta tardía no lo pisa.
    try { const leido = await getInvoiceDesigns(); setDisenos((d) => d || leido); } catch (err) { setErrorDisenos(err.message); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === 'facturas' && !disenos) leerDisenos(); }, [tab]);

  /**
   * Prueba la configuración GUARDADA, sin tocar nada.
   *
   * No guarda antes a propósito: probar no debería escribir. Lo que sí hace
   * es avisar cuando lo que hay en pantalla difiere de lo guardado, para que
   * el resultado no se lea como si aplicara a lo que el usuario está viendo.
   */
  // Solo los campos que el servidor usa para conectar. La contraseña cuenta
  // aparte: en blanco significa «conserva la guardada», no «cambió».
  const correoSinGuardar = !mailGuardado
    || !!mail.password
    || ['host', 'username', 'fromEmail', 'fromName', 'security'].some(
        (k) => String(mail[k] ?? '') !== String(mailGuardado[k] ?? ''))
    || Number(mail.port) !== Number(mailGuardado.port)
    || !!mail.enabled !== !!mailGuardado.enabled;

  const probarCorreo = async () => {
    setProbando(true);
    setPrueba(null);
    try {
      setPrueba(await testMailSettings());
    } catch (err) {
      setPrueba({ ok: false, message: err.message });
    } finally { setProbando(false); }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (carga !== 'lista') return;
    const erroresCargos = validateDefaultCharges(cargosDefecto, gananciaDefecto);
    setCargosErrores(erroresCargos);
    if (Object.keys(erroresCargos).length) {
      setTab('cotizaciones');
      pushToast?.(t('config.quotes.dcFix', 'Revisa los cargos por defecto marcados'), 'danger');
      return;
    }
    // La ganancia vive ahora en los cargos por defecto: la clave anterior se
    // vacía para que no reviva una ganancia que se quitó de la lista.
    const valores = { ...config, defaultCharges: serializeDefaultCharges(cargosDefecto, gananciaDefecto), defaultProfitPct: '' };
    setSaving(true);
    try {
      await Promise.all(Object.entries(SETTING_KEYS).map(([field, key]) =>
        putSetting(key, { settingValue: String(valores[field] ?? ''), category: CATEGORY_OF(key) })));
      // El correo solo si se tocó: si no se pudo leer, el formulario está vacío y
      // guardarlo apagaría el correo de la empresa.
      if (tocado.correo) {
        // La contraseña en blanco conserva la guardada: el backend solo la
        // reemplaza si viene con algo.
        const guardado = await saveMailSettings({
          host: mail.host, port: Number(mail.port) || 587, username: mail.username,
          password: mail.password || null, fromEmail: mail.fromEmail,
          fromName: mail.fromName, security: mail.security, enabled: mail.enabled,
        });
        setHasPassword(!!guardado?.hasPassword);
        setMail((m) => ({ ...m, password: '' }));
        setMailGuardado({
          host: guardado?.host || '', port: guardado?.port ?? 587,
          username: guardado?.username || '', fromEmail: guardado?.fromEmail || '',
          fromName: guardado?.fromName || '', security: guardado?.security || 'starttls',
          enabled: !!guardado?.enabled,
        });
      }
      if (tocado.disenos) {
        const { areas } = await saveInvoiceDesigns(disenos.areas);
        setDisenos((d) => ({ ...d, areas }));
      }
      setGuardados((n) => n + 1);
      setTocado({});
      pushToast?.(t('config.saved', 'Configuración guardada correctamente'), 'success');
    } catch (err) {
      pushToast?.(t('config.saveFailed', 'No se pudo guardar: ') + err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  useTourScreen({
    busy: saving || uploadingLogo || Object.keys(tocado).length > 0,
    seccionConfig: tab,
    marcaCambiada: Boolean((tocado.tagline && config.tagline.trim()) || tocado.primaryColor || tocado.secondaryColor || tocado.logoUrl),
    verSeccionConfig: setTab,
    ponerLema: (lema) => set('tagline', lema),
    guardarConfig: () => { if (!saving) handleSave(); },
  });

  // El nombre con que saldría hoy en una cotización, con el mismo orden del ERP.
  const nombreLegal = config.legalName.trim() || registrada.name || '';
  const nombreVisible = config.tradeName.trim() || nombreLegal;

  const TABS = [
    { id: 'empresa',    label: t('config.tabs.company', 'Empresa'),      icon: 'settings' },
    { id: 'fel',        label: 'FEL / SAT',                              icon: 'receipt'  },
    // Las áreas que facturan; cuáles tiene la empresa lo dice el ERP.
    ...(['pos', 'salud', 'quotes'].some((m) => moduleEnabled(m)) ? [{ id: 'facturas', label: t('config.tabs.invoice', 'Diseño de factura'), icon: 'print' }] : []),
    { id: 'impuestos',  label: t('config.tabs.taxes', 'Impuestos'),      icon: 'tag'      },
    ...(screenEnabled('pos') ? [{ id: 'caja', label: t('config.tabs.pos', 'Punto de venta'), icon: 'pos' }] : []),
    { id: 'cotizaciones', label: t('config.tabs.quotes', 'Cotizaciones'), icon: 'receipt' },
    { id: 'clientes',   label: t('config.tabs.clients', 'Clientes'),     icon: 'users'    },
    { id: 'inventario', label: t('config.tabs.inventory', 'Inventario'), icon: 'box'      },
    { id: 'notificaciones', label: t('notifications.cfg.tab', 'Notificaciones'), icon: 'bell' },
    // Solo con el módulo de IA del plan: sin él no hay asistente que configurar.
    ...(moduleEnabled('ai') ? [{ id: 'asistente', label: t('config.tabs.assistant', 'Asistente'), icon: 'mic' }] : []),
    { id: 'smtp',       label: t('config.tabs.smtp', 'Correo SMTP'),     icon: 'mail'     },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('config.title', 'Configuración del sistema')}</h1>
          <div className="page-subtitle">{t('config.subtitle', 'Datos de la empresa, FEL, impuestos y parámetros globales')}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        {/* Nav lateral: mismo estilo que el menú principal, contraíble a riel */}
        <SideMenu
          title={t('config.menuTitle', 'Secciones')}
          storageKey="config"
          items={TABS}
          active={tab}
          onSelect={setTab}
          data-tour="cfg-menu"
        />

        {/* Contenido */}
        <form style={{ flex: 1, minWidth: 0 }} onSubmit={handleSave}>
          {carga === 'error' && (
            <div className="cfg-note warn cfg-load-error" role="alert">
              <Icon name="alert" size={18} />
              <span>{t('config.loadFailed', 'No se pudo leer lo guardado. Lo que ves son valores por defecto, así que por ahora no se puede guardar.')}</span>
              <Button size="sm" type="button" onClick={() => setIntento((n) => n + 1)}>{t('common.retry', 'Reintentar')}</Button>
            </div>
          )}

          {tab === 'empresa' && (
            <div className="card cfg-card">
              <Section title={t('config.companyData', 'Datos de la empresa')} icon="settings" data-tour="cfg-company">
                <Field label={t('config.fields.legalName', 'Razón social')} span={2}
                  hint={t('config.fields.legalNameHint', 'Sale en tus tickets, reportes y recibos de planilla.')}>
                  <input className="field-input" value={config.legalName} maxLength={160} placeholder={registrada.name || ''}
                    onChange={e => set('legalName', e.target.value)} />
                </Field>
                <Field label={t('config.fields.tradeName', 'Nombre comercial')}
                  hint={t('config.fields.tradeNameHint', 'Con el que te conocen tus clientes: sale en tus cotizaciones y tickets. Vacío, sale la razón social.')}>
                  <input className="field-input" value={config.tradeName} maxLength={160} placeholder={nombreLegal}
                    onChange={e => set('tradeName', e.target.value)} />
                </Field>
                <Field label="NIT">
                  <input className="field-input mono" value={config.nit} placeholder={registrada.nit || '1234567-8'}
                    onChange={e => set('nit', e.target.value)} />
                </Field>
                <Field label={t('config.fields.fiscalAddress', 'Dirección fiscal')} span={2}>
                  <input className="field-input" value={config.address} onChange={e => set('address', e.target.value)}
                    placeholder={t('config.fields.addressPlaceholder', 'Ej: 5a calle 12-34, zona 1, Guatemala')} />
                </Field>
                <Field label={t('common.phone', 'Teléfono')}>
                  <input className="field-input" value={config.phone} onChange={e => set('phone', e.target.value)} placeholder="+502 0000-0000" />
                </Field>
                <Field label={t('config.fields.contactEmail', 'Correo de contacto')}>
                  <input className="field-input" type="email" value={config.email} onChange={e => set('email', e.target.value)}
                    placeholder={t('users.form.emailPlaceholder', 'usuario@empresa.com')} />
                </Field>
              </Section>

              <Section title={t('config.docSeries', 'Series de documentos')} icon="tag">
                <Field label={t('config.fields.ocPrefix', 'Prefijo órdenes de compra')} hint={ejemploDeNumero(config.ocPrefix, 'OC')}>
                  <input className="field-input mono" value={config.ocPrefix} placeholder="OC" onChange={e => set('ocPrefix', e.target.value)} maxLength={5} />
                </Field>
                <Field label={t('config.fields.transferPrefix', 'Prefijo transferencias')} hint={ejemploDeNumero(config.transferPrefix, 'TR')}>
                  <input className="field-input mono" value={config.transferPrefix} placeholder="TR" onChange={e => set('transferPrefix', e.target.value)} maxLength={5} />
                </Field>
              </Section>

              <Section title={t('config.tours.sectionTitle', 'Recorridos guiados')} icon="school">
                <div className="span-2 field">
                  <Switch checked={config.toursEnabled !== 'false'} onChange={(on) => set('toursEnabled', on ? 'true' : 'false')}>
                    {t('config.tours.enabled', 'Mostrar el recorrido la primera vez que alguien abre una pantalla')}
                  </Switch>
                  <div className="cfg-hint">
                    {t('config.tours.enabledHint', 'Tino enseña a usarla con una práctica que no guarda nada. Sale una sola vez a los usuarios nuevos. Aunque lo apagues, cada quien lo puede abrir desde el botón de ayuda.')}
                  </div>
                </div>
              </Section>

              <Section title={t('config.branding.sectionTitle', 'Marca / Branding')} icon="tag">
                <Field label={t('config.branding.logo', 'Logo de la empresa')} span={2}
                  hint={t('config.branding.logoHint', 'PNG o JPG (máx 2 MB) para que salga en tus cotizaciones y facturas. En las facturas, WEBP y SVG no salen.')}>
                  <div className="cfg-logo-upload">
                    <label className={`btn-file${uploadingLogo ? ' is-loading' : ''}`}>
                      <Icon name={uploadingLogo ? 'clock' : 'upload'} size={14} />
                      {uploadingLogo
                        ? t('config.branding.uploading', 'Subiendo…')
                        : (config.logoUrl ? t('config.branding.replaceLogo', 'Cambiar logo') : t('config.branding.chooseLogo', 'Seleccionar imagen'))}
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        hidden disabled={uploadingLogo} onChange={handleLogoFile} />
                    </label>
                    {config.logoUrl && (
                      <a className="cfg-logo-url mono" href={config.logoUrl} target="_blank" rel="noreferrer">
                        {config.logoUrl}
                      </a>
                    )}
                  </div>
                </Field>
                <Field label={t('config.branding.tagline', 'Lema')} span={2} data-tour="cfg-tagline"
                  hint={t('config.branding.taglineHint', 'Frase corta que acompaña al nombre en el encabezado del PDF de cotización.')}>
                  <input className="field-input" value={config.tagline} maxLength={80}
                    placeholder={t('config.branding.taglinePlaceholder', 'Ej: Diseño que transforma, detalles que iluminan')}
                    onChange={e => set('tagline', e.target.value)} />
                </Field>
                <Field label={t('config.branding.primaryColor', 'Color primario')}
                  hint={t('config.branding.primaryColorHint', 'Acento principal del PDF (títulos, total).')}>
                  <div className="cfg-color-row">
                    <input type="color" className="cfg-color-swatch" value={config.primaryColor}
                      onChange={e => set('primaryColor', e.target.value)} />
                    <input className="field-input mono" value={config.primaryColor}
                      onChange={e => set('primaryColor', e.target.value)} maxLength={7} placeholder="#8b1e3f" />
                  </div>
                </Field>
                <Field label={t('config.branding.secondaryColor', 'Color secundario')}
                  hint={t('config.branding.secondaryColorHint', 'Acento secundario del PDF (cargos, notas).')}>
                  <div className="cfg-color-row">
                    <input type="color" className="cfg-color-swatch" value={config.secondaryColor}
                      onChange={e => set('secondaryColor', e.target.value)} />
                    <input className="field-input mono" value={config.secondaryColor}
                      onChange={e => set('secondaryColor', e.target.value)} maxLength={7} placeholder="#d47a5a" />
                  </div>
                </Field>
              </Section>

              <div className="cfg-preview" data-tour="cfg-brand">
                <div className="cfg-preview-title">{t('config.branding.preview', 'Vista previa — encabezado del PDF')}</div>
                <div className="cfg-brand-preview" style={{ borderTop: `4px solid ${config.primaryColor}` }}>
                  <div className="cfg-brand-logoframe">
                    {config.logoUrl
                      ? <img src={config.logoUrl} alt="logo"
                          onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'flex'; }} />
                      : null}
                    <div className="cfg-brand-logofallback"
                      style={{ display: config.logoUrl ? 'none' : 'flex', borderColor: config.primaryColor, color: config.primaryColor }}>
                      LOGO
                    </div>
                  </div>
                  <div className="cfg-brand-meta">
                    <div className="cfg-brand-name">{nombreVisible || t('config.branding.companyName', 'Nombre de empresa')}</div>
                    {config.tagline && <div className="cfg-brand-tagline">{config.tagline}</div>}
                    <div className="cfg-brand-doc" style={{ color: config.primaryColor }}>{t('config.cotizacion', 'COTIZACIÓN')}</div>
                    <span className="cfg-brand-chip" style={{ background: config.secondaryColor }}>{t('config.cargoAdicional', 'Cargo adicional')}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'cotizaciones' && (
            // Una tarjeta por sección: presentación, precio, firma y condiciones
            // son decisiones distintas y juntas se leían como un solo formulario.
            <div className="cfg-cards">
              <div className="card cfg-card">
              <Section title={t('config.quotes.presentation', 'Presentación al cliente')} icon="receipt">
                <Field label={t('config.quotes.validityDays', 'Vigencia por defecto (días)')}
                  hint={t('config.quotes.validityDaysHint', 'Cada cotización nueva vence estos días después de emitida (también las del asistente). En el PDF sale como «3 días · hasta el …». Se puede cambiar la fecha en cada una.')}>
                  <input className="field-input mono" type="number" min="1" max="365" step="1"
                    value={config.validityDays} placeholder="15"
                    onChange={(e) => set('validityDays', e.target.value)} />
                </Field>
                <Field label={t('config.quotes.priceDisplay', 'Presentación de precios')} span={2}
                  hint={t('config.quotes.priceDisplayHint', 'Valor por defecto de cada cotización nueva; el vendedor puede cambiarlo en cada una. Con «precio global» el PDF muestra las líneas como «Incluido» y solo el total.')}>
                  <Autocomplete value={config.priceDisplay} allowClear={false}
                    onChange={(id) => id && set('priceDisplay', String(id))}
                    options={PRICE_DISPLAY_OPTIONS.map((o) => ({ id: o.id, name: t(o.key, o.label) }))}
                    aria-label={t('config.quotes.priceDisplay', 'Presentación de precios')} />
                </Field>
              </Section>
              </div>
              <div className="card cfg-card">
              <Section title={t('config.quotes.pricing', 'Cálculo del precio')} icon="cash">
                <Field label={t('config.quotes.pricesIncludeTax', 'Precios del catálogo al cotizar')} span={2}
                  hint={t('config.quotes.pricesIncludeTaxHint', 'Con el IVA incluido, la cotización da el mismo total que la venta en la caja; los cargos, la ganancia y los ajustes que escribas también van con IVA. Aplica a las cotizaciones nuevas: las que ya existen no cambian. Las que armas con materiales de un proyecto parten del costo y siguen sumando el IVA.')}>
                  <Autocomplete value={config.pricesIncludeTax === 'true' ? 'true' : 'false'} allowClear={false}
                    onChange={(id) => id && set('pricesIncludeTax', String(id))}
                    options={[
                      { id: 'false', name: t('config.quotes.pricesWithoutTax', 'No incluyen IVA: se suma al cotizar') },
                      { id: 'true', name: t('config.quotes.pricesWithTax', 'Ya incluyen IVA, como en la caja') },
                    ]}
                    aria-label={t('config.quotes.pricesIncludeTax', 'Precios del catálogo al cotizar')} />
                </Field>
                <Field label={t('config.quotes.profitBase', 'La ganancia (%) se calcula sobre')} span={2}
                  hint={t('config.quotes.profitBaseHint', 'Costo total: líneas + gastos operativos + cargos. Costo directo: solo las líneas (mano de obra y materiales); los cargos porcentuales y la ganancia se calculan sobre el mismo costo, sin encadenarse. Las cotizaciones ya enviadas no cambian.')}>
                  <Autocomplete value={config.profitBase === 'direct_cost' ? 'direct_cost' : 'total_cost'} allowClear={false}
                    onChange={(id) => id && set('profitBase', String(id))}
                    options={[
                      { id: 'total_cost', name: t('config.quotes.profitBaseTotal', 'Costo total (con gastos y cargos)') },
                      { id: 'direct_cost', name: t('config.quotes.profitBaseDirect', 'Costo directo (solo las líneas)') },
                    ]}
                    aria-label={t('config.quotes.profitBase', 'La ganancia (%) se calcula sobre')} />
                </Field>
                <Field label={t('config.quotes.roundingStep', 'Redondeo del total')}
                  hint={t('config.quotes.roundingStepHint', 'El total que ve el cliente queda en un múltiplo de este valor (p. ej. Q 8,995.50 → Q 8,995). La base y el IVA se recalculan para cuadrar. Las cotizaciones ya enviadas no cambian.')}>
                  <Autocomplete value={String(config.roundingStep || '0')} allowClear={false}
                    onChange={(id) => id != null && set('roundingStep', String(id))}
                    options={[
                      { id: '0', name: t('config.quotes.roundingNone', 'Sin redondeo') },
                      ...['1', '5', '10', '50', '100'].map((v) => ({ id: v, name: `Q ${v}` })),
                    ]}
                    aria-label={t('config.quotes.roundingStep', 'Redondeo del total')} />
                </Field>
                {config.roundingStep && config.roundingStep !== '0' && (
                  <Field label={t('config.quotes.roundingMode', 'Dirección del redondeo')}>
                    <Autocomplete value={config.roundingMode || 'down'} allowClear={false}
                      onChange={(id) => id && set('roundingMode', String(id))}
                      options={[
                        { id: 'down', name: t('config.quotes.roundingDown', 'Hacia abajo') },
                        { id: 'nearest', name: t('config.quotes.roundingNearest', 'Al más cercano') },
                        { id: 'up', name: t('config.quotes.roundingUp', 'Hacia arriba') },
                      ]}
                      aria-label={t('config.quotes.roundingMode', 'Dirección del redondeo')} />
                  </Field>
                )}
                <Field label={t('config.quotes.sizeFixedPct', 'Medida especial: parte fija (%)')}
                  hint={t('config.quotes.sizeFixedPctHint', 'Parte del precio que no cambia con el tamaño (mano de obra, herrajes). Precio = precio × (fijo + resto × volumen pedido ÷ volumen del catálogo).')}>
                  <input className="field-input mono" type="number" min="0" max="100" step="1"
                    value={config.sizeFixedPct} placeholder="30"
                    onChange={(e) => set('sizeFixedPct', e.target.value)} />
                </Field>
                <Field label={t('config.quotes.sizeTolerancePct', 'Medida especial: tolerancia (%)')}
                  hint={t('config.quotes.sizeTolerancePctHint', 'Si alguna medida se aleja más de este porcentaje de la del catálogo, la línea queda «Por cotizar» y el asesor le pone precio.')}>
                  <input className="field-input mono" type="number" min="0" max="100" step="1"
                    value={config.sizeTolerancePct} placeholder="25"
                    onChange={(e) => set('sizeTolerancePct', e.target.value)} />
                </Field>
              </Section>
              </div>
              <div className="card cfg-card">
              <Section title={t('config.quotes.defaultCharges', 'Cargos por defecto')} icon="tag">
                <Field span={2}
                  hint={t('config.quotes.defaultChargesHint', 'Cada cotización nueva (también las del asistente y las que salen de un proyecto) nace con esta ganancia y estos cargos. El asesor los puede cambiar o quitar en cada una, y cambiarlos aquí no toca las que ya existen. Los cargos en % se calculan sobre el total de los productos, sin sumarse entre sí; la ganancia, sobre la base de «Cálculo del precio».')}>
                  <DefaultChargesEditor rows={cargosDefecto} errors={cargosErrores}
                    profit={gananciaDefecto} profitBase={config.profitBase === 'direct_cost' ? 'direct_cost' : 'total_cost'}
                    onProfitChange={(g) => { setGananciaDefecto(g); setCargosErrores({}); tocar('cargos'); }}
                    onChange={(rows) => { setCargosDefecto(rows); setCargosErrores({}); tocar('cargos'); }} />
                </Field>
              </Section>
              </div>
              <div className="card cfg-card">
              <Section title={t('config.quotes.signature', 'Firma')} icon="edit">
                <Field label={t('config.quotes.signatureEnabled', 'Firma al final del PDF')}>
                  <Autocomplete value={config.signatureEnabled === 'true' ? 'true' : 'false'} allowClear={false}
                    onChange={(id) => id && set('signatureEnabled', String(id))}
                    options={[
                      { id: 'false', name: t('config.quotes.signatureOff', 'No mostrar') },
                      { id: 'true', name: t('config.quotes.signatureOn', 'Mostrar') },
                    ]}
                    aria-label={t('config.quotes.signatureEnabled', 'Firma al final del PDF')} />
                </Field>
                {config.signatureEnabled === 'true' && (
                  <>
                    <Field label={t('config.quotes.signatureName', 'Nombre bajo la línea')}
                      hint={t('config.quotes.signatureNameHint', 'Vacío = nombre de la empresa.')}>
                      <input className="field-input" maxLength={80} value={config.signatureName}
                        placeholder={nombreVisible}
                        onChange={(e) => set('signatureName', e.target.value)} />
                    </Field>
                    <Field label={t('config.quotes.signatureLabel', 'Leyenda')}
                      hint={t('config.quotes.signatureLabelHint', 'Vacío = «Firma del fabricante».')}>
                      <input className="field-input" maxLength={80} value={config.signatureLabel}
                        placeholder={t('config.quotes.signatureLabelPlaceholder', 'Firma del fabricante')}
                        onChange={(e) => set('signatureLabel', e.target.value)} />
                    </Field>
                  </>
                )}
              </Section>
              </div>
              <div className="card cfg-card">
              <Section title={t('config.quotes.conditions', 'Condiciones comerciales')} icon="tag">
                <Field span={2}
                  hint={t('config.quotes.conditionsHint', 'Salen en orden en la sección «Condiciones comerciales» de cada PDF, después de la forma de pago y el tiempo de entrega de la cotización. Cada condición se guarda por separado.')}>
                  <QuoteConditionsEditor pushToast={pushToast} />
                </Field>
              </Section>
              </div>
            </div>
          )}

          {tab === 'fel' && (
            <div className="card cfg-card">
              <Section title={t('config.fel.sectionTitle', 'Facturación FEL (SAT Guatemala)')} icon="receipt">
                <Field label={t('config.fel.series', 'Serie activa')}>
                  <input className="field-input mono" value={config.felSeries} onChange={e => set('felSeries', e.target.value)} maxLength={5} />
                </Field>
                <Field label={t('config.fel.resolution', 'Resolución SAT')}>
                  <input className="field-input mono" value={config.felResolution} onChange={e => set('felResolution', e.target.value)}
                    placeholder={t('config.fel.resolutionPlaceholder', 'La que te dio la SAT')} />
                </Field>
                <Field label={t('config.fel.annulMaxHours', 'Plazo para anular (horas)')}
                  hint={t('config.fel.annulMaxHoursHint', 'Horas desde la emisión en que una venta todavía se puede anular. Vacío = sin plazo.')}>
                  <input className="field-input mono" inputMode="numeric" value={config.annulMaxHours}
                    onChange={e => set('annulMaxHours', e.target.value.replace(/[^0-9]/g, ''))} maxLength={4} />
                </Field>
              </Section>

              <Section title={t('config.fel.issuerTitle', 'Datos del emisor (SAT)')} icon="shield">
                <Field label={t('config.fel.satCategory', 'Categoría SAT')}>
                  <input className="field-input" value={config.satCategory} onChange={e => set('satCategory', e.target.value)}
                    placeholder={t('config.fel.satCategoryPlaceholder', 'Ej: Definitivo IVA')} />
                </Field>
                <Field label={t('config.fel.establishment', 'Establecimiento')}>
                  <input className="field-input" value={config.establishment} onChange={e => set('establishment', e.target.value)}
                    placeholder={t('config.fel.establishmentPlaceholder', 'Ej: Comercio al por menor · Est. 001')} />
                </Field>
                <Field label={t('config.fel.issuerNote', 'Identidad fiscal')} span={2}
                  hint={t('config.fel.issuerHint', 'El NIT, la razón social y la dirección fiscal se editan en la pestaña Empresa; el régimen fiscal, en Impuestos.')}>
                  <div className="cfg-readonly">
                    {[config.nit.trim() || registrada.nit, nombreLegal, nombreDelRegimen(config.taxRegime)].filter(Boolean).join(' · ')}
                  </div>
                </Field>
              </Section>
            </div>
          )}

          {tab === 'impuestos' && (
            <div className="card cfg-card" data-tour="cfg-taxes">
              <Section title={t('config.taxes.sectionTitle', 'Configuración de impuestos (Guatemala)')} icon="tag">
                <Field label={t('config.taxes.regime', 'Régimen fiscal')}>
                  <Autocomplete value={config.taxRegime}
                    onChange={(id) => set('taxRegime', id == null ? '' : String(id))}
                    options={opcionesDeRegimen()}
                    allowClear={false}
                    emptyText={t('common.noMatches', 'Sin coincidencias')}
                    aria-label={t('config.taxes.regime', 'Régimen fiscal')} />
                </Field>
                <Field label={t('config.taxes.ivaRate', 'Tasa IVA (%)')}
                  hint={t('config.taxes.ivaRateHint', 'Porcentaje: 12 = 12%. Se aplica a ventas y cotizaciones nuevas.')}>
                  <input className="field-input mono" type="number" min="0" max="100" step="0.001"
                    value={config.ivaRate}
                    onChange={e => set('ivaRate', e.target.value)}
                    placeholder="12" />
                </Field>
              </Section>

              <div className="cfg-preview">
                <div className="cfg-preview-title">{t('config.taxes.preview', 'Vista previa — desglose de IVA')}</div>
                {(() => {
                  const pct  = parseFloat(config.ivaRate);
                  const rate = (Number.isFinite(pct) ? pct : 12) / 100;
                  const salePrice = 100;
                  const base = salePrice / (1 + rate);
                  const tax = salePrice - base;
                  return (
                    <div>
                      <div className="cfg-preview-row">
                        <span className="muted">{t('config.taxes.exampleSalePrice', 'Precio de venta (ejemplo)')}</span>
                        <span className="mono">Q 100.00</span>
                      </div>
                      <div className="cfg-preview-row">
                        <span className="muted">{t('config.taxes.taxBase', 'Base imponible')}</span>
                        <span className="mono">Q {base.toFixed(2)}</span>
                      </div>
                      <div className="cfg-preview-row">
                        <span className="muted">{t('common.iva', 'IVA')} ({(rate * 100).toFixed(0)}%)</span>
                        <span className="mono" style={{ color: 'var(--md-sys-color-primary)' }}>Q {tax.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {tab === 'notificaciones' && (
            <div className="card cfg-card">
              <Section title={t('notifications.cfg.what', 'Qué avisa la campana')} icon="bell">
                <AvisosActivos value={config.notifDisabled} enPlan={(id) => screenEnabled(id)}
                  onChange={(v) => set('notifDisabled', v)} />
              </Section>
              <Section title={t('notifications.cfg.when', 'Con cuánta anticipación')} icon="clock">
                <AvisosPlazos config={config} set={set} enPlan={(id) => screenEnabled(id)} />
              </Section>
            </div>
          )}

          {tab === 'caja' && (
            <div className="card cfg-card">
              <Section title={t('config.pos.creditSection', 'Venta al crédito')} icon="calendar">
                <Field label={t('config.pos.credit', 'Vender al crédito en la caja')} span={2}
                  hint={t('config.pos.creditHint', 'Aparece «Crédito» como forma de pago. El cliente queda debiendo, el ticket dice cuándo vence y trae dónde firmar. No suma al efectivo del turno: el corte lo muestra aparte.')}>
                  <Autocomplete value={config.posCreditEnabled === 'true' ? 'true' : 'false'} allowClear={false}
                    onChange={(id) => id && set('posCreditEnabled', String(id))}
                    options={[
                      { id: 'false', name: t('config.pos.creditOff', 'No') },
                      { id: 'true', name: t('config.pos.creditOn', 'Sí') },
                    ]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('config.pos.credit', 'Vender al crédito en la caja')} />
                </Field>
                {config.posCreditEnabled === 'true' && (
                  <Field label={t('config.pos.creditWho', 'A quién')} span={2}
                    hint={t('config.pos.creditWhoHint', 'El límite y el plazo se ponen en la ficha de cada cliente. Pasarse del límite pide autorización. A uno bloqueado nunca se le vende al crédito.')}>
                    <Autocomplete value={config.posCreditRequiresLimit === 'false' ? 'false' : 'true'} allowClear={false}
                      onChange={(id) => id && set('posCreditRequiresLimit', String(id))}
                      options={[
                        { id: 'true', name: t('config.pos.creditWithLimit', 'Solo a clientes con límite de crédito') },
                        { id: 'false', name: t('config.pos.creditAnyone', 'A cualquier cliente registrado, aunque no tenga límite') },
                      ]}
                      emptyText={t('common.noResults', 'Sin coincidencias')}
                      aria-label={t('config.pos.creditWho', 'A quién')} />
                  </Field>
                )}
              </Section>

              <Section title={t('config.pos.stockSection', 'Existencia')} icon="box">
                <Field label={t('config.pos.stockPolicy', 'Si no alcanza la existencia')} span={2}
                  hint={t('config.pos.stockPolicyHint', 'Cuenta lo que hay en la sucursal de la caja. La autorización es la de «Venta sin existencia», en Autorizaciones. Los productos con lote nunca se venden sin existencia.')}>
                  <Autocomplete value={config.posStockPolicy || SIN_EXISTENCIA.AVISAR} allowClear={false}
                    onChange={(id) => id && set('posStockPolicy', String(id))}
                    options={[
                      { id: SIN_EXISTENCIA.AVISAR, name: t('config.pos.stockWarn', 'Avisar y dejar vender') },
                      { id: SIN_EXISTENCIA.AUTORIZAR, name: t('config.pos.stockAuthorize', 'Pedir la autorización de un superior') },
                      { id: SIN_EXISTENCIA.BLOQUEAR, name: t('config.pos.stockBlock', 'No dejar vender') },
                    ]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('config.pos.stockPolicy', 'Si no alcanza la existencia')} />
                </Field>
              </Section>

              <Section title={t('config.pos.countSection', 'Conteo de efectivo')} icon="cash">
                {[['posCashBills', BILLETES, t('config.pos.countBills', 'Billetes que se cuentan')],
                  ['posCashCoins', MONEDAS, t('config.pos.countCoins', 'Monedas que se cuentan')]].map(([campo, defecto, rotulo]) => (
                  <Field key={campo} label={rotulo} span={2}
                    hint={t('config.pos.countHint', 'Separa los valores con comas. Al cerrar la caja sale: {{valores}}.', {
                      valores: leerValores(config[campo], defecto).map((v) => `Q ${(v / 100).toFixed(2)}`).join(' · '),
                    })}>
                    <input className="field-input" aria-label={rotulo} value={config[campo]} placeholder={defecto}
                      onChange={(e) => set(campo, e.target.value)} />
                  </Field>
                ))}
              </Section>
            </div>
          )}

          {tab === 'clientes' && (
            <div className="card cfg-card">
              <Section title={t('config.clients.section', 'Clientes bloqueados')} icon="lock">
                <Field label={t('config.clients.blockedScope', 'Al vender a un cliente bloqueado')} span={2}
                  hint={t('config.clients.blockedHint', 'Un cliente se bloquea desde su ficha. Al crédito nunca se le vende.')}>
                  <Autocomplete value={config.blockedScope || 'all'}
                    onChange={(id) => set('blockedScope', id == null ? 'all' : String(id))}
                    options={[{ id: 'all', name: t('config.clients.blockAll', 'No venderle nada') }, { id: 'credit', name: t('config.clients.blockCredit', 'Venderle solo de contado') }]}
                    allowClear={false}
                    emptyText={t('common.noMatches', 'Sin coincidencias')}
                    aria-label={t('config.clients.blockedScope', 'Al vender a un cliente bloqueado')} />
                </Field>
              </Section>
            </div>
          )}

          {tab === 'inventario' && (
            <div className="card cfg-card">
              <Section title={t('config.inventory.sectionTitle', 'Cómo se lleva el inventario')} icon="box">
                <Field label={t('config.inventory.valuationMethod', 'Costo de los productos')} span={2}>
                  <div className="cfg-readonly">{t('config.inventory.averageHint', 'Costo promedio: se recalcula cada vez que entra mercadería.')}</div>
                </Field>
                <Field label={t('config.inventory.lowStock', 'Aviso de existencia baja')} span={2}>
                  <div className="cfg-readonly">{t('config.inventory.lowStockHint', 'Sale cuando un producto baja de su mínimo. El mínimo se pone en cada producto, en Productos y stock.')}</div>
                </Field>
              </Section>

              <Section title={t('locations.section', 'Consultorios y ubicaciones')} icon="branch">
                <div className="span-2">
                  <StockLocationsManager pushToast={pushToast} />
                </div>
              </Section>

              <Section title={t('lots.config.section', 'Lotes y vencimientos')} icon="calendar">
                <Field label={t('lots.config.expiredPolicy', 'Lote vencido elegido a mano')} span={2}
                  hint={t('lots.config.expiredPolicyHint', 'Las salidas automáticas nunca toman lotes vencidos. Esto decide si alguien puede sacar de uno eligiéndolo a mano. Para retirarlos usa la baja por vencimiento.')}>
                  <Autocomplete value={config.expiredPolicy || 'block'}
                    onChange={(id) => set('expiredPolicy', id == null ? 'block' : String(id))}
                    options={[{ id: 'block', name: t('lots.config.block', 'Bloquear (recomendado)') }, { id: 'allow', name: t('lots.config.allow', 'Permitir') }]}
                    allowClear={false}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('lots.config.expiredPolicy', 'Lote vencido elegido a mano')} />
                </Field>
                <Field label={t('lots.config.criticalDays', 'Vence pronto (días)')}
                  hint={t('lots.config.criticalDaysHint', 'Con esta anticipación o menos, el lote se marca en rojo.')}>
                  <input className="field-input mono" inputMode="numeric" value={config.expiryCriticalDays}
                    onChange={e => set('expiryCriticalDays', e.target.value.replace(/\D/g, ''))} placeholder="30" />
                </Field>
                <Field label={t('lots.config.warningDays', 'Atención (días)')}
                  hint={t('lots.config.warningDaysHint', 'Con esta anticipación o menos, el lote se marca en amarillo.')}>
                  <input className="field-input mono" inputMode="numeric" value={config.expiryWarningDays}
                    onChange={e => set('expiryWarningDays', e.target.value.replace(/\D/g, ''))} placeholder="90" />
                </Field>
              </Section>

              <Section title={t('invAlerts.section', 'Resumen de alertas por WhatsApp')} icon="bell">
                <Field label={t('invAlerts.enabled', 'Enviar el resumen diario')} span={2}
                  hint={t('invAlerts.enabledHint', 'TINO lo manda por el WhatsApp de la empresa a los usuarios activos con el permiso elegido, su teléfono y «Recibir avisos de inventario por WhatsApp» activos (Configuración → Usuarios). Si no hay alertas, no se manda nada. El texto y la plantilla de Meta se configuran en la consola de Stackline.')}>
                  <Autocomplete value={config.alertsWhatsapp === 'true' ? 'true' : 'false'} allowClear={false}
                    onChange={(id) => set('alertsWhatsapp', id === 'true' ? 'true' : 'false')}
                    options={[{ id: 'false', name: t('invAlerts.off', 'No enviar') }, { id: 'true', name: t('invAlerts.on', 'Enviar') }]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('invAlerts.enabled', 'Enviar el resumen diario')} />
                </Field>
                <Field label={t('invAlerts.hour', 'Hora')} hint={t('invAlerts.hourHint', 'Hora de Guatemala. Sale en el primer ciclo después de esa hora (cada 15 minutos).')}>
                  <Autocomplete value={config.alertsHour || ALERT_DEFAULTS.hour} allowClear={false}
                    onChange={(id) => set('alertsHour', id == null ? ALERT_DEFAULTS.hour : String(id))}
                    options={HOURS} emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('invAlerts.hour', 'Hora')} />
                </Field>
                <Field label={t('invAlerts.permission', 'Lo reciben quienes pueden ver')}>
                  <Autocomplete value={config.alertsPermission || ALERT_DEFAULTS.permission} allowClear={false}
                    onChange={(id) => set('alertsPermission', id == null ? ALERT_DEFAULTS.permission : String(id))}
                    options={permissionOptions(PERM_ITEMS.map((m) => ({ ...m, label: t(`nav.${m.id}`, m.label) })))} emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('invAlerts.permission', 'Lo reciben quienes pueden ver')} />
                </Field>
                <Field label={t('invAlerts.days', 'Días')} span={2}>
                  <div className="inv-alert-chips" role="group" aria-label={t('invAlerts.days', 'Días')}>
                    {WEEKDAYS.map((d) => {
                      const on = parseDays(config.alertsDays).includes(d.id);
                      return (
                        <Button key={d.id} type="button" size="sm" variant={on ? 'accent' : 'outlined'}
                          aria-pressed={on} title={t(`invAlerts.weekday.${d.id}`, d.label)}
                          onClick={() => set('alertsDays', toggleDay(config.alertsDays, d.id))}>
                          {t(`invAlerts.weekday.${d.id}`, d.label)}
                        </Button>
                      );
                    })}
                  </div>
                </Field>
                <Field label={t('invAlerts.types', 'Qué cuenta')} span={2}>
                  <div className="inv-alert-chips" role="group" aria-label={t('invAlerts.types', 'Qué cuenta')}>
                    {ALERT_TYPES.map((x) => {
                      const on = parseTypes(config.alertsTypes).includes(x.id);
                      return (
                        <Button key={x.id} type="button" size="sm" variant={on ? 'accent' : 'outlined'} aria-pressed={on}
                          icon={on ? 'check' : undefined}
                          onClick={() => set('alertsTypes', toggleType(config.alertsTypes, x.id))}>
                          {t(`invAlerts.type.${x.id}`, x.label)}
                        </Button>
                      );
                    })}
                  </div>
                </Field>
                <div className="span-2 inv-alert-test">
                  <Button type="button" variant="tonal" icon="send" disabled={probandoWa} onClick={probarWhatsapp}>
                    {t('invAlerts.test', 'Enviarme una prueba')}
                  </Button>
                  <span className="cfg-hint">{t('invAlerts.testHint', 'Manda el resumen de hoy a tu WhatsApp, con lo guardado. Guarda antes si cambiaste algo.')}</span>
                </div>
              </Section>
            </div>
          )}

          {tab === 'asistente' && (
            <div className="card cfg-card">
              <Section title={t('config.assistant.section', 'Asistente comercial (Tino)')} icon="mic">
                <Field label={t('config.assistant.voiceDictation', 'Dictado por voz')} span={2}
                  hint={t('config.assistant.voiceDictationHint', 'Muestra un micrófono junto a «Enviar» en el chat de Tino: el usuario habla y el texto aparece en el campo para revisarlo y enviarlo. La voz la convierte en texto el navegador (Chrome y Safari usan el servicio de voz de Google o de Apple). Si la empresa no quiere que el audio salga a ese servicio, desactívelo.')}>
                  <Autocomplete value={config.voiceDictation === 'false' ? 'false' : 'true'} allowClear={false}
                    onChange={(id) => set('voiceDictation', id === 'false' ? 'false' : 'true')}
                    options={[
                      { id: 'true', name: t('config.assistant.voiceOn', 'Activo') },
                      { id: 'false', name: t('config.assistant.voiceOff', 'Desactivado') },
                    ]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('config.assistant.voiceDictation', 'Dictado por voz')} />
                </Field>
                <Field label={t('config.assistant.attachments', 'Adjuntar imágenes y PDF')} span={2}
                  hint={t('config.assistant.attachmentsHint', 'Muestra un clip en el chat de Tino (también se puede arrastrar el archivo al chat) para adjuntar una foto o un PDF, por ejemplo la factura de un proveedor para registrar la compra. El archivo se guarda en el ERP: si con él se registra una compra queda como respaldo de la factura; si no, se borra solo pasados los días indicados.')}>
                  <Autocomplete value={config.chatAttachments === 'false' ? 'false' : 'true'} allowClear={false}
                    onChange={(id) => set('chatAttachments', id === 'false' ? 'false' : 'true')}
                    options={[
                      { id: 'true', name: t('config.assistant.voiceOn', 'Activo') },
                      { id: 'false', name: t('config.assistant.voiceOff', 'Desactivado') },
                    ]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('config.assistant.attachments', 'Adjuntar imágenes y PDF')} />
                </Field>
                <Field label={t('config.assistant.retentionDays', 'Días que se guarda un adjunto sin usar')}
                  hint={t('config.assistant.retentionDaysHint', 'Entre 1 y 365. Los que respaldan una compra registrada no se borran.')}>
                  <input className="field-input mono" type="number" min="1" max="365" step="1"
                    value={config.attachmentRetentionDays}
                    onChange={(e) => set('attachmentRetentionDays', e.target.value)} />
                </Field>
              </Section>
              <Section title={t('config.assistant.purchasesSection', 'Compras desde la factura (foto o PDF)')} icon="receipt">
                <Field label={t('config.assistant.costIncludesTax', 'Costo de inventario')} span={2}
                  hint={t('config.assistant.costIncludesTaxHint', 'Con «Sin impuestos recuperables» el costo de cada producto excluye el IVA que se acredita (crédito fiscal). Si la empresa no acredita el IVA de sus compras, elija «Con impuestos».')}>
                  <Autocomplete value={config.purchaseCostIncludesTax === 'true' ? 'true' : 'false'} allowClear={false}
                    onChange={(id) => set('purchaseCostIncludesTax', id === 'true' ? 'true' : 'false')}
                    options={[
                      { id: 'false', name: t('config.assistant.costWithoutTax', 'Sin impuestos recuperables') },
                      { id: 'true', name: t('config.assistant.costWithTax', 'Con impuestos') },
                    ]}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('config.assistant.costIncludesTax', 'Costo de inventario')} />
                </Field>
                <Field label={t('config.assistant.recoverableTaxes', 'Impuestos que se acreditan')} span={2}
                  hint={t('config.assistant.recoverableTaxesHint', 'Códigos separados por coma, como vienen en la factura (IVA, IDP, TIMBRE…). Los demás impuestos se suman al costo del producto.')}>
                  <input className="field-input mono" value={config.purchaseRecoverableTaxes}
                    onChange={(e) => set('purchaseRecoverableTaxes', e.target.value)} />
                </Field>
              </Section>
            </div>
          )}

          {tab === 'facturas' && (
            <div className="card cfg-card">
              {disenos?.areas.length > 0 ? (
                <InvoiceDesignSettings value={disenos} version={guardados}
                  onChange={(areas) => { setDisenos((d) => ({ ...d, areas })); tocar('disenos'); }} />
              ) : errorDisenos ? (
                <div className="cfg-note warn cfg-load-error" role="alert">
                  <Icon name="alert" size={18} />
                  <span>{t('config.invoice.loadError', 'No se pudieron leer tus diseños: ')}{errorDisenos}</span>
                  <Button size="sm" type="button" onClick={leerDisenos}>{t('common.retry', 'Reintentar')}</Button>
                </div>
              ) : (
                <div className="cfg-hint">
                  {disenos ? t('config.invoice.noAreas', 'Tu plan no incluye ninguna parte del sistema que facture.') : t('common.loading', 'Cargando…')}
                </div>
              )}
            </div>
          )}

          {tab === 'smtp' && (
            <div className="card cfg-card">
              <div className="cfg-note info">
                <Icon name="bell" size={18} />
                {t('config.smtp.note', 'El correo SMTP se usa para enviar facturas en PDF al cliente al momento del cierre de venta.')}
              </div>
              <Section title={t('config.smtp.sectionTitle', 'Servidor de correo saliente (SMTP)')} icon="bell">
                <Field label={t('config.smtp.host', 'Host SMTP')}>
                  <input className="field-input mono" placeholder="smtp.ejemplo.com"
                    value={mail.host} onChange={(e) => setM('host', e.target.value)} />
                </Field>
                <Field label={t('config.smtp.port', 'Puerto')} hint={t('config.n587ConStarttls465ConSsl', '587 con STARTTLS · 465 con SSL')}>
                  <input className="field-input mono" type="number" min="1" max="65535" placeholder="587"
                    value={mail.port} onChange={(e) => setM('port', e.target.value)} />
                </Field>
                <Field label={t('config.smtp.security', 'Cifrado')}>
                  <Autocomplete value={mail.security} onChange={(id) => setM('security', id || 'starttls')}
                    options={[
                      { id: 'starttls', name: t('config.starttlsRecomendado', 'STARTTLS (recomendado)') },
                      { id: 'ssl', name: 'SSL/TLS' },
                      { id: 'none', name: t('config.sinCifrado', 'Sin cifrado') },
                    ]}
                    allowClear={false} emptyText={t('config.sinOpciones', 'Sin opciones')} aria-label={t('config.smtp.security', 'Cifrado')} />
                </Field>
                <Field label={t('config.smtp.enabled', 'Estado')}>
                  <Autocomplete value={mail.enabled ? 'on' : 'off'} onChange={(id) => setM('enabled', id === 'on')}
                    options={[{ id: 'off', name: t('config.assistant.voiceOff', 'Desactivado') }, { id: 'on', name: t('config.smtp.on', 'Activo') }]}
                    allowClear={false} emptyText={t('config.sinOpciones', 'Sin opciones')} aria-label={t('config.estadoDelCorreo', 'Estado del correo')} />
                </Field>
                <Field label={t('config.smtp.user', 'Usuario SMTP')} span={2}>
                  <input className="field-input" type="email" autoComplete="username"
                    value={mail.username} onChange={(e) => setM('username', e.target.value)} />
                </Field>
                <Field label={t('config.smtp.password', 'Contraseña SMTP')} span={2}
                  hint={hasPassword
                    ? t('config.smtp.existingCredHint', 'Ya hay credenciales guardadas. Déjalo vacío para no cambiarlas.')
                    : t('config.smtp.noCredHint', 'Aún no hay contraseña guardada.')}>
                  <SecretInput
                    value={mail.password}
                    onChange={(e) => setM('password', e.target.value)}
                    placeholder={hasPassword ? '••••••••' : ''} />
                </Field>
                <Field label={t('config.smtp.fromEmail', 'Correo remitente (From)')}
                  hint={t('config.smtp.fromEmailHint', 'Ej: facturas@tuempresa.gt')}>
                  <input className="field-input" type="email"
                    value={mail.fromEmail} onChange={(e) => setM('fromEmail', e.target.value)} />
                </Field>
                <Field label={t('config.smtp.fromName', 'Nombre del remitente')}
                  hint={t('config.smtp.fromNameHint', 'Lo que ve el cliente como emisor')}>
                  <input className="field-input"
                    value={mail.fromName} onChange={(e) => setM('fromName', e.target.value)} />
                </Field>
              </Section>

              {/* Guarda y autentica contra el servidor sin mandar ningún
                  mensaje. Sin esto, la primera noticia de que la contraseña
                  está mal sería una factura que no llegó. */}
              <div className="mail-test">
                <Button type="button" icon="bolt" onClick={probarCorreo} disabled={probando}>
                  {probando ? t('config.fel.testing', 'Probando…') : t('config.fel.test', 'Probar conexión')}
                </Button>
                {correoSinGuardar && (
                  <span className="mail-test-result is-warn">
                    <Icon name="info" size={15} />
                    {t('config.fel.testUnsaved', 'Se prueba la configuración guardada. Hay cambios sin guardar que no entran en la prueba.')}
                  </span>
                )}
                {prueba && (
                  <span className={`mail-test-result ${prueba.ok ? 'is-ok' : 'is-fail'}`}>
                    <Icon name={prueba.ok ? 'check' : 'alert'} size={15} />
                    {prueba.message}
                  </span>
                )}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <Button icon="check" variant="accent" type="submit" disabled={saving || carga !== 'lista'} data-tour="cfg-save">
              {saving ? t('config.saving', 'Guardando…') : t('config.saveChanges', 'Guardar cambios')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
