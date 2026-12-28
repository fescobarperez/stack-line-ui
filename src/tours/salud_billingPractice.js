// Tres citas atendidas sin cobrar: dos hermanos que paga su mamá y una de hoy.
// Se cobra sin tocar ningún turno de caja, y la factura no sale a la SAT.
import { clinicaDePractica } from './clinicaPractice.js';
import { centavos, ejemplos, pagina } from './practice.js';

export function practicaSaludBilling({ t, session, logra }) {
  const clinica = clinicaDePractica({ t, session });
  const n = ejemplos(t);
  const clientes = [
    { id: -12, name: n.tienda, nit: '1234567-8' },
    { id: -13, name: n.comedor, nit: '8765432-1' },
  ];
  const insumo = (productId, name, quantity, unitPrice) => ({ productId, name, unit: 'u', quantity, unitPrice, total: quantity * unitPrice });
  /** Lo que el médico registró en cada cita. */
  const insumos = {
    [-4]: [insumo(-1, t('tour.salud_billing.sampleMask', 'Mascarilla para nebulizar'), 1, 15), insumo(-2, t('tour.salud_billing.sampleSaline', 'Solución salina'), 2, 10)],
    [-1]: [insumo(-3, t('tour.clinic.syringe', 'Jeringa'), 1, 5), insumo(-4, t('tour.salud_billing.sampleBandage', 'Vendaje'), 1, 25)],
  };
  const cobradas = new Map();   // cita → su cobro

  const pagador = (cita) => clinica.pacientes().find((p) => p.id === cita.patientId).payer;
  const cola = () => clinica.citas().filter((c) => c.status === 'completada' && !cobradas.has(c.id))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const enCola = (c) => ({
    appointmentId: c.id, startsAt: c.startsAt, status: c.status, patientId: c.patientId, patientName: c.patientName, recordNumber: c.recordNumber,
    professionalId: c.professionalId, professionalName: c.professionalName, typeName: c.typeName, price: c.price,
    suppliesStatus: c.suppliesStatus, suppliesReady: true, encounterStatus: 'firmada', payerClientId: pagador(c)?.clientId, payerName: pagador(c)?.name,
  });
  const usado = (id) => (insumos[id] ?? []).reduce((s, x) => s + x.total, 0);

  const cuenta = (citas) => {
    // Primero quien paga, luego el paciente, y siempre consumidor final.
    const opciones = new Map();
    citas.forEach((c) => { const p = pagador(c); if (p) opciones.set(p.clientId, { clientId: p.clientId, name: p.name, nit: p.nit, kind: 'responsable' }); });
    citas.forEach((c) => opciones.set(c.patientId, { clientId: c.patientId, name: c.patientName, nit: 'CF', kind: 'paciente' }));
    const billToOptions = [...opciones.values(), { clientId: null, name: n.consumidor, nit: 'CF', kind: 'cf' }];
    return {
      appointments: citas.map((c) => ({
        appointmentId: c.id, startsAt: c.startsAt, status: c.status, patientId: c.patientId, patientName: c.patientName,
        typeId: c.typeId, typeName: c.typeName, professionalName: c.professionalName, price: c.price, packages: [],
        suppliesStatus: c.suppliesStatus, suppliesReady: true, supplies: insumos[c.id] ?? [], suppliesTotal: usado(c.id), encounterStatus: 'firmada',
      })),
      billTo: billToOptions[0], billToOptions, cashRegisterOpen: true, requireSuppliesClosed: true,
      canEditPrices: clinica.puede('salud_billing', 'editar'), credits: [], applyCreditDefault: false,
    };
  };

  const cobrar = (body) => {
    // Dos toques seguidos no cobran dos veces.
    const ya = cobradas.get(body.appointments[0].appointmentId);
    if (ya) return ya;
    const citas = body.appointments.map((x) => clinica.citas().find((c) => c.id === x.appointmentId));
    const { billToOptions } = cuenta(citas);
    const payments = body.payments ?? [];
    const aNombre = body.finalConsumer ? billToOptions.at(-1)
      : [...billToOptions, ...clientes.map((c) => ({ ...c, clientId: c.id }))].find((b) => b.clientId === body.billToClientId);
    const charges = body.appointments.map((x, i) => {
      const extras = x.extras.reduce((s, e) => s + e.quantity * (e.unitPrice ?? 0), 0);
      const total = centavos((x.price ?? citas[i].price) - (x.discount ?? 0) + usado(x.appointmentId) + extras);
      return { id: x.appointmentId, appointmentId: x.appointmentId, typeName: citas[i].typeName, method: 'venta', total, status: 'vigente' };
    });
    const hecho = {
      groupId: -1, saleId: -1, saleNumber: 'EJ-231', total: centavos(charges.reduce((s, c) => s + c.total, 0)), billToName: aNombre.name,
      paymentMethod: payments.length > 1 ? 'mixto' : body.paymentMethod, charges, payments, creditApplied: 0,
    };
    charges.forEach((c) => cobradas.set(c.appointmentId, hecho));
    logra('cobrada');
    return hecho;
  };

  return (pedido) => {
    const { path, method, body } = pedido;
    const [ruta, consulta] = path.split('?');
    const q = new URLSearchParams(consulta);
    if (method === 'GET') {
      if (ruta === '/api/salud/caja/queue') return cola().filter((c) => !q.get('professionalId') || c.professionalId === Number(q.get('professionalId'))).map(enCola);
      if (ruta === '/api/cash-points') return [];
      if (ruta === '/api/clients') return pagina(clientes.filter((c) => c.name.toLowerCase().includes((q.get('search') ?? '').toLowerCase())));
      return clinica.responde(pedido);
    }
    // La cuenta se pide con POST, pero solo se lee.
    if (method !== 'POST') return undefined;
    if (ruta === '/api/salud/caja/preview') {
      const citas = body.appointmentIds.map((id) => clinica.citas().find((c) => c.id === id));
      return citas.every(Boolean) ? cuenta(citas) : undefined;
    }
    if (ruta !== '/api/salud/caja/charge' || !body.appointments?.every((a) => clinica.citas().some((c) => c.id === a.appointmentId))) return undefined;
    return cobrar(body);
  };
}
