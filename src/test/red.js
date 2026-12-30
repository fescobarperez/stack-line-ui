// Una red simulada para probar una pantalla con sus pedidos de verdad.
import { vi } from 'vitest';

/**
 * `contesta(ruta, method, body, consulta)` da la respuesta; sin ella, una lista vacía.
 * Lo que lance se contesta como error del ERP. Devuelve lo que se escribió.
 */
export function red(contesta) {
  const escrito = [];
  vi.stubGlobal('fetch', vi.fn(async (url, { method = 'GET', body } = {}) => {
    const { pathname: ruta, searchParams: consulta } = new URL(String(url), 'http://erp');
    const datos = typeof body === 'string' ? JSON.parse(body) : null;
    if (method !== 'GET') escrito.push({ method, ruta, body: datos });
    try {
      return new Response(JSON.stringify(contesta(ruta, method, datos, consulta) ?? []), { status: 200 });
    } catch (e) {
      return new Response(JSON.stringify({ message: e.message }), { status: 409 });
    }
  }));
  return escrito;
}
