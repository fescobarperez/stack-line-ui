// Contabilidad se practica con la de ejemplo: se crea una cuenta, se registra
// una partida y se cierra un mes sin tocar la de la empresa.
import { ApiError } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { periodoDe, problemaDeFecha } from '../lib/periods.js';
import { COSTO, INVENTARIO, comprobacion, libroDeEjemplo, resultados } from './contaPractice.js';
import { centavos, pagina } from './practice.js';

/** Lo que la bodega de ejemplo tiene de menos que el libro. */
const FALTANTE = 340;
/** Lo que el ERP revisa antes de cerrar un mes. En el ejemplo no falta nada. */
const REVISIONES = ['not_ended', 'previous_open', 'broken_entries', 'open_shifts', 'sales_without_entry', 'payments_without_entry', 'fel_pending', 'bank_unreconciled'];

export function practicaAccounting({ t, session, logra }) {
  const libro = libroDeEjemplo(t);
  let ultima = null;   // la última partida registrada a mano, y lo que se mandó

  /** El período como lo da el ERP: se cierra el abierto más antiguo y se reabre el último cerrado. */
  const periodos = () => {
    const abiertos = libro.periodos.filter((p) => p.status === 'open');
    const cerrados = libro.periodos.filter((p) => p.status === 'closed');
    return libro.periodos.map((p) => ({
      ...p, entries: libro.partidas.filter((e) => e.periodId === p.id).length, canClose: p === abiertos.at(-1), canReopen: p === cerrados[0],
    }));
  };
  const cierre = (p) => {
    const { totalIncome, totalExpenses, netIncome } = resultados(libro, p.id);
    return {
      periodId: p.id, name: p.name, checks: REVISIONES.map((code) => ({ code, level: 'ok', count: 0, items: [] })),
      blocked: false, needsConfirmation: false, income: totalIncome, expenses: totalExpenses, result: netIncome, yearClose: null,
    };
  };
  const cuadre = (contra) => {
    const cuenta = (code) => libro.cuentas.find((c) => c.code === code);
    const inventario = cuenta(INVENTARIO);
    const otra = libro.cuentas.find((c) => c.id === Number(contra)) ?? cuenta(COSTO);
    const ledger = comprobacion(libro).rows.find((r) => r.accountId === inventario.id).closingDebit;
    return {
      ledger, warehouse: centavos(ledger - FALTANTE), inTransit: 0, difference: -FALTANTE, withoutCost: 0,
      accounts: [{ id: inventario.id, code: inventario.code, name: inventario.name }], choosable: true, counterpartId: otra.id, problem: null, last: null,
      lines: [{ code: otra.code, name: otra.name, debit: FALTANTE, credit: 0 }, { code: inventario.code, name: inventario.name, debit: 0, credit: FALTANTE }],
    };
  };

  return ({ path, method, body }) => {
    const [ruta, consulta] = path.split('?');
    const [, id, accion] = ruta.match(/^\/api\/accounting-periods\/(-\d+)\/(closing|close)$/) ?? [];
    const periodo = id && libro.periodos.find((p) => p.id === Number(id));
    if (method === 'GET') {
      if (periodo && accion === 'closing') return cierre(periodo);
      return {
        '/api/accounts': () => libro.cuentas,
        '/api/journal-entries': () => pagina(libro.partidas),
        '/api/accounting-periods': periodos,
        '/api/cost-centers': () => [],   // se practican en su pantalla
        '/api/accounting/inventory-check': () => cuadre(new URLSearchParams(consulta).get('counterpartId')),
      }[ruta]?.();
    }
    if (method === 'POST' && ruta === '/api/accounts') {
      let cuenta = libro.cuentas.find((c) => c.code === body.code);
      if (!cuenta) {
        const padre = libro.cuentas.find((c) => c.id === body.parentId);
        cuenta = { ...body, id: -1 - libro.cuentas.length, parentCode: padre?.code ?? null, active: true };
        libro.cuentas = [...libro.cuentas, cuenta].sort((a, b) => a.code.localeCompare(b.code));
      }
      logra('cuentaCreada');
      return cuenta;
    }
    if (method === 'POST' && ruta === '/api/journal-entries') {
      const codigo = (l) => libro.cuentas.find((c) => c.id === l.accountId)?.code;
      if (!body.lines?.length || !body.lines.every(codigo)) return undefined;
      // Dos toques seguidos no la registran dos veces.
      if (ultima?.pedida === JSON.stringify(body)) return ultima.partida;
      const suma = (k) => centavos(body.lines.reduce((s, l) => s + l[k], 0));
      if (suma('debit') !== suma('credit')) throw new ApiError(409, t('tour.accounting.unbalanced', 'La partida no cuadra: el débito y el crédito tienen que sumar lo mismo.'));
      if (problemaDeFecha(libro.periodos, body.entryDate)) throw new ApiError(409, t('tour.accounting.closedDate', 'Ese mes ya está cerrado.'));
      const partida = libro.asentar({ ...body, lineas: body.lines.map((l) => [codigo(l), l.debit, l.credit, { nota: l.description }]) });
      ultima = { pedida: JSON.stringify(body), partida };
      logra('partidaCreada');
      return partida;
    }
    const [, deshecha] = ruta.match(/^\/api\/journal-entries\/(EJ-\d+)\/reverse$/) ?? [];
    if (method === 'POST' && deshecha) {
      const original = libro.partidas.find((e) => e.id === deshecha);
      if (!original) return undefined;
      // Un segundo toque no la deshace dos veces.
      const ya = libro.partidas.find((e) => e.reversesEntryId === original.id);
      if (ya) return ya;
      if (original.entryType !== 'manual' || original.reversesEntryId) throw new ApiError(409, t('tour.accounting.cannotReverse', 'Esa partida no se puede revertir.'));
      original.status = 'void';
      return libro.asentar({
        entryDate: hoyISO(), entryType: 'manual', reversesEntryId: original.id, reference: original.reference,
        description: [t('tour.accounting.reversal', 'Reversión de {{text}}', { text: original.description }), body.reason].filter(Boolean).join(' · '),
        lineas: original.lines.map((l) => [l.accountCode, l.credit, l.debit, { nota: l.description }]),
      });
    }
    if (method === 'PUT' && accion === 'close' && periodos().find((p) => p.id === periodo?.id)?.canClose) {
      if (periodo.id === periodoDe(libro.periodos, hoyISO())?.id) return undefined;   // el de este mes no ha terminado
      Object.assign(periodo, { status: 'closed', closedAt: new Date().toISOString(), closedBy: session.user.name });
      logra('periodoCerrado');
      return periodo;
    }
    return undefined;
  };
}
