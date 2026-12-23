// Stackline — Asistente comercial: estado de la conversación.
//
// Reductor PURO: recibe los eventos neutrales que devuelve el agente
// (POST /v1/agent/turn → { conversation_id, turn_id, events, state, usage }) y
// los convierte en lo que pinta el widget. Aquí no se calcula nada de negocio:
// precios, impuestos y totales llegan ya resueltos y formateados en el evento.
//
// Regla del panel: refleja la ÚLTIMA tarjeta recibida de cada tipo. La
// cotización no se reconstruye sumando líneas en el cliente.

/** Tarjetas que alimentan el panel de trabajo. */
export const CARDS = {
  PRODUCTOS: 'product_results',
  CLIENTE: 'customer',
  COTIZACION: 'quote_preview',
  ENVIADA: 'quote_sent',
  /** Compra leída de la foto de una factura: en revisión, registrada o descartada. */
  COMPRA: 'purchase_preview',
  /** Operación que propuso TINO (cobro, ajuste, traslado…): se confirma con un botón en el chat. */
  ESCRITURA: 'write_confirm',
};

const panelVacio = () => ({ products: null, customer: null, quote: null, sent: null, pdfUrl: null, purchase: null });

/**
 * @param {object} opts
 * @param {string} opts.saludo       primer mensaje del asistente (ya traducido)
 * @param {Array}  opts.sugerencias  pastillas iniciales [{ id, label }]
 */
export function estadoInicial({ saludo = '', sugerencias = [], conversationKey = null } = {}) {
  return {
    conversationKey,
    conversationId: null,
    seq: saludo ? 1 : 0,
    messages: saludo ? [{ id: 1, role: 'bot', text: saludo }] : [],
    choices: sugerencias,
    pending: false,
    /** null | 'retry' | 'forbidden' */
    error: null,
    /** El último cuerpo enviado: el reintento lo reenvía con la MISMA idempotency_key. */
    lastRequest: null,
    panel: panelVacio(),
    /** Primer clic de "Enviar al cliente": pide confirmación antes del turno. */
    confirmSend: false,
  };
}

function agregarMensaje(s, mensaje) {
  const seq = s.seq + 1;
  return { ...s, seq, messages: [...s.messages, { id: seq, ...mensaje }] };
}

/** Aplica los eventos de un turno. Un tipo o una tarjeta desconocidos se ignoran. */
export function aplicarEventos(state, events = [], avisar = avisoDesconocido) {
  let s = { ...state, panel: { ...state.panel }, choices: [] };
  for (const ev of events) {
    switch (ev?.type) {
      case 'text':
        if (ev.text) s = agregarMensaje(s, { role: 'bot', text: ev.text });
        break;
      case 'choices':
        s.choices = Array.isArray(ev.items) ? ev.items : [];
        break;
      case 'document':
        s.panel = { ...s.panel, pdfUrl: ev.document?.url ?? ev.url ?? null };
        break;
      case 'card':
        s = aplicarTarjeta(s, ev, avisar);
        break;
      default:
        avisar('evento', ev?.type);
    }
  }
  return s;
}

function aplicarTarjeta(s, ev, avisar) {
  const data = ev.data ?? {};
  switch (ev.card) {
    case CARDS.PRODUCTOS:
      return { ...s, panel: { ...s.panel, products: data.items ?? [] } };
    case CARDS.CLIENTE:
      return { ...s, panel: { ...s.panel, customer: data } };
    case CARDS.COTIZACION:
      // Reemplaza la anterior, y una cotización nueva todavía no está enviada.
      return { ...s, panel: { ...s.panel, quote: data, sent: null } };
    case CARDS.ENVIADA:
      return agregarMensaje({ ...s, panel: { ...s.panel, sent: data } }, { role: 'notice', data });
    case CARDS.ESCRITURA:
      return aplicarEscritura(s, data);
    case CARDS.COMPRA:
      // Descartada: sale del panel (el texto del turno ya lo dice).
      return { ...s, panel: { ...s.panel, purchase: data.status === 'discarded' ? null : data } };
    default:
      avisar('tarjeta', ev.card);
      return s;
  }
}

/** Propuestas que todavía dependen de un botón; el agente solo guarda una. */
const PROPUESTAS = ['pending', 'needs_auth'];

/**
 * La tarjeta de una operación propuesta vive en el chat, no en el panel: es
 * una pregunta al usuario en el hilo. El agente manda dos cosas:
 *
 *  - La tarjeta completa (trae `title`): entra al final del hilo. Si ya estaba,
 *    porque se volvió a pedir una que espera autorización, se mueve ahí en vez
 *    de duplicarse. Una propuesta nueva deja «ya no vigente» a la que seguía
 *    sin resolver; las que esperan autorización no se tocan.
 *  - Solo el estado: actualiza, por id, la tarjeta que ya está en el hilo.
 */
function aplicarEscritura(s, data) {
  const esEsta = (m) => m.role === 'confirm' && m.data?.id === data.id;
  if (!data.title) {
    return { ...s, messages: s.messages.map((m) => (esEsta(m) ? { ...m, data: fundir(m.data, data) } : m)) };
  }
  const anterior = s.messages.find(esEsta)?.data;
  const esPropuesta = PROPUESTAS.includes(data.status);
  const messages = s.messages.filter((m) => !esEsta(m)).map((m) => (
    esPropuesta && m.role === 'confirm' && PROPUESTAS.includes(m.data?.status)
      ? { ...m, data: { ...m.data, status: 'expired' } }
      : m));
  return agregarMensaje({ ...s, messages }, { role: 'confirm', data: fundir(anterior, data) });
}

/** El estado nuevo manda; de la autorización se conserva lo que no repite (el tope). */
function fundir(antes, data) {
  const authorization = antes?.authorization || data.authorization
    ? { authorization: { ...antes?.authorization, ...data.authorization } }
    : {};
  return { ...antes, message: null, reference: null, ...data, ...authorization };
}

function avisoDesconocido(clase, nombre) {
  // El contrato va a crecer: lo desconocido no rompe la UI, solo se registra.
  if (import.meta.env?.DEV) console.debug(`[asistente] ${clase} desconocido:`, nombre);
}

/**
 * Acciones:
 *   { type: 'enviar', request, textoUsuario?, imagenesUsuario? }
 *   { type: 'respuesta', response }
 *   { type: 'fallo', status }
 *   { type: 'pedirConfirmacion' } · { type: 'cancelarConfirmacion' }
 *   { type: 'restaurar', estado }
 *   { type: 'nueva', inicial }
 */
export function agentReducer(state, action) {
  switch (action.type) {
    case 'enviar': {
      if (state.pending) return state; // nunca dos turnos a la vez
      let s = { ...state, pending: true, error: null, choices: [], confirmSend: false, lastRequest: action.request };
      const imagenes = action.imagenesUsuario?.length ? { images: action.imagenesUsuario } : {};
      if (action.textoUsuario || imagenes.images) s = agregarMensaje(s, { role: 'user', text: action.textoUsuario ?? '', ...imagenes });
      return s;
    }
    case 'respuesta': {
      const r = action.response ?? {};
      const base = { ...state, pending: false, error: null, conversationId: r.conversation_id ?? state.conversationId };
      return aplicarEventos(base, r.events, action.avisar);
    }
    case 'fallo':
      return { ...state, pending: false, error: action.status === 403 ? 'forbidden' : 'retry' };
    case 'pedirConfirmacion':
      return { ...state, confirmSend: true };
    case 'cancelarConfirmacion':
      return { ...state, confirmSend: false };
    case 'restaurar':
      return { ...action.estado, pending: false };
    case 'nueva':
      return action.inicial;
    default:
      return state;
  }
}

/**
 * Qué muestra el panel de trabajo, derivado del estado. Una compra en
 * revisión manda: es el trabajo abierto y sus botones son los que importan.
 */
export function vistaPanel(panel) {
  if (panel.purchase?.status === 'draft') return 'compra';
  if (panel.quote) return 'cotizacion';
  if (panel.customer) return 'cliente';
  if (panel.products) return 'productos';
  if (panel.purchase) return 'compra';
  return 'vacio';
}

/** Hay una compra leída de una factura que todavía no se registró. */
export const hayCompraEnRevision = (state) => state.panel.purchase?.status === 'draft';

/** Hay una cotización armada que todavía no se envió. */
export const hayBorradorSinEnviar = (state) => Boolean(state.panel.quote && !state.panel.sent);

/** Hay operaciones de TINO esperando autorización: solo se registran desde esta conversación. */
export const hayEsperandoAutorizacion = (state) =>
  state.messages.some((m) => m.role === 'confirm' && m.data?.status === 'awaiting_auth');
