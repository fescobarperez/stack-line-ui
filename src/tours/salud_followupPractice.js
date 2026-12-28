// Cuatro controles de ejemplo, dos ya vencidos. Se anota cómo sigue un
// paciente: a nadie se le escribe ni cambia el caso de nadie.
import { todayGt, toInstant } from '../lib/agenda.js';
import { catalogoDeEjemplo, controlesDeEjemplo, permisosDe } from './clinicaPractice.js';

export function practicaSaludFollowup({ t, session, logra }) {
  const puede = permisosDe(session);
  const controles = controlesDeEjemplo(t, puede);
  return ({ path, method, body }) => {
    const [ruta, consulta] = path.split('?');
    const q = new URLSearchParams(consulta);
    if (method === 'GET' && ruta === '/api/salud/professionals') return catalogoDeEjemplo(t).profesionales;
    if (method === 'GET' && ruta === '/api/salud/follow-ups') {
      return controles.filter((c) => c.daysLeft <= Number(q.get('days') ?? 30) && (!q.get('professionalId') || c.professionalId === Number(q.get('professionalId'))))
        .map((c) => ({ ...c }));
    }
    const [, id] = ruta.match(/^\/api\/salud\/follow-ups\/(-\d+)\/feedback$/) ?? [];
    const control = method === 'POST' && controles.find((c) => c.id === Number(id));
    if (!control) return undefined;
    control.answered = true;
    // Qué contestó solo lo ve quien puede ver el expediente clínico.
    if (puede('clinical_record', 'ver')) {
      const at = toInstant(todayGt(), '12:00');
      Object.assign(control, { feeling: body.feeling, feelingNote: body.note, feelingAt: at,
        answers: [...control.answers, { source: 'recepcion', feeling: body.feeling, note: body.note, at }] });
    }
    logra('registrada');
    return { id: control.id, patientId: control.patientId, patientName: control.patientName, dueOn: control.dueOn, status: 'pendiente', feeling: body.feeling };
  };
}
