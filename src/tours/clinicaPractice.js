// La clínica de ejemplo que comparten las prácticas de Salud: sus
// profesionales, sus pacientes y la agenda de estos días. Abrir un expediente
// de verdad queda en su bitácora, así que en la práctica solo se abren estos.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { addDays, gtDate, minToHhmm, toInstant, todayGt } from '../lib/agenda.js';
import { ageFrom, hasPerm } from '../lib/patients.js';
import { pagina } from './practice.js';

/** La paciente con historia, la doctora y la cita que llega hoy: los que el recorrido elige por la persona. */
export const CARMEN = { id: -1, name: 'Carmen López', recordNumber: 'EJ-EXP-1', phone: '5555-0121' };
export const DOCTORA = -1;
export const CITA_DE_HOY = -2;

const DIAS = [1, 2, 3, 4, 5, 6, 7];
const ABRE = 8 * 60;
const CIERRA = 17 * 60;
const CADA = 30;
/** A qué puede pasar una cita. Las mismas reglas que AgendaRules en el ERP. */
const SIGUE = {
  solicitada: ['confirmada', 'en_sala', 'cancelada', 'no_asistio'], confirmada: ['en_sala', 'cancelada', 'no_asistio'],
  en_sala: ['en_atencion', 'cancelada'], en_atencion: ['completada'],
};
const alMediodia = (iso) => toInstant(iso, '12:00');
const nuevoId = (filas) => Math.min(0, ...filas.map((f) => f.id)) - 1;

/** Lo que puede hacer quien practica: solo ve lo que le toca, igual que de verdad. */
export const permisosDe = (session) => (clave, accion) => hasPerm(session?.user?.perms ?? ['*'], clave, accion);

/** Todos los días se atiende: la práctica tiene que servir también en domingo. */
export const catalogoDeEjemplo = (t) => ({
  profesionales: [
    [-1, t('tour.clinic.doctor', 'Dra. Lucía Herrera'), t('tour.clinic.general', 'Medicina general')],
    [-2, t('tour.clinic.doctor2', 'Dr. Mario Paz'), t('tour.clinic.nutrition', 'Nutrición')],
  ].map(([userId, name, specialty]) => ({
    userId, name, specialty, email: null, configured: true, active: true, licenseNumber: null, color: null,
    schedule: DIAS.map((weekday) => ({ weekday, start: `${minToHhmm(ABRE)}:00`, end: `${minToHhmm(CIERRA)}:00`, resourceId: userId })),
  })),
  consultorios: [-1, -2].map((id) => ({ id, name: t('tour.clinic.room', 'Consultorio {{n}}', { n: -id }), kind: 'consultorio', branchId: -1, active: true })),
  tipos: [
    [-1, t('tour.clinic.visit', 'Consulta general'), 30, 200],
    [-2, t('tour.clinic.checkup', 'Control'), 30, 120],
    [-3, t('tour.clinic.nutritionVisit', 'Plan de nutrición'), 60, 250],
  ].map(([id, name, durationMinutes, price]) => ({ id, name, durationMinutes, price, color: null, requiresResource: false, active: true, kitSize: 0 })),
});

/** Quien paga las consultas de Sofía y Diego. */
export const MAMA = { clientId: -11, name: 'Andrea Méndez', nit: '3456789-0', phone: '5555-0125' };

function pacientesDeEjemplo() {
  const año = Number(todayGt().slice(0, 4));
  return [
    [CARMEN.name, 'F', '1961-03-12', '5555-0121'], ['Jorge Pérez', 'M', '1984-08-30', '5555-0122'],
    ['Marta Ruiz', 'F', '1992-11-05', '5555-0123'], ['Luis Gómez', 'M', '1975-01-22', '5555-0124'],
    ['Sofía Méndez', 'F', `${año - 9}-04-20`, MAMA.phone], ['Diego Méndez', 'M', `${año - 6}-09-14`, MAMA.phone],
  ].map(([name, sex, birthDate, phone], i) => ({
    id: -1 - i, recordNumber: `EJ-EXP-${i + 1}`, name, sex, birthDate, phone, age: ageFrom(birthDate, todayGt()),
    docType: null, docNumber: null, nit: 'CF', email: null, status: 'activo', payer: i > 3 ? MAMA : null,
  }));
}

/** Los controles que todavía no tienen cita. `dias` es cuánto falta: negativo si ya pasó. */
export function controlesDeEjemplo(t, puede) {
  const { profesionales, tipos } = catalogoDeEjemplo(t);
  const pacientes = pacientesDeEjemplo();
  const clinico = puede('clinical_record', 'ver');
  return [
    [-1, -5, -1, t('tour.clinic.pressure', 'Presión alta'), 'enviado', null],
    [-4, -2, -1, t('tour.clinic.back', 'Dolor de espalda'), null, null],
    [-6, 3, -1, t('tour.clinic.asthma', 'Asma'), 'enviado', 'mejor'],
    [-3, 20, -2, t('tour.clinic.diet', 'Cambio de alimentación'), null, null],
  ].map(([patientId, dias, professionalId, caso, reminderStatus, feeling], i) => {
    const p = pacientes.find((x) => x.id === patientId);
    return {
      id: -1 - i, patientId, patientName: p.name, patientPhone: p.phone, recordNumber: p.recordNumber,
      professionalId, professionalName: profesionales.find((x) => x.userId === professionalId).name, typeId: -2, typeName: tipos[1].name,
      dueOn: addDays(todayGt(), dias), daysLeft: dias, reminderStatus, reminderSentAt: reminderStatus && alMediodia(addDays(todayGt(), -1)),
      answered: Boolean(feeling), caseId: -1 - i, caseTitle: clinico ? caso : null, notes: null,
      answeredByWhatsapp: Boolean(feeling),
      feeling: clinico ? feeling : null, feelingAt: null, feelingNote: null,
      answers: clinico ? (feeling ? [{ source: 'tino', feeling, at: alMediodia(addDays(todayGt(), -1)) }] : []) : null,
    };
  });
}

export function clinicaDePractica({ t, session }) {
  const { profesionales, consultorios, tipos } = catalogoDeEjemplo(t);
  const hoy = todayGt();
  let pacientes = pacientesDeEjemplo();

  const armar = ({ id, patientId, professionalId, typeId, dia, hora, status, ...resto }) => {
    const p = pacientes.find((x) => x.id === patientId);
    const doctor = profesionales.find((x) => x.userId === professionalId);
    const tipo = tipos.find((x) => x.id === typeId);
    const startsAt = new Date(toInstant(dia, hora)).toISOString();
    return {
      id, patientId, patientName: p.name, patientPhone: p.phone, recordNumber: p.recordNumber,
      professionalId, professionalName: doctor.name, professionalColor: null, typeId, typeName: tipo.name, typeColor: null, price: tipo.price,
      resourceId: professionalId, resourceName: consultorios.find((c) => c.id === professionalId).name,
      startsAt, endsAt: new Date(Date.parse(startsAt) + tipo.durationMinutes * 60000).toISOString(),
      status, nextStatuses: SIGUE[status] ?? [], source: 'recepcion', reason: null, notes: null, createdAt: alMediodia(addDays(hoy, -3)),
      suppliesStatus: 'pendiente', ...resto,
    };
  };
  // La que llega hoy va de segunda: en el mes solo se ven las tres primeras del día.
  let citas = [
    [-1, -3, -1, -1, 0, '08:00', 'completada', { suppliesStatus: 'registrados' }],
    [CITA_DE_HOY, -2, -1, -1, 0, '09:00', 'confirmada', { reminderStatus: 'enviado', reminderSentAt: alMediodia(addDays(hoy, -1)) }],
    [-3, -4, -2, -3, 0, '10:00', 'solicitada', { source: 'tino' }],
    [-4, -5, -1, -1, -1, '09:00', 'completada', { suppliesStatus: 'registrados' }],
    [-5, -6, -1, -2, -1, '09:30', 'completada', { suppliesStatus: 'sin_insumos' }],
    [-6, -3, -2, -3, 2, '11:00', 'confirmada', {}],
  ].map(([id, patientId, professionalId, typeId, dias, hora, status, resto]) => armar({
    id, patientId, professionalId, typeId, dia: addDays(hoy, dias), hora, status, ...resto,
  }));

  const ocupada = (professionalId, desde, hasta) => citas.some((c) => c.professionalId === professionalId
    && !['cancelada', 'no_asistio'].includes(c.status) && Date.parse(c.startsAt) < hasta && desde < Date.parse(c.endsAt));

  return {
    puede: permisosDe(session),
    tipos,
    profesionales,
    pacientes: () => pacientes,
    citas: () => citas,
    /** Registra un paciente. Va primero, para verlo sin buscarlo. */
    agregarPaciente(datos) {
      const id = nuevoId(pacientes);
      const nuevo = { ...datos, id, recordNumber: `EJ-EXP-${-id}`, age: ageFrom(datos.birthDate, hoy), status: 'activo', payer: null };
      pacientes = [nuevo, ...pacientes];
      return nuevo;
    },
    /** Agenda una cita; dos toques seguidos no agendan dos. */
    agendar(body) {
      const desde = Date.parse(body.startsAt);
      const ya = citas.find((c) => c.patientId === body.patientId && Date.parse(c.startsAt) === desde);
      if (ya) return ya;
      const minutos = tipos.find((x) => x.id === body.typeId).durationMinutes;
      if (ocupada(body.professionalId, desde, desde + minutos * 60000)) {
        throw new ApiError(409, t('tour.agenda.taken', 'Ese horario ya está ocupado. Elige uno de los libres.'));
      }
      if (desde < Date.now()) throw new ApiError(409, t('tour.agenda.past', 'Esa hora ya pasó. Elige una más adelante.'));
      const nueva = armar({
        id: nuevoId(citas), patientId: body.patientId, professionalId: body.professionalId, typeId: body.typeId,
        dia: gtDate(body.startsAt), hora: body.startsAt.slice(11, 16), status: body.status, reason: body.reason,
      });
      citas = [...citas, nueva];
      return nueva;
    },
    /** Cambia el estado de una cita, si puede pasar a ese. */
    cambiarEstado(id, status) {
      const cita = citas.find((c) => c.id === id);
      if (!cita?.nextStatuses.includes(status)) return cita;
      const nueva = { ...cita, status, nextStatuses: SIGUE[status] ?? [] };
      citas = citas.map((c) => (c.id === id ? nueva : c));
      return nueva;
    },
    /** Lo que estas pantallas leen por igual; `undefined` si no es una de ellas. */
    responde({ path, method }) {
      if (method !== 'GET') return undefined;
      const [ruta, consulta] = path.split('?');
      const q = new URLSearchParams(consulta);
      const busca = (q.get('search') ?? q.get('q') ?? '').trim().toLowerCase();
      const coincide = (p) => [p.name, p.recordNumber, p.docNumber, p.nit, p.phone].some((x) => x?.toLowerCase().includes(busca));
      const de = Number(q.get('professionalId')) || null;
      if (/^\/api\/salud\/patients\/-\d+\/plans$/.test(ruta)) return [];
      return {
        '/api/salud/professionals': () => profesionales,
        '/api/salud/resources': () => consultorios,
        '/api/salud/appointment-types': () => tipos,
        '/api/salud/blocks': () => [],
        '/api/salud/patients': () => pagina(pacientes.filter((p) => (!q.get('status') || p.status === q.get('status')) && coincide(p))),
        '/api/salud/patients/candidates': () => pacientes.filter(coincide)
          .map((p) => ({ clientId: p.id, name: p.name, nit: p.nit, phone: p.phone, email: p.email, patient: true, recordNumber: p.recordNumber })),
        '/api/salud/appointments': () => citas.filter((c) => (!de || c.professionalId === de)
          && Date.parse(c.startsAt) < Date.parse(q.get('to')) && Date.parse(c.endsAt) > Date.parse(q.get('from'))),
        '/api/salud/availability': () => {
          const { durationMinutes } = tipos.find((x) => x.id === Number(q.get('typeId')));
          const slots = [];
          for (let m = ABRE; m + durationMinutes <= CIERRA; m += CADA) {
            const desde = Date.parse(toInstant(q.get('date'), minToHhmm(m)));
            const hasta = desde + durationMinutes * 60000;
            if (desde > Date.now() && !ocupada(de, desde, hasta)) {
              slots.push({ startsAt: new Date(desde).toISOString(), endsAt: new Date(hasta).toISOString(), resourceId: de });
            }
          }
          return { date: q.get('date'), professionalId: de, typeId: Number(q.get('typeId')), durationMinutes, slots };
        },
      }[ruta]?.();
    },
  };
}
