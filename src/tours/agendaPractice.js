// La agenda de ejemplo: se le da cita a una paciente y se marca que otro llegó.
// A nadie se le manda un recordatorio.
import { ejemplos } from './practice.js';
import { clinicaDePractica } from './clinicaPractice.js';

export function practicaAgenda({ t, session, logra }) {
  const clinica = clinicaDePractica({ t, session });

  /** Los insumos de una cita: el médico los registra después de atender. */
  const insumos = (cita) => {
    const items = cita.suppliesStatus !== 'registrados' ? [] : [{
      id: -1, productId: -1, sku: 'EJ-JER', productName: t('tour.clinic.syringe', 'Jeringa'), unit: 'u', usesLots: false, vaccine: false,
      quantity: 1, unitPrice: 5, total: 5, unitCost: 1.8, branchId: -1, branchName: ejemplos(t).sucursal, locationId: null, used: true,
    }];
    return {
      appointmentId: cita.id, appointmentStatus: cita.status, status: cita.suppliesStatus, editable: cita.suppliesStatus === 'pendiente',
      canReopen: false, charged: false, closedByName: null, closedAt: cita.endsAt, defaultBranchId: -1, defaultBranchName: ejemplos(t).sucursal,
      items, total: items.length ? 5 : 0, cost: items.length ? 1.8 : 0, kitPending: 0,
    };
  };

  return (pedido) => {
    const { path, method, body } = pedido;
    const ruta = path.split('?')[0];
    if (method === 'POST' && ruta === '/api/salud/appointments' && body.patientId < 0) {
      const cita = clinica.agendar(body);
      logra('agendada');
      return cita;
    }
    if (method === 'GET' && ruta === '/api/branches') return [{ id: -1, code: 'EJ', name: ejemplos(t).sucursal, active: true }];
    if (method === 'GET' && ruta === '/api/stock/locations') return [];
    const [, id, parte] = ruta.match(/^\/api\/salud\/appointments\/(-\d+)\/(status|supplies)$/) ?? [];
    const cita = id && clinica.citas().find((c) => c.id === Number(id));
    if (!cita) return clinica.responde(pedido);
    if (method === 'GET' && parte === 'supplies') return insumos(cita);
    if (method !== 'POST' || parte !== 'status') return undefined;
    const nueva = clinica.cambiarEstado(cita.id, body.status);
    if (nueva.status === 'en_sala') logra('llego');
    return nueva;
  };
}
