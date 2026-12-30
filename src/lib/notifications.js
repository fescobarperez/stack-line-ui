import { fechaISO } from './fechas.js';
import { nombreDept } from './presupuestos.js';

// La campana muestra cada aviso solo a quien puede abrir la pantalla a la que
// lleva, con la misma regla que arma el menú (permiso «ver» y plan). Así un
// cajero sin inventario no ve los lotes vencidos ni el stock bajo.

/** «inventory?tab=alertas» → «inventory»: el módulo de la ruta del aviso. */
export function notificationModule(route) {
  const limpio = String(route ?? '').replace(/^\/+/, '');
  const modulo = limpio.split(/[/?#]/)[0];
  return modulo || null;
}

/**
 * Los avisos que el usuario puede ver. `canOpen(moduleId)` es la regla del
 * menú. Un aviso sin ruta no lleva a ninguna pantalla y se deja pasar.
 */
export function visibleNotifications(list, canOpen) {
  if (!Array.isArray(list)) return [];
  if (typeof canOpen !== 'function') return list;
  return list.filter((n) => {
    const modulo = notificationModule(n?.route);
    return modulo == null || canOpen(modulo);
  });
}

// ── Qué dice cada aviso ───────────────────────────────────────────────────
//
// El ERP manda `title` y `body` en español y, en `params`, los mismos datos
// sueltos. Con ellos se arma aquí el texto en el idioma de quien mira; un tipo
// que esta versión de la app no conoce se muestra como vino.

const POR = ['notifications.msg.by', 'Por {{name}}'];
const VENCE = ['notifications.msg.dueOn', 'vence el {{date}}'];
const PROXIMA = ['notifications.msg.next', 'La próxima: {{at}}'];
const DE_TOTAL = ['notifications.msg.ofTotal', '{{amount}} de {{total}}'];
const deProveedor = (p) => [p.name
  ? ['notifications.msg.supplier', 'Proveedor {{name}}']
  : ['notifications.msg.noSupplier', 'Sin proveedor']];

/**
 * Tipo → icono, tono, etiqueta, título y detalle. El detalle es una lista de
 * partes: el nombre de un dato («amount») o un texto [clave, español]. `many`
 * es el título cuando son tantos que el ERP manda uno solo con la cantidad, y
 * `group` el tipo de ese resumen cuando no es el mismo.
 */
export const TIPOS = {
  auth_pending: { icon: 'shield', tone: 'warning', area: ['notifications.area.authz', 'Autorización'],
    title: ['notifications.msg.authPending', 'Por autorizar: {{kind}}'], many: ['notifications.many.authPending', '{{count}} solicitudes por autorizar'],
    detail: [['notifications.msg.askedBy', 'Pide {{name}}'], 'amount'] },
  auth_approved: { icon: 'check', tone: 'success', area: ['notifications.area.authz', 'Autorización'],
    title: ['notifications.msg.authApproved', 'Autorización aprobada: {{kind}}'], detail: [POR, 'comment'] },
  auth_rejected: { icon: 'x', tone: 'danger', area: ['notifications.area.authz', 'Autorización'],
    title: ['notifications.msg.authRejected', 'Autorización rechazada: {{kind}}'], detail: [POR, 'comment'] },

  followup_worse: { icon: 'health', tone: 'danger', area: ['notifications.area.followup', 'Seguimiento'],
    title: ['notifications.msg.followupWorse', '{{count}} pacientes respondieron que siguen peor'],
    detail: [['notifications.msg.followupWorseHint', 'Agenda su control en Seguimiento']] },
  followup_overdue: { icon: 'calendar', tone: 'warning', area: ['notifications.area.followup', 'Seguimiento'],
    title: ['notifications.msg.followupOverdue', '{{count}} controles vencidos sin agendar'],
    detail: [['notifications.msg.oldest', 'El más antiguo: {{date}}']] },
  appointment_new: { icon: 'calendar', tone: 'info', area: ['notifications.area.agenda', 'Agenda'],
    title: ['notifications.msg.appointmentNew', '{{count}} citas por confirmar'], detail: [PROXIMA] },
  appointment_reminder: { icon: 'alert', tone: 'warning', area: ['notifications.area.agenda', 'Agenda'],
    title: ['notifications.msg.appointmentReminder', '{{count}} recordatorios de cita no salieron'],
    detail: [['notifications.msg.callPatient', 'Llama al paciente'], PROXIMA] },

  cash_open: { icon: 'cash', tone: 'danger', area: ['notifications.caja', 'Caja'],
    title: ['notifications.msg.cashOpen', 'Caja sin cerrar: {{place}}'], many: ['notifications.many.cashOpen', '{{count}} cajas sin cerrar de días anteriores'],
    detail: ['name', ['notifications.msg.openedOn', 'abierta el {{date}}']] },
  cash_short: { group: 'cash_difference', icon: 'cash', tone: 'danger', area: ['notifications.caja', 'Caja'],
    title: ['notifications.msg.cashShort', 'Faltante en caja: {{place}}'], detail: ['amount', 'name'] },
  cash_over: { group: 'cash_difference', icon: 'cash', tone: 'warning', area: ['notifications.caja', 'Caja'],
    title: ['notifications.msg.cashOver', 'Sobrante en caja: {{place}}'], detail: ['amount', 'name'] },
  cash_difference: { icon: 'cash', tone: 'danger', area: ['notifications.caja', 'Caja'],
    many: ['notifications.many.cashDifference', '{{count}} cierres de caja con diferencia'] },

  quote_new: { icon: 'receipt', tone: 'info', area: ['notifications.area.quotes', 'Cotizaciones'],
    title: ['notifications.msg.quoteNew', 'Prospecto nuevo: {{name}}'], many: ['notifications.many.quoteNew', '{{count}} prospectos nuevos por atender'],
    detail: ['doc', 'amount'] },
  quote_change: { icon: 'edit', tone: 'warning', area: ['notifications.area.quotes', 'Cotizaciones'],
    title: ['notifications.msg.quoteChange', 'Cambio pedido en {{doc}}'], many: ['notifications.many.quoteChange', '{{count}} cotizaciones con cambios por resolver'],
    detail: ['name', ['notifications.msg.changes', '{{count}} cambios por resolver']] },
  quote_approved: { icon: 'check', tone: 'success', area: ['notifications.area.quotes', 'Cotizaciones'],
    title: ['notifications.msg.quoteApproved', 'El cliente aprobó {{doc}}'], detail: ['name', 'amount'] },
  quote_rejected: { icon: 'x', tone: 'danger', area: ['notifications.area.quotes', 'Cotizaciones'],
    title: ['notifications.msg.quoteRejected', 'El cliente rechazó {{doc}}'], detail: ['name', 'amount'] },
  quote_expiring: { icon: 'clock', tone: 'warning', area: ['notifications.area.quotes', 'Cotizaciones'],
    title: ['notifications.msg.quoteExpiring', 'Por vencer: {{doc}}'], many: ['notifications.many.quoteExpiring', '{{count}} cotizaciones enviadas por vencer'],
    detail: ['name', VENCE] },

  project_near: { group: 'project_cost', icon: 'folder', tone: 'warning', area: ['notifications.area.projects', 'Proyectos'],
    title: ['notifications.msg.projectCost', 'Costo al {{pct}} % de lo contratado: {{doc}}'], detail: ['name', DE_TOTAL] },
  project_over: { group: 'project_cost', icon: 'folder', tone: 'danger', area: ['notifications.area.projects', 'Proyectos'],
    title: ['notifications.msg.projectCost', 'Costo al {{pct}} % de lo contratado: {{doc}}'], detail: ['name', DE_TOTAL] },
  project_cost: { icon: 'folder', tone: 'danger', area: ['notifications.area.projects', 'Proyectos'],
    many: ['notifications.many.projectCost', '{{count}} proyectos cerca o por encima de lo contratado'] },
  project_late: { icon: 'clock', tone: 'warning', area: ['notifications.area.projects', 'Proyectos'],
    title: ['notifications.msg.projectLate', 'Proyecto atrasado: {{doc}}'], many: ['notifications.many.projectLate', '{{count}} proyectos pasaron su fecha de fin'],
    detail: ['name', ['notifications.msg.shouldEnd', 'debía terminar el {{date}}']] },

  transfer_transit: { icon: 'transfer', tone: 'info', area: ['notifications.traslado', 'Traslado'],
    title: ['notifications.msg.transferTransit', 'Traslado sin recibir: {{doc}}'], many: ['notifications.many.transferTransit', '{{count}} traslados sin recibir'],
    detail: ['place'] },
  count_open: { icon: 'check', tone: 'warning', area: ['notifications.area.count', 'Conteo'],
    title: ['notifications.msg.countOpen', 'Conteo sin cerrar: {{doc}}'], many: ['notifications.many.countOpen', '{{count}} conteos físicos sin cerrar'],
    detail: ['place', ['notifications.msg.fromDay', 'del {{date}}']] },
  count_difference: { icon: 'alert', tone: 'warning', area: ['notifications.area.count', 'Conteo'],
    title: ['notifications.msg.countDifference', 'Conteo con diferencias: {{doc}}'], many: ['notifications.many.countDifference', '{{count}} conteos cerrados con diferencias'],
    detail: ['place', ['notifications.msg.adjusted', '{{count}} productos ajustados']] },

  budget_near: { group: 'budget_execution', icon: 'chart', tone: 'warning', area: ['notifications.area.budget', 'Presupuesto'],
    title: ['notifications.msg.budget', '{{place}}: {{pct}} % del presupuesto {{year}}'], detail: [DE_TOTAL] },
  budget_over: { group: 'budget_execution', icon: 'chart', tone: 'danger', area: ['notifications.area.budget', 'Presupuesto'],
    title: ['notifications.msg.budget', '{{place}}: {{pct}} % del presupuesto {{year}}'], detail: [DE_TOTAL] },
  budget_execution: { icon: 'chart', tone: 'danger', area: ['notifications.area.budget', 'Presupuesto'],
    many: ['notifications.many.budgetExecution', '{{count}} departamentos cerca o por encima de su presupuesto'] },
  bank_unreconciled: { icon: 'card', tone: 'warning', area: ['notifications.area.bank', 'Bancos'],
    title: ['notifications.msg.bankUnreconciled', 'Sin conciliar {{month}}: {{place}}'], many: ['notifications.many.bankUnreconciled', '{{count}} cuentas bancarias sin conciliar'],
    detail: (p) => [p.date
      ? ['notifications.msg.lastReconciled', 'Última conciliación: {{date}}']
      : ['notifications.msg.neverReconciled', 'Nunca se ha conciliado']] },
  bank_difference: { icon: 'card', tone: 'danger', area: ['notifications.area.bank', 'Bancos'],
    title: ['notifications.msg.bankDifference', 'Conciliación con diferencia: {{place}}'], many: ['notifications.many.bankDifference', '{{count}} conciliaciones con diferencia'],
    detail: ['amount', ['notifications.msg.statementOf', 'estado de cuenta del {{date}}']] },

  package_expiring: { icon: 'health', tone: 'warning', area: ['notifications.area.package', 'Paquete'],
    title: ['notifications.msg.packageExpiring', 'Paquete por vencer: {{place}}'], many: ['notifications.many.packageExpiring', '{{count}} paquetes de sesiones por vencer'],
    detail: [['notifications.msg.record', 'Expediente {{doc}}'], ['notifications.msg.sessionsLeft', 'quedan {{count}} sesiones'], VENCE] },

  credit_note_fel: { icon: 'return', tone: 'warning', area: ['notifications.area.returns', 'Devolución'],
    title: ['notifications.msg.creditNoteFel', 'Nota de crédito sin FEL: {{doc}}'], many: ['notifications.many.creditNoteFel', '{{count}} notas de crédito sin FEL'],
    detail: ['name', 'amount', 'comment'] },
  fel_rejected: { icon: 'receipt', tone: 'danger', area: ['notifications.area.billing', 'Facturación'],
    title: ['notifications.msg.felRejected', 'La SAT rechazó la factura {{doc}}'], many: ['notifications.many.felRejected', '{{count}} facturas rechazadas por la SAT'],
    detail: ['comment', 'name', 'amount'] },
  fel_pending: { icon: 'receipt', tone: 'warning', area: ['notifications.area.billing', 'Facturación'],
    title: ['notifications.msg.felPending', '{{count}} ventas sin FEL certificada'],
    detail: [['notifications.msg.felPendingHint', 'Certifícalas en Facturación']] },

  payable_overdue: { icon: 'card', tone: 'danger', area: ['notifications.area.payable', 'CxP'],
    title: ['notifications.msg.payableOverdue', 'Pago vencido: {{name}}'], many: ['notifications.many.payableOverdue', '{{count}} facturas de proveedor vencidas'],
    detail: ['doc', 'amount', ['notifications.msg.wasDueOn', 'venció el {{date}}']] },
  payable_due: { icon: 'card', tone: 'warning', area: ['notifications.area.payable', 'CxP'],
    title: ['notifications.msg.payableDue', 'Pago por vencer: {{name}}'], many: ['notifications.many.payableDue', '{{count}} facturas de proveedor por vencer'],
    detail: ['doc', 'amount', VENCE] },
  cxc: { icon: 'card', tone: 'warning', area: ['notifications.cxc', 'CxC'],
    title: ['notifications.msg.receivableOverdue', 'Cobro vencido: {{name}}'],
    detail: [['notifications.msg.balance', 'Saldo {{amount}}'], ['notifications.msg.daysOverdue', '{{count}} días vencido']] },

  po_pending: { icon: 'truck', tone: 'warning', area: ['notifications.purchases', 'Compras'],
    title: ['notifications.msg.poPending', 'OC pendiente: {{doc}}'], many: ['notifications.many.poPending', '{{count}} órdenes de compra abiertas'],
    detail: deProveedor },
  po_partial: { group: 'po_pending', icon: 'truck', tone: 'warning', area: ['notifications.purchases', 'Compras'],
    title: ['notifications.msg.poPartial', 'OC recibida a medias: {{doc}}'], detail: deProveedor },

  lot_expired: { icon: 'trash', tone: 'danger', area: ['notifications.vencido', 'Vencido'],
    title: ['notifications.msg.lotExpired', '{{count}} lotes vencidos con existencia'],
    detail: [['notifications.msg.lotExpiredHint', 'Dalos de baja en Inventario → Alertas']] },
  expiry: { icon: 'clock', tone: 'warning', area: ['notifications.vencimiento', 'Vencimiento'],
    title: ['notifications.msg.expiry', '{{count}} lotes vencen pronto'],
    detail: [['notifications.msg.expiryHint', 'Úsalos primero o planifica su salida']] },
  stock_low: { icon: 'alert', tone: 'danger', area: ['notifications.area.stock', 'Stock'],
    title: ['notifications.msg.stockLow', '{{count}} productos bajo el mínimo'],
    detail: [['notifications.msg.stockLowHint', 'Revisa por sucursal y consultorio']] },
  stock_reorder: { icon: 'truck', tone: 'warning', area: ['notifications.reorden', 'Reorden'],
    title: ['notifications.msg.stockReorder', '{{count}} productos en punto de reorden'],
    detail: [['notifications.msg.stockReorderHint', 'Es momento de pedir o reabastecer']] },
};

const DESCONOCIDO = { icon: 'bell', tone: 'info', area: ['notifications.area.other', 'Aviso'] };
export const tipoDe = (n) => TIPOS[n?.type] ?? DESCONOCIDO;

const regional = (idioma) => (idioma === 'en' ? 'en-US' : 'es-GT');

function dinero(valor, moneda, idioma) {
  const n = Number(valor).toLocaleString(regional(idioma), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${!moneda || moneda === 'GTQ' ? 'Q' : moneda} ${n}`;
}

/** Un día YYYY-MM-DD sin pasarlo por UTC: en Guatemala saldría el anterior. */
function dia(iso, idioma) {
  const [a, m, d] = String(iso).split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString(regional(idioma), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** «2026-11» → «noviembre de 2026». */
function mes(iso, idioma) {
  const [a, m] = String(iso).split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString(regional(idioma), { month: 'long', year: 'numeric' });
}

const hora = (f, idioma) => f.toLocaleTimeString(regional(idioma), { hour: '2-digit', minute: '2-digit' });

/** Un prospecto que aún no tiene precio llega en 0: «Q 0.00» no dice nada. */
const vale = (dato, v) => v != null && v !== '' && !(dato === 'amount' && Number(v) === 0);

/** Título y detalle del aviso en el idioma de quien mira. */
export function textoAviso(n, t, idioma = 'es') {
  const tipo = TIPOS[n?.type];
  const p = n?.params;
  const titulo = p?.many ? tipo?.many : tipo?.title;
  if (!p || !titulo) return { title: n?.title ?? '', body: n?.body ?? '' };

  const datos = {
    ...p,
    name: p.name ?? '—',
    ...(p.amount != null && { amount: dinero(p.amount, p.currency, idioma) }),
    ...(p.total != null && { total: dinero(p.total, p.currency, idioma) }),
    ...(p.month && { month: mes(p.month, idioma) }),
    ...(p.place && { place: nombreDept(p.place, t) }),
    ...(p.date && { date: dia(p.date, idioma) }),
    ...(p.at && { at: `${dia(fechaISO(p.at), idioma)} ${hora(new Date(p.at), idioma)}` }),
  };
  const texto = ([clave, es]) => t(clave, { defaultValue: es, ...datos });
  if (p.many) return { title: texto(titulo), body: t('notifications.many.hint', 'Revisa el detalle en la pantalla') };
  const partes = typeof tipo.detail === 'function' ? tipo.detail(p) : tipo.detail ?? [];
  return {
    title: texto(titulo),
    body: partes.map((x) => (Array.isArray(x) ? texto(x) : vale(x, p[x]) ? datos[x] : null)).filter(Boolean).join(' · '),
  };
}

/**
 * Cuándo pasó: «15:34» si fue hoy, «ayer 15:34», o con la fecha. Vacío en lo
 * que no es un hecho sino un estado (una factura vencida): su día va en el detalle.
 */
export function cuandoFue(valor, t, idioma = 'es', ahora = new Date()) {
  if (!valor) return '';
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return '';
  const ayer = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1);
  if (fechaISO(f) === fechaISO(ahora)) return hora(f, idioma);
  if (fechaISO(f) === fechaISO(ayer)) return t('notifications.yesterday', 'ayer {{time}}', { time: hora(f, idioma) });
  return `${dia(fechaISO(f), idioma)} ${hora(f, idioma)}`;
}

// ── La alerta de «llegó uno nuevo» ────────────────────────────────────────

/** Un aviso que resume varias cosas: «fel_pending-2026-12-23-4», «quote_new-many-2026-12-23-6». */
const resume = (n) => /^(-many)?-\d{4}-\d{2}-\d{2}-\d+$/.test(String(n.id).slice(String(n.type).length));

/** El id sin el día del final: la caja sin cerrar de hoy es la misma de ayer. */
const clave = (n) => String(n.id).replace(/-\d{4}-\d{2}-\d{2}$/, '');

const grupoDe = (n) => TIPOS[n.type]?.group ?? n.type;

/**
 * Los que llegaron desde la consulta anterior. El id de un resumen cambia con
 * la cantidad y con el día: ahí solo cuenta si la cantidad subió, para no
 * alertar de que quedan menos pendientes ni de lo mismo a medianoche.
 */
export function recienLlegados(antes, ahora) {
  const claves = new Set(antes.map(clave));
  const cuantos = (l, g) => l.filter((n) => grupoDe(n) === g).reduce((s, n) => s + (resume(n) ? Number(n.params?.count) || 0 : 1), 0);
  return ahora.filter((n) => {
    if (claves.has(clave(n))) return false;
    const g = grupoDe(n);
    const porCantidad = resume(n) || antes.some((a) => grupoDe(a) === g && resume(a));
    return !porCantidad || cuantos(ahora, g) > cuantos(antes, g);
  });
}

const LEIDO_DIAS = 60;

/**
 * Los leídos que vale la pena guardar: los de avisos que siguen saliendo y los
 * recientes. Muchos ids llevan el día, así que sin esto la lista solo crecería.
 */
export function podarLeidos(leidos, vigentes, ahora = new Date()) {
  const siguen = new Set(vigentes);
  const limite = ahora.getTime() - LEIDO_DIAS * 86_400_000;
  return Object.fromEntries(Object.entries(leidos ?? {})
    .filter(([id, cuando]) => siguen.has(id) || new Date(cuando).getTime() >= limite));
}

// ── Configuración → Notificaciones ────────────────────────────────────────

/**
 * Lo que cada empresa puede apagar. Los ids son los de AvisosRules en el ERP;
 * `screen` es la pantalla del menú a la que pertenece y decide si está en el
 * plan, salvo que `plan` diga otra: Facturación es de todos, certificar no.
 */
export const AVISOS = [
  { id: 'auth_pending', screen: 'authorizations', label: ['notifications.cfg.authPending', 'Solicitud nueva, a quien puede autorizarla'] },
  { id: 'auth_resolved', screen: 'authorizations', label: ['notifications.cfg.authResolved', 'Aprobada o rechazada, a quien la pidió'] },
  { id: 'cash_open', screen: 'cash', label: ['notifications.cfg.cashOpen', 'Caja abierta de un día anterior'] },
  { id: 'cash_difference', screen: 'cash', label: ['notifications.cfg.cashDifference', 'Cierre con diferencia'] },
  { id: 'fel_rejected', screen: 'billing', plan: 'fel', label: ['notifications.cfg.felRejected', 'Factura que la SAT no aceptó'] },
  { id: 'fel_pending', screen: 'billing', plan: 'fel', label: ['notifications.cfg.felPending', 'Ventas sin FEL certificada'] },
  { id: 'quote_new', screen: 'quotes', label: ['notifications.cfg.quoteNew', 'Prospecto nuevo'] },
  { id: 'quote_change', screen: 'quotes', label: ['notifications.cfg.quoteChange', 'El cliente pidió un cambio'] },
  { id: 'quote_decision', screen: 'quotes', label: ['notifications.cfg.quoteDecision', 'El cliente aprobó o rechazó'] },
  { id: 'quote_expiring', screen: 'quotes', label: ['notifications.cfg.quoteExpiring', 'Cotización enviada por vencer'] },
  { id: 'project_cost', screen: 'projects', label: ['notifications.cfg.projectCost', 'Costo cerca o por encima de lo contratado'] },
  { id: 'project_late', screen: 'projects', label: ['notifications.cfg.projectLate', 'Pasó su fecha de fin y sigue abierto'] },
  { id: 'credit_note_fel', screen: 'returns', label: ['notifications.cfg.creditNoteFel', 'Nota de crédito sin FEL o con error'] },
  { id: 'payable_overdue', screen: 'cxp', label: ['notifications.cfg.payableOverdue', 'Factura de proveedor vencida'] },
  { id: 'payable_due', screen: 'cxp', label: ['notifications.cfg.payableDue', 'Factura de proveedor por vencer'] },
  { id: 'receivable_overdue', screen: 'cxc', label: ['notifications.cfg.receivableOverdue', 'Cobro vencido'] },
  { id: 'purchase_pending', screen: 'purchases', label: ['notifications.cfg.purchasePending', 'Orden pendiente o recibida a medias'] },
  { id: 'appointment_new', screen: 'agenda', label: ['notifications.cfg.appointmentNew', 'Cita nueva por confirmar'] },
  { id: 'appointment_reminder', screen: 'agenda', label: ['notifications.cfg.appointmentReminder', 'Recordatorio que no se pudo enviar'] },
  { id: 'followup_worse', screen: 'salud_followup', label: ['notifications.cfg.followupWorse', 'Paciente que respondió «peor»'] },
  { id: 'followup_overdue', screen: 'salud_followup', label: ['notifications.cfg.followupOverdue', 'Control vencido sin agendar'] },
  { id: 'package_expiring', screen: 'salud_billing', label: ['notifications.cfg.packageExpiring', 'Paquete por vencer con sesiones sin usar'] },
  { id: 'budget_execution', screen: 'presupuestos', label: ['notifications.cfg.budgetExecution', 'Gasto cerca o por encima del presupuesto'] },
  { id: 'bank_unreconciled', screen: 'bankrec', label: ['notifications.cfg.bankUnreconciled', 'Cuenta sin conciliar el mes anterior'] },
  { id: 'bank_difference', screen: 'bankrec', label: ['notifications.cfg.bankDifference', 'Conciliación con diferencia'] },
  { id: 'transfer_transit', screen: 'transfers', label: ['notifications.cfg.transferTransit', 'Traslado en tránsito sin recibir'] },
  { id: 'count_open', screen: 'stockcount', label: ['notifications.cfg.countOpen', 'Conteo de un día anterior sin cerrar'] },
  { id: 'count_difference', screen: 'stockcount', label: ['notifications.cfg.countDifference', 'Conteo cerrado con diferencias'] },
  { id: 'inventory', screen: 'inventory', label: ['notifications.cfg.inventory', 'Lotes por vencer, mínimos y punto de reorden'] },
];

export const AVISOS_DEFAULTS = { payableDays: '7', quoteDays: '3', recentDays: '3', cashMin: '0', packageDays: '15', projectPct: '80', budgetPct: '80', reconcileDay: '5' };

/** Los avisos del plan, agrupados por pantalla en el orden de AVISOS. */
export function avisosPorPantalla(enPlan) {
  const grupos = [];
  AVISOS.filter((a) => enPlan(a.plan ?? a.screen)).forEach((a) => {
    const g = grupos.find((x) => x.screen === a.screen);
    if (g) g.items.push(a); else grupos.push({ screen: a.screen, items: [a] });
  });
  return grupos;
}

const apagados = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** La empresa no lo apagó. */
export const avisoActivo = (s, id) => !apagados(s).includes(id);

/** Enciende o apaga uno: se guarda la lista de los apagados. */
export function cambiarAviso(s, id, activo) {
  const resto = apagados(s).filter((x) => x !== id);
  return (activo ? resto : [...resto, id]).join(',');
}
