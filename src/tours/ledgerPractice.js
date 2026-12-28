// Quien ya tiene partidas ve su mayor de verdad: aquí no se guarda nada. Quien
// no, lo vería vacío: se le arma con la contabilidad de ejemplo.
import { comprobacion, libroDeEjemplo, mayor } from './contaPractice.js';

export function practicaLedger({ t, conEjemplos }) {
  if (!conEjemplos) return () => undefined;
  const libro = libroDeEjemplo(t);
  return ({ path, method }) => {
    if (method !== 'GET') return undefined;
    const [ruta, consulta] = path.split('?');
    const periodo = new URLSearchParams(consulta).get('periodId');
    if (ruta === '/api/accounting-periods') return libro.periodos;
    if (ruta === '/api/accounting/ledger/trial-balance') return comprobacion(libro, periodo);
    const [, cuenta] = ruta.match(/^\/api\/accounting\/ledger\/account\/(-\d+)$/) ?? [];
    return cuenta ? mayor(libro, cuenta, periodo) : undefined;
  };
}
