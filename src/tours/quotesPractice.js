// Una cotización de práctica completa: sale de los materiales de un proyecto de
// ejemplo, se le pone precio y plan de cobro, y el cliente la aprueba. No le
// llega nada a nadie.
import { sinPdf } from './practice.js';
import { obraDePractica } from './obraPractice.js';

export function practicaQuotes({ session, t, logra }) {
  const obra = obraDePractica({ session, t, logra });
  return (pedido) => {
    const ruta = pedido.path.split('?')[0];
    // Para elegir, solo los que tienen algo que cotizar.
    if (pedido.method === 'GET' && ruta === '/api/projects') return obra.porCotizar();
    if (/^\/api\/quotes\/-\d+\/pdf$/.test(ruta)) return sinPdf(t);
    return obra.contesta(pedido);
  };
}
