// Los proyectos de ejemplo que comparten las prácticas de Cotizaciones y
// Proyectos: una carpintería con uno en marcha, uno esperando respuesta y uno
// por cotizar. Los totales salen de las mismas cuentas que hace el ERP.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { IVA, centavos, ejemplos, pagina } from './practice.js';
import { cuentasDeEjemplo } from './carteraPractice.js';
import { bodegaDePractica } from './stockPractice.js';

const TABLERO = -1;
const BISAGRA = -2;
const JALADERA = -3;
const PINTURA = -4;
const BARNIZ = -5;

/** [nombre, categoría, costo, precio, mínimo, [en Central, en Norte], proveedores]. */
const deCarpinteria = (t) => () => ({
  categorias: [t('tour.projects.sampleCategory', 'Carpintería')],
  comunes: { itemType: 'raw_material' },
  productos: [
    [t('tour.projects.sampleBoard', 'Tablero de madera'), -1, 285, 0, 10, [60, 20], { [-1]: 285, [-2]: 298 }],
    [t('tour.projects.sampleHinge', 'Bisagra'), -1, 12, 0, 50, [200, 80], { [-1]: 12 }],
    [t('tour.projects.sampleHandle', 'Jaladera'), -1, 26, 0, 30, [90, 40], { [-2]: 26 }],
    [t('tour.projects.samplePaint', 'Pintura blanca'), -1, 195, 0, 5, [14, 6], { [-1]: 195, [-2]: 189 }],
    [t('tour.projects.sampleVarnish', 'Barniz'), -1, 165, 0, 5, [18, 9], { [-2]: 165 }],
  ],
});

const enDias = (n) => fechaISO(new Date(Date.now() + n * 86400000));
const sumar = (filas, de) => centavos(filas.reduce((s, f) => s + (Number(de(f)) || 0), 0));
const FIRMES = ['aprobada', 'convertida'];

/** Cuánto vale una cotización: materiales y cargos, más la ganancia, más el IVA. */
function cuentas({ items, charges, profitCalcType, profitValue }) {
  const subtotal = sumar(items, (i) => i.unitPrice);
  const cargos = charges.map((c) => ({ ...c, computedAmount: centavos(c.calcType === 'percent' ? (subtotal * c.value) / 100 : c.value) }));
  const gastos = sumar(cargos, (c) => c.computedAmount);
  const costo = centavos(subtotal + gastos);
  const ganancia = centavos(profitCalcType === 'percent' ? (costo * profitValue) / 100 : profitValue);
  const base = centavos(costo + ganancia);
  const tax = centavos((base * IVA) / 100);
  return { subtotal, cargos, gastos, costo, ganancia, base, tax, total: centavos(base + tax) };
}

/** La fecha de la cuota que va `n` períodos después de la primera. */
function vence(inicio, n, { frequency, everyDays }) {
  if (!inicio) return null;
  const [a, m, d] = inicio.split('-').map(Number);
  if (frequency !== 'mensual') return fechaISO(new Date(a, m - 1, d + n * ({ semanal: 7, quincenal: 15 }[frequency] ?? everyDays)));
  // El 31 no existe en todos los meses: cae el último día.
  return fechaISO(new Date(a, m - 1 + n, Math.min(d, new Date(a, m + n, 0).getDate())));
}

export function obraDePractica({ t, session, logra }) {
  const n = ejemplos(t);
  const bodega = bodegaDePractica(t, deCarpinteria(t));
  let clientes = [[n.tienda, '1234567-8'], [n.comedor, '8765432-1']]
    .map(([name, nit], i) => ({ id: -1 - i, name, nit, email: `cliente${i + 1}@example.com`, phone: '5555-0100', status: 'active' }));

  const proyecto = (id, clientId, name, status, desde, mas = {}) => (
    { id, code: `EJ-PRY-${-id}`, name, clientId, status, currency: 'GTQ', startDate: enDias(desde), committed: 0, invoiced: 0, costs: [], ...mas });
  let proyectos = [
    proyecto(-3, -2, t('tour.projects.sampleKitchen', 'Remodelación de cocina'), 'draft', -1),
    proyecto(-2, -1, t('tour.projects.sampleCounter', 'Mostrador nuevo'), 'draft', -6),
    proyecto(-1, -1, t('tour.projects.sampleShelves', 'Estantería del local'), 'open', -24, {
      committed: 650, invoiced: 7945,
      costs: [
        { id: -2, source: 'labor', refId: null, description: t('tour.projects.sampleHelper', 'Ayudante de instalación'), amount: 1350, costDate: enDias(-4), quantity: null, returned: null, paidWith: 'caja' },
        { id: -1, source: 'material', refId: TABLERO, description: `${bodega.producto(TABLERO).name} × 20`, amount: 5700, costDate: enDias(-9), quantity: 20, returned: 0, unit: 'Unidad', branchName: n.sucursal },
      ],
    }),
  ];

  const carpetas = [
    [-3, t('tour.projects.sampleFurniture', 'Muebles')], [-3, t('tour.projects.samplePainting', 'Pintura')],
    [-2, t('tour.projects.sampleCounter', 'Mostrador nuevo')], [-1, t('tour.projects.sampleShelf', 'Estantería')],
  ].map(([projectId, name], i) => ({ id: -1 - i, projectId, name, parentGroupId: null, sortOrder: i }));
  // `usado`: ya salió de bodega para el proyecto, así que no está por gastarse.
  let materiales = [
    [-3, -1, TABLERO, 8], [-3, -1, BISAGRA, 24], [-3, -1, JALADERA, 12], [-3, -2, PINTURA, 2], [-3, -2, BARNIZ, 1],
    [-2, -3, TABLERO, 4, -2], [-2, -3, BARNIZ, 2, -2],
    [-1, -4, TABLERO, 20, -1, true], [-1, -4, BARNIZ, 10, -1], [-1, -4, BISAGRA, 60, -1], [-1, -4, JALADERA, 30, -1],
  ].map(([projectId, groupId, productId, quantityPlanned, quoteId = null, usado = false], i) => (
    { id: -1 - i, projectId, groupId, productId, quantityPlanned, supplierId: null, quoteId, usado }));

  const costoDe = (m) => {
    const { cost, suppliers } = bodega.producto(m.productId);
    return suppliers.find((s) => s.supplierId === m.supplierId)?.unitCost ?? cost;
  };
  const importe = (m) => centavos(costoDe(m) * m.quantityPlanned);

  const linea = (id, productName, unitPrice) => ({ id, productId: null, productName, quantity: 1, uom: 'servicio', unitPrice, discount: 0, showToClient: true });
  let cotizaciones = [
    {
      id: -2, projectId: -2, status: 'enviada', sentVersion: 1, quoteDate: enDias(-5), validUntil: enDias(10),
      profitCalcType: 'percent', profitValue: 25, charges: [], items: [linea(-2, t('tour.projects.sampleCounter', 'Mostrador nuevo'), 1470)],
      terms: [], payments: [],
    },
    {
      id: -1, projectId: -1, status: 'aprobada', sentVersion: 1, quoteDate: enDias(-26), validUntil: enDias(-11),
      profitCalcType: 'percent', profitValue: 25, items: [linea(-1, t('tour.projects.sampleShelf', 'Estantería'), 8850)],
      charges: [{ id: -1, categoryId: -1, category: t('tour.projects.sampleLabor', 'Mano de obra'), operating: true, description: t('tour.projects.sampleInstall', 'Armado e instalación'), calcType: 'fixed', value: 2500, sortOrder: 0 }],
      terms: [], payments: [{ id: -1, amount: 7945, paymentDate: enDias(-22), method: 'transferencia', reference: 'EJ-1', receiptNumber: 'EJ-REC-1', quoteId: -1 }],
    },
  ];
  // La que se envió y la que ya se aprobó llevan su plan: mitad de anticipo y mitad al entregar.
  cotizaciones.forEach((c) => repartir(c, { installments: 1, frequency: 'mensual', startDate: c.quoteDate, advanceCalcType: 'percent', advanceValue: 50 }));

  /** Parte el total en cuotas iguales. Lo que sobra del redondeo va en la primera, para que sume exacto. */
  function repartir(c, { installments, startDate, advanceCalcType, advanceValue, ...cada }) {
    const { total } = cuentas(c);
    const anticipo = centavos(advanceCalcType === 'percent' ? (total * (advanceValue || 0)) / 100 : advanceValue);
    const resto = centavos(total - anticipo);
    if (resto <= 0) throw new ApiError(409, t('tour.quotes.advanceTooBig', 'El anticipo no puede cubrir el total de la cotización.'));
    const cuota = Math.floor((resto * 100) / installments + 1e-6) / 100;
    const partes = Array.from({ length: installments }, (_, i) => ({
      amount: i ? cuota : centavos(resto - cuota * (installments - 1)),
      notes: t('tour.quotes.sampleTerm', 'Cuota {{n}} de {{total}}', { n: i + 1, total: installments }),
    }));
    if (anticipo > 0) partes.unshift({ amount: anticipo, notes: t('tour.quotes.sampleAdvance', 'Anticipo') });
    c.terms = partes.map((p, i) => ({ ...p, id: c.id * 100 - i, sequence: i + 1, dueDate: vence(startDate, i, cada) }));
  }

  const cliente = (id) => clientes.find((c) => c.id === Number(id));
  const docNumber = (c) => `EJ-COT-${-c.id}`;
  const cotizacionDe = (c) => {
    const { base, tax, total, ganancia } = cuentas(c);
    const quien = cliente(proyectos.find((p) => p.id === c.projectId).clientId);
    return {
      ...c, docNumber: docNumber(c), partyType: 'client', clientId: quien.id, clientName: quien.name, clientNit: quien.nit, clientEmail: quien.email, clientContact: quien.phone,
      createdBy: session.user.name, priceDisplay: 'detailed', taxRate: IVA, profitAmount: ganancia, subtotal: base, tax, total, history: [],
    };
  };
  const resumenDe = (c) => {
    const { subtotal, cargos, gastos, costo, ganancia, base, tax, total } = cuentas(c);
    return {
      materialsCost: sumar(materiales.filter((m) => m.quoteId === c.id), importe), charges: cargos,
      fixedTotal: gastos, percentTotal: 0, operatingExpenses: gastos, operatingExpenseMode: gastos ? 'detailed' : 'single', operatingExpensePct: 0,
      subtotal, otherCharges: 0, subtotalCost: costo, operatingCost: costo, profitBase: costo, profitBaseMode: 'total_cost',
      profitCalcType: c.profitCalcType, profitValue: c.profitValue, profitAmount: ganancia, taxableSubtotal: base, manualAdjustment: 0, roundingAdjustment: 0,
      adjustedBase: base, taxRate: IVA, tax, total,
    };
  };
  const planDe = (c) => {
    const { total } = cuentas(c);
    const planTotal = sumar(c.terms, (x) => x.amount);
    const collected = sumar(c.payments, (x) => x.amount);
    return {
      quoteTotal: total, planTotal, remaining: centavos(total - planTotal), balanced: planTotal === total,
      collected, pending: Math.max(0, centavos(planTotal - collected)), terms: c.terms, payments: c.payments,
    };
  };

  const materialDe = (m) => {
    const { sku, name, unit } = bodega.producto(m.productId);
    const c = cotizaciones.find((x) => x.id === m.quoteId);
    return {
      ...m, sku, productName: name, uom: unit, unitCostSnapshot: costoDe(m), estimatedAmount: importe(m), supplierName: bodega.proveedor(m.supplierId)?.name ?? null,
      quoteStatus: c?.status ?? null, quoteDocNumber: c ? docNumber(c) : null,
    };
  };
  const materialesDe = (idProyecto) => {
    const suyos = materiales.filter((m) => m.projectId === idProyecto);
    return {
      projectId: idProyecto, estimatedCost: sumar(suyos, importe), materialCount: suyos.length,
      groups: carpetas.filter((g) => g.projectId === idProyecto).map((g) => {
        const dentro = suyos.filter((m) => m.groupId === g.id);
        return { ...g, materials: dentro.map(materialDe), estimatedCost: sumar(dentro, importe) };
      }),
      ungrouped: suyos.filter((m) => m.groupId == null).map(materialDe),
    };
  };

  const proyectoDe = (p) => {
    const suyas = cotizaciones.filter((c) => c.projectId === p.id).map((c) => ({ ...c, ...cuentas(c), firme: FIRMES.includes(c.status) }));
    const aprobadas = suyas.filter((c) => c.firme);
    const contracted = sumar(aprobadas, (c) => c.total);
    const executed = centavos(sumar(p.costs, (c) => c.amount) + sumar(aprobadas, (c) => c.gastos));
    const margin = centavos(contracted - executed);
    const porGastar = sumar(materiales.filter((m) => m.projectId === p.id && !m.usado), importe) + sumar(suyas.filter((c) => !c.firme), (c) => c.gastos) + p.committed;
    const projectedMargin = centavos(margin - porGastar);
    const porcentaje = (v) => (contracted ? centavos((v * 100) / contracted) : 0);
    const payments = suyas.flatMap((c) => c.payments);
    const collected = sumar(payments, (x) => x.amount);
    return {
      ...p, clientName: cliente(p.clientId).name, contracted, executed, margin, marginPct: porcentaje(margin), projectedMargin, projectedMarginPct: porcentaje(projectedMargin),
      collected, pendingToInvoice: centavos(contracted - p.invoiced), pendingToCollect: centavos(contracted - collected), payments, quoteCount: suyas.length,
      quotes: suyas.map((c) => ({
        quoteId: c.id, docNumber: docNumber(c), status: c.status, included: c.firme, operatingCost: c.costo, profitAmount: c.ganancia, subtotal: c.base,
        taxRate: IVA, tax: c.tax, total: c.total, materialsCost: resumenDe(c).materialsCost, charges: c.cargos, expenseTotal: c.costo,
      })),
    };
  };

  /** Arma la cotización con materiales del proyecto, que ya no se pueden usar en otra. */
  function cotizar(idProyecto, { lines, quoteDate, validUntil, profitCalcType, profitValue }) {
    const pedidos = lines.flatMap((l) => l.materialIds);
    const ya = materiales.find((m) => pedidos.includes(m.id) && m.quoteId != null);
    if (ya) return { quoteId: ya.quoteId };   // dos toques seguidos no crean dos
    const id = -1 - cotizaciones.length;
    const nombre = (l) => l.description || carpetas.find((g) => g.id === l.sourceGroupId)?.name || t('quotes.line', 'Línea');
    cotizaciones = [{
      id, projectId: idProyecto, status: 'borrador', sentVersion: 0, quoteDate, validUntil, profitCalcType, profitValue: Number(profitValue) || 0,
      items: lines.map((l, i) => linea(id * 100 - i, nombre(l), centavos(l.sellPrice))), charges: [], terms: [], payments: [],
    }, ...cotizaciones];
    materiales = materiales.map((m) => (pedidos.includes(m.id) ? { ...m, quoteId: id } : m));
    logra('cotizada');
    return { quoteId: id };
  }

  function crearProyecto({ name, clientId, startDate }) {
    const ya = proyectos.find((p) => p.name === name && p.clientId === clientId);
    if (ya) return proyectoDe(ya);
    const nuevo = { ...proyecto(-1 - proyectos.length, clientId, name, 'draft', 0), startDate: startDate || hoyISO() };
    proyectos = [nuevo, ...proyectos];
    logra('proyectoCreado');
    return proyectoDe(nuevo);
  }

  function deCotizacion(c, method, que, body) {
    if (method === 'GET') {
      // La mayoría no trae un diseño aprobado en el chat: así contesta el ERP.
      if (que === 'design') throw new ApiError(404, 'Sin diseño');
      return { '': cotizacionDe, charges: resumenDe, plan: planDe }[que]?.(c);
    }
    if (method === 'PUT' && que === 'status') {
      if (body.status === 'enviada' && c.status !== 'enviada') c.sentVersion += 1;
      c.status = body.status;
      const suyo = proyectos.find((p) => p.id === c.projectId);
      if (FIRMES.includes(c.status) && suyo.status === 'draft') suyo.status = 'open';
      return cotizacionDe(c);
    }
    if (method === 'POST' && que === 'plan/generate') { repartir(c, body); return planDe(c); }
    if (method === 'POST' && que === 'plan/terms') {
      const ultima = c.terms.at(-1);
      c.terms = [...c.terms, { ...body, id: (ultima?.id ?? c.id * 100 + 1) - 1, sequence: (ultima?.sequence ?? 0) + 1 }];
      return planDe(c);
    }
    const [, cuota] = que.match(/^plan\/terms\/(-\d+)$/) ?? [];
    if (method === 'DELETE' && cuota) { c.terms = c.terms.filter((x) => x.id !== Number(cuota)); return planDe(c); }
    return undefined;
  }

  function deProyecto(p, method, que, body) {
    if (method === 'GET') return { '': () => proyectoDe(p), materials: () => materialesDe(p.id) }[que]?.();
    if (method !== 'POST') return undefined;
    if (que === 'quotes') return cotizar(p.id, body);
    if (que !== 'materials') return undefined;
    const ya = materiales.find((m) => m.projectId === p.id && m.productId === body.productId && m.groupId == null);
    const nuevo = ya ?? { id: -1 - materiales.length, projectId: p.id, groupId: null, quoteId: null, usado: false, ...body };
    if (!ya) materiales = [...materiales, nuevo];
    logra('conMateriales');
    return materialDe(nuevo);
  }

  return {
    /** Los que todavía tienen materiales por cotizar. */
    porCotizar: () => proyectos.filter((p) => materiales.some((m) => m.projectId === p.id && m.quoteId == null)).map(proyectoDe),

    contesta({ path, method, body }) {
      const ruta = path.split('?')[0];
      if (method === 'GET') {
        if (ruta === '/api/projects') return proyectos.map(proyectoDe);
        if (ruta === '/api/clients') return pagina(clientes);
        // Aquí no se practican las solicitudes a proveedores.
        if (ruta === '/api/quotes') return pagina(path.includes('partyType=supplier') ? [] : cotizaciones.map(cotizacionDe));
        if (ruta === '/api/quotes/charge-categories') return [];
        if (ruta === '/api/cost-centers') return [];
        if (ruta === '/api/projects/expense-accounts') return cuentasDeEjemplo(t);
        if (ruta === '/api/cash-registers') return [];
      }
      if (method === 'POST' && ruta === '/api/projects') return cliente(body.clientId) && crearProyecto(body);
      if (method === 'POST' && ruta === '/api/clients') {
        const nuevo = clientes.find((c) => c.name === body.name) ?? { ...body, id: -1 - clientes.length };
        if (!clientes.includes(nuevo)) clientes = [...clientes, nuevo];
        return nuevo;
      }
      const [, cual, id, que = ''] = ruta.match(/^\/api\/(quotes|projects)\/(-\d+)(?:\/(.+))?$/) ?? [];
      const uno = cual && (cual === 'quotes' ? cotizaciones : proyectos).find((x) => x.id === Number(id));
      if (uno) return (cual === 'quotes' ? deCotizacion : deProyecto)(uno, method, que, body);
      return method === 'GET' ? bodega.lee(path) : undefined;
    },
  };
}
