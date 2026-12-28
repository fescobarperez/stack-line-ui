// Cliente HTTP base del ERP. Centraliza el token de sesión (JWT Bearer), el
// header multi-empresa y el manejo de errores. La URL del backend se resuelve
// por ruta a través del registro de microservicios (services.js).
import { resolveBaseUrl } from './services.js';
import { inicioPeticion, finPeticion, estaExenta } from './loading.js';
import i18n from 'i18next';

const TOKEN_KEY = 'maya_token';
const LOGIN_PATH = '/api/auth/login';

// Token JWT de la sesión activa. Lo guarda auth.js al hacer login.
export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

// Empresa (inquilino) activa. El backend la deriva del token; esto solo la deja
// disponible al front. Se llena en el login desde la respuesta del servidor.
export function currentCompanyId() {
  return sessionStorage.getItem('companyId') || '';
}

// Limpia la sesión y manda al login (p.ej. cuando el token expira → 401).
function clearSessionAndRedirect() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem('companyId');
  sessionStorage.removeItem('maya_session');
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ── Práctica (recorridos guiados) ───────────────────────────────────────────
let practica = null;

/**
 * Enciende la práctica: `responder({ path, method, body })` contesta sin salir
 * a la red. Si devuelve `undefined`, una lectura va al servidor y una escritura
 * se rechaza: practicando nunca se guarda nada, ni siquiera lo que se agregue
 * a la pantalla mañana. Devuelve la función que la apaga.
 *
 * Lo único que sale de verdad es lo que se pide con `fueraDePractica` (anotar que ya se vio el recorrido).
 */
export function iniciarPractica(responder) {
  const esta = { responder };
  practica = esta;
  return () => { if (practica === esta) practica = null; };
}

export const enPractica = () => practica != null;

const soloPractica = () => new ApiError(0, i18n.t('tour.notSaved', 'Estás practicando: esto no se guarda.'));

/** Lo que empezó en la práctica se responde ahí, y si ella terminó mientras tanto, ya no sigue. */
async function request(path, opts = {}) {
  const esta = practica;
  if (!esta || opts.fueraDePractica) return pedir(path, opts);
  const method = opts.method ?? 'GET';
  const respuesta = await esta.responder({ path, method, body: opts.body });
  if (respuesta !== undefined) return respuesta;
  if (method !== 'GET') throw soloPractica();
  const real = await pedir(path, opts);
  // Una venta de práctica a medio cobrar no puede seguir contra el servidor.
  if (practica !== esta) throw soloPractica();
  return real;
}

/**
 * @param {object}  opts
 * @param {boolean} opts.silent  Exime ESTA llamada del velo de carga. Para el
 *   caso puntual; si el endpoint siempre debe eximirse, va en RUTAS_EXENTAS
 *   de loading.js, que es donde se busca.
 * @param {AbortSignal} opts.signal  Para cortar la petición (p. ej. por tiempo
 *   límite). Una petición abortada se reporta como ApiError de estado 0.
 * @param {boolean} opts.blob  Devuelve el cuerpo como Blob en vez de JSON.
 */
async function pedir(path, {
  method = 'GET',
  body,
  headers,
  silent = false,
  signal,
  blob = false,
  timeoutMs = 30000,
} = {}) {
  const token = getToken();
  const conVelo = !silent && !estaExenta(path);
  const controller = new AbortController();
  const relayAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', relayAbort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  if (conVelo) inicioPeticion();
  try {
    const res = await fetch(`${resolveBaseUrl(path)}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body != null ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail;
      try { detail = await res.json(); } catch { detail = null; }
      // Token inválido/expirado en cualquier endpoint que no sea el propio login:
      // cerramos sesión y volvemos al login.
      if (res.status === 401 && path !== LOGIN_PATH) {
        clearSessionAndRedirect();
      }
      throw new ApiError(res.status, detail?.message || res.statusText);
    }
    if (res.status === 204) return null;
    // Archivos (el PDF de la cotización): se devuelven como Blob.
    return blob ? res.blob() : res.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const service = resolveBaseUrl(path) || 'mismo origen';
    if (error?.name === 'AbortError') {
      if (signal?.aborted) {
        throw new ApiError(0, i18n.t('api.laSolicitudFueCancelada', 'La solicitud fue cancelada.'));
      }
      throw new ApiError(0, i18n.t('api.laSolicitudATardoMasDe', 'La solicitud a {{service}} tardó más de {{valor}} segundos.', { service, valor: Math.round(timeoutMs / 1000) }));
    }
    throw new ApiError(0, i18n.t('api.noSePudoConectarConVerifica', 'No se pudo conectar con {{service}}. Verifica que el backend esté activo.', { service }));
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', relayAbort);
    // En `finally` para que un error tampoco deje el indicador encendido.
    if (conVelo) finPeticion();
  }
}

export const api = {
  get:  (path, opts)       => request(path, { ...opts }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  put:  (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  del:  (path, opts)       => request(path, { ...opts, method: 'DELETE' }),
};
