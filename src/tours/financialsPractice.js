// Quien ya tiene partidas ve sus estados de verdad: aquí no se guarda nada.
// Quien no, los vería vacíos: se le arman con la contabilidad de ejemplo.
import { balanceGeneral, libroDeEjemplo, resultados } from './contaPractice.js';

export function practicaFinancials({ t, conEjemplos }) {
  if (!conEjemplos) return () => undefined;
  const libro = libroDeEjemplo(t);
  return ({ path, method }) => {
    if (method !== 'GET') return undefined;
    const [ruta, consulta] = path.split('?');
    const periodo = new URLSearchParams(consulta).get('periodId');
    return {
      '/api/accounting-periods': () => libro.periodos,
      '/api/accounting/income-statement': () => resultados(libro, periodo),
      '/api/accounting/balance-sheet': () => balanceGeneral(libro, periodo),
    }[ruta]?.();
  };
}
