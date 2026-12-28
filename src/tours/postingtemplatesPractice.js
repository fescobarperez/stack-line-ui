// Partidas automáticas se practica con las plantillas de una empresa de
// ejemplo. La prueba en vivo da lo mismo que daría el ERP: los montos de
// ejemplo de la operación, repartidos como diga la plantilla.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { BANCOS, CAJA, INVENTARIO, POR_FACTURAR, VENTAS, planDeEjemplo } from './contaPractice.js';
import { centavos } from './practice.js';

export function practicaPostingtemplates({ t, logra }) {
  const cuentas = planDeEjemplo(t);
  const cuenta = (code) => cuentas.find((c) => c.code === code);
  const [ventas, cobros, compras] = [t('tour.postingtemplates.groupSales', 'Ventas'), t('tour.postingtemplates.groupCash', 'Cobros y pagos'), t('tour.postingtemplates.groupPurchases', 'Compras')];
  const total = { key: 'total', label: t('tour.postingtemplates.total', 'Total') };
  const base = { key: 'base', label: t('tour.postingtemplates.base', 'Base sin IVA') };
  const iva = { key: 'iva', label: t('tour.postingtemplates.tax', 'IVA') };
  const monto = { key: 'monto', label: t('tour.postingtemplates.amount', 'Monto') };
  const venta = { group: ventas, amounts: [total, base, iva], documentAccount: null, example: { total: 112, base: 100, iva: 12 } };
  const dinero = { group: cobros, amounts: [monto], documentAccount: t('tour.postingtemplates.cashAccount', 'Caja o banco'), example: { monto: 100 } };
  const casos = [
    { code: 'pos.venta.contado', name: t('tour.postingtemplates.cashSale', 'Venta de contado'), ...venta },
    { code: 'pos.venta.credito', name: t('tour.postingtemplates.creditSale', 'Venta al crédito'), ...venta },
    { code: 'cxc.cobro', name: t('tour.postingtemplates.collection', 'Cobro de cliente'), ...dinero },
    { code: 'cxp.pago', name: t('tour.postingtemplates.payment', 'Pago a proveedor'), ...dinero },
    {
      code: 'compra.recepcion', name: t('tour.postingtemplates.receipt', 'Entrada de mercadería por compra'), group: compras, documentAccount: null,
      amounts: [{ key: 'costo', label: t('tour.postingtemplates.cost', 'Costo de lo recibido') }], example: { costo: 100 },
    },
  ];
  const caso = (code) => casos.find((c) => c.code === code);
  /** Una plantilla: `lineas` son [lado, código de la cuenta, montos, si usa la cuenta del documento]. */
  const plantilla = (id, useCase, lineas) => ({
    id, useCase, name: caso(useCase).name, description: '', active: true, version: 1, used: true,
    lines: lineas.map(([side, code, amounts, usesDocumentAccount = false], i) => ({ id: -1 - i, position: i + 1, side, accountId: cuenta(code).id, usesDocumentAccount, amounts, description: '', useCostCenter: true })),
  });
  const debe = (...linea) => ['debit', ...linea];
  const haber = (...linea) => ['credit', ...linea];
  let plantillas = [
    plantilla(-1, 'pos.venta.contado', [debe(CAJA, ['total']), haber(VENTAS, ['base']), haber('210201', ['iva'])]),
    plantilla(-2, 'pos.venta.credito', [debe('110201', ['total']), haber(VENTAS, ['base']), haber('210201', ['iva'])]),
    plantilla(-3, 'cxc.cobro', [debe(BANCOS, ['monto'], true), haber('110201', ['monto'])]),
    plantilla(-4, 'cxp.pago', [debe('210101', ['monto']), haber(BANCOS, ['monto'], true)]),
    plantilla(-5, 'compra.recepcion', [debe(INVENTARIO, ['costo']), haber(POR_FACTURAR, ['costo'])]),
  ];
  /** Qué plantilla usa cada operación. */
  const reglas = new Map(plantillas.map((p) => [p.useCase, { templateId: p.id, active: true }]));

  const conDetalle = (p) => ({
    ...p, useCaseName: caso(p.useCase).name, associatedTo: reglas.get(p.useCase).templateId === p.id ? caso(p.useCase).name : null,
    lines: p.lines.map((l) => { const c = cuentas.find((x) => x.id === l.accountId); return { ...l, accountCode: c?.code ?? null, accountName: c?.name ?? null }; }),
  });
  const listaDeReglas = () => casos.map((c) => {
    const { templateId, active } = reglas.get(c.code);
    return { useCase: c.code, useCaseName: c.name, group: c.group, templateId, templateName: plantillas.find((p) => p.id === templateId)?.name ?? null, active };
  });

  const probar = ({ useCase, lines }) => {
    const c = caso(useCase);
    if (!c) return undefined;
    const errors = [];
    if (!['debit', 'credit'].every((lado) => lines.some((l) => l.side === lado))) errors.push(t('tour.postingtemplates.needsBoth', 'La plantilla necesita al menos una línea al débito y una al crédito.'));
    lines.forEach((l, i) => {
      if (l.accountId == null && !l.usesDocumentAccount) errors.push(t('tour.postingtemplates.needsAccount', 'Línea {{n}}: elige la cuenta.', { n: i + 1 }));
      if (!l.amounts.length) errors.push(t('tour.postingtemplates.needsAmount', 'Línea {{n}}: elige el monto.', { n: i + 1 }));
    });
    const filas = errors.length ? [] : lines.map((l) => {
      const valor = centavos(l.amounts.reduce((s, k) => s + c.example[k], 0));
      const de = cuentas.find((x) => x.id === l.accountId);
      return {
        side: l.side, accountCode: de?.code ?? null, accountName: de?.name ?? null, documentAccount: l.usesDocumentAccount,
        debit: l.side === 'debit' ? valor : 0, credit: l.side === 'credit' ? valor : 0, description: l.description || t('tour.postingtemplates.example', '{{name}} de ejemplo', { name: c.name }),
      };
    });
    const suma = (k) => centavos(filas.reduce((s, f) => s + f[k], 0));
    const [totalDebit, totalCredit] = [suma('debit'), suma('credit')];
    if (!errors.length && totalDebit !== totalCredit) {
      errors.push(t('tour.postingtemplates.unbalanced', 'La plantilla no cuadra: con montos de ejemplo da débitos {{debe}} contra créditos {{haber}}. Revisa qué monto lleva cada línea.',
        { debe: totalDebit.toFixed(2), haber: totalCredit.toFixed(2) }));
    }
    return { lines: filas, totalDebit, totalCredit, balanced: totalDebit === totalCredit && totalDebit > 0, errors, amounts: c.example };
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      return {
        '/api/accounts': () => cuentas,
        '/api/accounting/use-cases': () => casos,
        '/api/accounting/journal-templates': () => plantillas.map(conDetalle),
        '/api/accounting/posting-rules': listaDeReglas,
      }[ruta]?.();
    }
    if (method === 'POST' && ruta === '/api/accounting/journal-templates/preview') return probar(body.template);
    if (method === 'POST' && ruta === '/api/accounting/journal-templates' && caso(body.useCase)) {
      const ya = plantillas.find((p) => p.name === body.name && p.useCase === body.useCase && !p.used);
      const nueva = ya ?? { ...body, id: -1 - plantillas.length, version: 1, used: false };
      if (!ya) plantillas = [nueva, ...plantillas];
      logra('plantillaGuardada');
      return conDetalle(nueva);
    }
    const [, codigo] = ruta.match(/^\/api\/accounting\/posting-rules\/(.+)$/) ?? [];
    if (method === 'PUT' && codigo && plantillas.some((p) => p.id === body.templateId && p.useCase === decodeURIComponent(codigo))) {
      const useCase = decodeURIComponent(codigo);
      // Prender o apagar la que ya estaba no es cambiarla.
      if (reglas.get(useCase).templateId !== body.templateId) logra('plantillaAsociada');
      reglas.set(useCase, { templateId: body.templateId, active: body.active !== false });
      return listaDeReglas().find((r) => r.useCase === useCase);
    }
    return undefined;
  };
}
