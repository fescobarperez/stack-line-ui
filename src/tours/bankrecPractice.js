// Conciliación se practica con las cuentas de banco de ejemplo.
import { hoyISO } from '../lib/fechas.js';
import { saldoAl } from '../lib/movimientosBanco.js';
import { bancosDeEjemplo } from './bancosPractice.js';
import { haceDias } from './carteraPractice.js';
import { planDeEjemplo } from './contaPractice.js';
import { centavos } from './practice.js';

export function practicaBankrec({ t, logra }) {
  const bancos = bancosDeEjemplo(t);
  const conciliar = (id, bankAccountId, statementDate, bookBalance, bankBalance, notes = null) => {
    const difference = centavos(bankBalance - bookBalance);
    return { id, bankAccountId, statementDate, bookBalance, bankBalance, difference, status: difference === 0 ? 'reconciled' : 'open', notes };
  };
  let hechas = [
    conciliar(-1, -1, haceDias(65), 21840, 21840),
    conciliar(-2, -1, haceDias(35), 25075, 25000, t('tour.bankrec.sampleNote', 'Faltaba anotar una comisión')),
    conciliar(-3, -1, haceDias(34), 25000, 25000),
  ];

  // La última de cada cuenta va con sus datos, como en el ERP.
  const ultimaDe = (id) => ordenadas(id)[0];
  const ordenadas = (id) => hechas.filter((r) => r.bankAccountId === id).sort((a, b) => b.statementDate.localeCompare(a.statementDate) || a.id - b.id);
  const cuentas = () => bancos.cuentas.map((c) => {
    const u = ultimaDe(c.id);
    return { ...c, lastStatementDate: u?.statementDate ?? null, lastStatementBalance: u?.bankBalance ?? null, lastDifference: u?.difference ?? null };
  });

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET' && ruta === '/api/bank-accounts') return cuentas();
    if (method === 'GET' && ruta === '/api/accounts') return planDeEjemplo(t);
    const [, id, que] = ruta.match(/^\/api\/bank-accounts\/(-\d+)\/(movements|reconciliations)$/) ?? [];
    const cuenta = id && bancos.cuenta(id);
    if (!cuenta) return undefined;
    if (method === 'GET') return que === 'movements' ? bancos.movimientos(id) : ordenadas(cuenta.id);
    if (method !== 'POST') return undefined;
    if (que === 'movements') return bancos.anotar(id, body);
    // Se compara con lo que había en libros ese día, no con lo de hoy.
    const dia = body.statementDate || hoyISO();
    const nueva = conciliar(-1 - hechas.length, cuenta.id, dia, saldoAl(cuenta.balance, bancos.movimientos(id), dia), Number(body.bankBalance), body.notes ?? null);
    // Dos toques seguidos no la registran dos veces.
    const [ultima] = hechas.slice(-1);
    const repetida = ultima.bankAccountId === nueva.bankAccountId && ultima.statementDate === nueva.statementDate && ultima.bankBalance === nueva.bankBalance;
    if (!repetida) {
      hechas = [...hechas, nueva];
      if (nueva.status === 'reconciled') bancos.marcar(cuenta.id, dia);
    }
    logra('conciliada');
    return repetida ? ultima : nueva;
  };
}
