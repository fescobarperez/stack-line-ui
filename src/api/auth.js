// Autenticación real contra el backend. Hace login, guarda el token JWT y arma
// el objeto de sesión que consume la UI (App.jsx / main.jsx).
import { api } from './client.js';

const TOKEN_KEY = 'maya_token';

// Iniciales a partir del nombre para el avatar (máx 2 letras).
function initialsFrom(name) {
  return (name || '')
    .split(/\s+/)
    .filter(Boolean)
    .map(p => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2) || 'US';
}

// Traduce la respuesta del backend al shape de sesión que espera la UI.
function toSession({ token, user, enabledModules }, companyCode) {
  return {
    token,
    // Módulos del plan de la empresa (ver lib/modules.js).
    enabledModules: Array.isArray(enabledModules) ? enabledModules : null,
    user: {
      id: user.id,
      name: user.name,
      initials: initialsFrom(user.name),
      email: user.email,
      role: user.roleName || 'Usuario',
      perms: user.permissions || [],
      // Nivel de autoridad: nulo = no aprueba nada. La UI oculta la bandeja.
      authLevelId: user.authLevelId ?? null,
      authLevelName: user.authLevelName || null,
      authLevelRank: user.authLevelRank ?? null,
      branch: '',
    },
    company: {
      id: user.companyId,
      code: companyCode,
      name: user.companyName,
      tier: '',
    },
  };
}

/** El catálogo de permisos del ERP: acciones y opciones del menú por sección. */
export const getPermissionCatalog = () => api.get('/api/auth/permission-catalog');

/**
 * La empresa de un código, antes de entrar: `{ name, environment }`. El ambiente
 * lo dice el servidor y viene vacío en producción. 404 si el código no existe.
 */
export const lookupCompany = (code, opts) => api.get(`/api/auth/company?code=${encodeURIComponent(code)}`, opts);

/** Pide el enlace para recuperar la contraseña. `{ byEmail }`: si la empresa puede mandarlo por correo. */
export const requestPasswordReset = ({ companyCode, email }) =>
  api.post('/api/auth/password-reset', { companyCode: companyCode.trim().toUpperCase(), email: email.trim() });

export async function login({ companyCode, email, password }) {
  const code = companyCode.trim().toUpperCase();
  const res = await api.post('/api/auth/login', { companyCode: code, email: email.trim(), password });
  sessionStorage.setItem(TOKEN_KEY, res.token);
  sessionStorage.setItem('companyId', String(res.user.companyId));
  return toSession(res, code);
}

/** Usuario de la sesión activa. Lo usan el POS y Caja para saber de quién es el turno. */
export function sessionUser() {
  try { return JSON.parse(sessionStorage.getItem('maya_session'))?.user || null; } catch { return null; }
}

/** Empresa de la sesión activa. La usa el encabezado de los documentos impresos. */
export function sessionCompany() {
  try { return JSON.parse(sessionStorage.getItem('maya_session'))?.company || null; } catch { return null; }
}

export function logout() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem('companyId');
  sessionStorage.removeItem('maya_session');
}
