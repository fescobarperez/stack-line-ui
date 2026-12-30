// Configuración se practica sobre los valores de la empresa, que solo se leen:
// lo que se guarda se contesta aquí y no llega a ningún lado.

export function practicaConfig({ logra }) {
  return ({ path, method, body }) => {
    if (method !== 'PUT') return undefined;
    const ruta = path.split('?')[0];
    const [, clave] = ruta.match(/^\/api\/settings\/([^/]+)$/) ?? [];
    if (clave) { logra('configGuardada'); return { settingKey: decodeURIComponent(clave), ...body }; }
    if (ruta === '/api/company/invoice-designs') return { areas: body.areas };
    if (ruta !== '/api/company/mail-settings') return undefined;
    // La contraseña no se devuelve: solo si la hay.
    const { password, ...correo } = body;
    return { ...correo, hasPassword: Boolean(password) };
  };
}
