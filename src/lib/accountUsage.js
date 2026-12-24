// Stackline — Dónde se usa una cuenta contable
//
// Lee la respuesta de `/api/accounts/{id}/usage` para explicar por qué una
// cuenta no se puede eliminar, suspender o volver agrupadora.

/** Los usos, con sus listas siempre presentes: el ERP no manda las vacías. */
export const usosDe = (uso) => (uso?.items ?? []).map((u) => ({ ...u, names: u.names ?? [], blocking: u.blocking ?? [] }));

/** Solo lo que usaría la cuenta en la siguiente partida, con los nombres que cuentan. */
export const usosQueDependen = (usos) => usos.filter((u) => u.blocking.length).map((u) => ({ ...u, names: u.blocking }));

/** Lo que impide volverla agrupadora: lo mismo, menos sus subcuentas (para eso se agrupa). */
export const usosQueExigenDetalle = (usos) => usosQueDependen(usos).filter((u) => u.kind !== 'subaccounts');

/** Un uso de la cuenta en una línea: «Plantillas de partidas: Venta de contado, …». */
export function textoUso(t, { kind, count, names }) {
  const cuales = names.join(', ');
  switch (kind) {
    case 'subaccounts': return t('accounting.usage.subaccounts', 'Subcuentas: {{cuales}}', { cuales });
    case 'movements': return t('accounting.usage.movements', 'Movimientos en partidas: {{n}}', { n: count });
    case 'templates': return t('accounting.usage.templates', 'Plantillas de partidas: {{cuales}}', { cuales });
    case 'bank_accounts': return t('accounting.usage.bankAccounts', 'Cuentas bancarias: {{cuales}}', { cuales });
    case 'budgets': return t('accounting.usage.budgets', 'Presupuestos: {{cuales}}', { cuales });
    case 'settings': {
      const ajuste = {
        bank_payments: t('accounting.usage.bankPayments', 'cobros por banco'),
        asset_disposal: t('accounting.usage.assetDisposal', 'baja de activos fijos'),
        year_close: t('accounting.usage.yearClose', 'cierre del ejercicio'),
      };
      return t('accounting.usage.settings', 'Configurada para: {{cuales}}', { cuales: names.map((n) => ajuste[n] ?? n).join(', ') });
    }
    default: return cuales;
  }
}
