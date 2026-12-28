// Recorrido de Seguimiento: a quién llamar y cómo anotar lo que cuenta.
// Cómo se arma un paso está en pos.js.
import { practicaSaludFollowup } from './salud_followupPractice.js';

const registra = (p) => p.puedeRegistrar;

export default {
  id: 'salud_followup',
  version: 1,
  practica: practicaSaludFollowup,
  ocupado: ['tour.salud_followup.busy', 'Guarda o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.salud_followup.welcomeTitle', 'Conoce Seguimiento'],
    texto: ['tour.salud_followup.welcomeText', 'Te enseño a ver a quién le toca volver y a anotar cómo sigue. Es de práctica: no se le escribe a nadie.'],
    dura: ['tour.salud_followup.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.salud_followup.doneTitle', '¡Listo, que nadie se quede sin su control!'],
    texto: ['tour.salud_followup.doneText', 'Ya sabes a quién llamar y dónde anotar lo que te cuente. Ahora vuelves a los tuyos.'],
    boton: ['tour.salud_followup.doneButton', 'Ver mis controles'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'seg-figures', soloVer: true,
      titulo: ['tour.salud_followup.figuresTitle', 'A quién le toca volver'],
      texto: ['tour.salud_followup.figuresText', 'Son los controles que se indicaron en consulta y todavía no tienen cita. Al darles su cita salen de aquí.'],
    },
    {
      id: 'vencidos', donde: 'seg-overdue', aire: 0, soloVer: true,
      titulo: ['tour.salud_followup.overdueTitle', 'Empieza por los vencidos'],
      texto: ['tour.salud_followup.overdueText', 'Ya pasó su fecha y no han vuelto. Dice con quién era, y si TINO ya se lo recordó por WhatsApp.'],
    },
    {
      id: 'llamar', donde: 'seg-overdue', aire: 0, si: registra,
      titulo: ['tour.salud_followup.callTitle', 'Llama y anota'],
      texto: ['tour.salud_followup.callText', 'Si te cuenta por teléfono cómo sigue, déjalo escrito en su caso para que el médico lo lea.'],
      falta: ['tour.salud_followup.callAsk', 'Toca el lápiz de uno'],
      hecho: (p) => p.registrando || p.registrada, ayuda: (p) => p.registrarComoSigue(),
    },
    {
      id: 'como', donde: 'seg-feeling', hasta: 'seg-note', espera: true, si: registra, sin: { cuando: (p) => p.registrando, paso: 'llamar' }, volver: (p) => p.cerrarRegistro(),
      titulo: ['tour.salud_followup.feelingTitle', '¿Cómo se siente?'],
      texto: ['tour.salud_followup.feelingText', 'Mejor, igual o peor, y con sus palabras lo que te contó.'],
      falta: ['tour.salud_followup.feelingAsk', 'Elige cómo se siente'],
      hecho: (p) => p.conRespuesta, ayuda: (p) => p.ponerRespuesta?.('mejor'),
    },
    {
      id: 'guardar', donde: 'seg-save', si: registra, sin: { cuando: (p) => p.registrando && p.conRespuesta, paso: 'como' },
      titulo: ['tour.salud_followup.saveTitle', 'Guárdalo'],
      texto: ['tour.salud_followup.saveText', 'Queda en su caso, con la fecha en que te lo dijo.'],
      falta: ['tour.salud_followup.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.registrada, ayuda: (p) => p.guardarRespuesta?.(),
    },
    {
      id: 'agendar', donde: 'seg-overdue', aire: 0, soloVer: true, sinAnterior: true, si: (p) => p.puedeAgendar,
      titulo: ['tour.salud_followup.scheduleTitle', 'Y dale su cita'],
      texto: ['tour.salud_followup.scheduleText', '«Agendar» abre la agenda con el paciente, el profesional y el día ya puestos. La cita queda ligada a su caso.'],
    },
  ],
};
