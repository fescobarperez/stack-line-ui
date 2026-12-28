// Recorrido de Agenda: se le da cita a una paciente y se marca que otro llegó.
// Cómo se arma un paso está en pos.js.
import { addDays, todayGt } from '../lib/agenda.js';
import { practicaAgenda } from './agendaPractice.js';
import { CARMEN, CITA_DE_HOY, DOCTORA } from './clinicaPractice.js';

const crea = (p) => p.puedeAgendar;
const agendando = { cuando: (p) => p.agendando, paso: 'nueva' };

export default {
  id: 'agenda',
  version: 1,
  practica: practicaAgenda,
  ocupado: ['tour.agenda.busy', 'Cierra lo que tienes abierto y vuelve a la pestaña «Agenda» antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.agenda.welcomeTitle', 'Conoce tu Agenda'],
    texto: ['tour.agenda.welcomeText', 'Te enseño a dar una cita y a recibir al paciente cuando llega. Es de práctica: no se guarda ni se le escribe a nadie.'],
    dura: ['tour.agenda.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.agenda.doneTitle', '¡Listo, ya sabes llevar la agenda!'],
    texto: ['tour.agenda.doneText', 'Diste una cita de práctica y recibiste a un paciente. Ahora vuelves a la tuya.'],
    boton: ['tour.agenda.doneButton', 'Ver mi agenda'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'age-figures', soloVer: true,
      titulo: ['tour.agenda.figuresTitle', 'Cómo va el día'],
      texto: ['tour.agenda.figuresText', 'Cuántas citas hay, cuántas faltan por confirmar, quién está esperando y quién no vino.'],
    },
    {
      id: 'nueva', donde: 'age-new', si: crea,
      titulo: ['tour.agenda.newTitle', 'Da una cita'],
      texto: ['tour.agenda.newText', 'Si TINO atiende tu WhatsApp, las que él da también llegan aquí, por confirmar.'],
      falta: ['tour.agenda.newAsk', 'Toca «Nueva cita»'],
      hecho: (p) => p.agendando || p.agendada, ayuda: (p) => p.nuevaCita(),
    },
    {
      id: 'paciente', donde: 'age-patient', si: crea, sin: agendando, volver: (p) => p.cerrarNueva(),
      titulo: ['tour.agenda.patientTitle', '¿Para quién es?'],
      texto: ['tour.agenda.patientText', 'Búscalo por su nombre, su expediente o su teléfono. Si es nuevo, primero regístralo en Pacientes.'],
      falta: ['tour.agenda.patientAsk', 'Escribe «Carmen» y tócala en la lista'],
      hecho: (p) => p.conPaciente, ayuda: (p) => p.ponerPaciente?.(CARMEN),
    },
    {
      id: 'cuando', donde: 'age-professional', hasta: 'age-time', si: crea, espera: true, sin: agendando,
      titulo: ['tour.agenda.whenTitle', '¿Con quién y qué día?'],
      texto: ['tour.agenda.whenText', 'El tipo de cita dice cuánto dura. La hora la puedes escribir, o tomar un horario libre en el paso que sigue.'],
      falta: ['tour.agenda.whenAsk', 'Elige un profesional y un día con espacio'],
      hecho: (p) => p.conProfesional && p.hayHorarios, ayuda: (p) => p.ponerCuando?.(DOCTORA, addDays(todayGt(), 1)),
    },
    {
      id: 'hora', donde: 'age-slots', si: crea, sin: { cuando: (p) => p.agendando && p.conProfesional, paso: 'cuando' },
      titulo: ['tour.agenda.slotTitle', 'Toma un horario libre'],
      texto: ['tour.agenda.slotText', 'Solo salen los que caben en su horario, sin citas ni bloqueos encima.'],
      falta: ['tour.agenda.slotAsk', 'Toca una hora'],
      hecho: (p) => p.conHora, ayuda: (p) => p.tomarHorario?.(),
    },
    {
      id: 'agendar', donde: 'age-save', si: crea, sin: { cuando: (p) => p.agendando && p.conHora, paso: 'hora' },
      titulo: ['tour.agenda.saveTitle', 'Agéndala'],
      texto: ['tour.agenda.saveText', 'Queda confirmada, y si activaste los recordatorios le llega uno antes de la cita.'],
      falta: ['tour.agenda.saveAsk', 'Toca «Agendar»'],
      hecho: (p) => p.agendada, ayuda: (p) => p.agendarCita?.(),
    },
    {
      id: 'abrir', donde: 'age-today', aire: 0, sinAnterior: true, al: (p) => { p.cerrarCita(); p.verHoy(); },
      titulo: ['tour.agenda.openTitle', 'Llegó un paciente'],
      texto: ['tour.agenda.openText', 'Jorge Pérez tiene cita hoy a las 09:00 y ya está en recepción.'],
      falta: ['tour.agenda.openAsk', 'Toca la cita de Jorge Pérez'],
      hecho: (p) => p.viendoCita || p.llego, ayuda: (p) => p.abrirCita(CITA_DE_HOY),
    },
    {
      id: 'llego', donde: 'age-arrived', si: (p) => p.puedeRecibir, sin: { cuando: (p) => p.viendoCita, paso: 'abrir' }, volver: (p) => p.cerrarCita(),
      // Si se abrió una que ya se atendió, se pasa a la de quien llegó.
      al: (p) => { if (!p.porLlegar && !p.llego) p.abrirCita(CITA_DE_HOY); },
      titulo: ['tour.agenda.arrivedTitle', 'Avisa que ya está'],
      texto: ['tour.agenda.arrivedText', 'Pasa a «En sala» y quien lo atiende lo ve. Se marca el mismo día de la cita. Si no viene, se marca «No asistió».'],
      falta: ['tour.agenda.arrivedAsk', 'Toca «Llegó»'],
      hecho: (p) => p.llego, ayuda: (p) => p.marcarLlegada?.(),
    },
    {
      id: 'atender', donde: 'age-attend', soloVer: true, sinAnterior: true, si: (p) => p.puedeRecibir && p.puedeAtender,
      titulo: ['tour.agenda.attendTitle', 'Pásalo a consulta'],
      texto: ['tour.agenda.attendText', '«Atender» abre su nota clínica: qué tiene, qué se le receta y cuándo vuelve. Al firmarla queda en su expediente.'],
    },
    {
      id: 'cobrar', donde: 'age-charge', soloVer: true, sinAnterior: true, si: (p) => p.puedeCobrar,
      titulo: ['tour.agenda.chargeTitle', 'Y al salir, cóbrale'],
      texto: ['tour.agenda.chargeText', '«Cobrar» abre la Caja de la clínica con su cuenta ya elegida.'],
    },
  ],
};
