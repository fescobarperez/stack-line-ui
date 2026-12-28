// Recorrido de Pacientes: se busca, se registra uno y se ve un expediente con
// historia. Cómo se arma un paso está en pos.js.
import { CARMEN } from './clinicaPractice.js';
import { practicaPatients } from './patientsPractice.js';

const crea = (p) => p.puedeCrear;
const clinico = (p) => p.veClinico;
/** En qué pestaña del expediente se queda. */
const abre = (pestana) => (p) => { p.abrirExpediente(CARMEN.id); p.verFicha?.(pestana); };

export default {
  id: 'patients',
  version: 1,
  practica: practicaPatients,
  ocupado: ['tour.patients.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.patients.welcomeTitle', 'Conoce Pacientes'],
    texto: ['tour.patients.welcomeText', 'Te enseño a registrar un paciente y a leer su expediente. Son pacientes de ejemplo: no se guarda ni se abre el de nadie.'],
    dura: ['tour.patients.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.patients.doneTitle', '¡Listo, ya conoces los expedientes!'],
    texto: ['tour.patients.doneText', 'Ya sabes registrar un paciente y dónde está cada cosa de su expediente. Ahora vuelves a los tuyos.'],
    boton: ['tour.patients.doneButton', 'Ver mis pacientes'],
  },
  pasos: [
    {
      id: 'buscar', donde: 'pat-search',
      titulo: ['tour.patients.searchTitle', 'Encuentra a cualquiera'],
      texto: ['tour.patients.searchText', 'Por su nombre, su expediente, su DPI o su teléfono. Aquí salen los activos; a los demás los ves cambiando el estado.'],
    },
    {
      id: 'nuevo', donde: 'pat-new', si: crea, al: (p) => p.cerrarExpediente(),
      titulo: ['tour.patients.newTitle', 'Registra un paciente'],
      texto: ['tour.patients.newText', 'Con su expediente ya le puedes dar citas, atenderlo y cobrarle.'],
      falta: ['tour.patients.newAsk', 'Toca «Nuevo paciente»'],
      hecho: (p) => p.creando || p.registrado, ayuda: (p) => p.nuevoPaciente(),
    },
    {
      id: 'antes', donde: 'pat-find', si: crea, espera: true, sin: { cuando: (p) => p.creando, paso: 'nuevo' }, volver: (p) => p.cerrarNuevo(),
      titulo: ['tour.patients.findTitle', 'Primero búscalo'],
      texto: ['tour.patients.findText', 'Así nadie queda dos veces: si ya es tu cliente se convierte en paciente, y si ya es paciente se abre su expediente.'],
      falta: ['tour.patients.findAsk', 'Escribe el nombre de alguien'],
      hecho: (p) => p.yaBusco, ayuda: (p) => p.buscarPaciente?.('Elena Castillo'),
    },
    {
      id: 'alta', donde: 'pat-register', si: crea, sin: { cuando: (p) => p.creando, paso: 'nuevo' },
      titulo: ['tour.patients.registerTitle', 'Si no está, es nuevo'],
      texto: ['tour.patients.registerText', 'Lo que buscaste pasa a la ficha: un nombre, un teléfono o un DPI, cada uno en su lugar.'],
      falta: ['tour.patients.registerAsk', 'Toca «Registrar paciente nuevo»'],
      hecho: (p) => p.llenando || p.registrado, ayuda: (p) => p.registrarNuevo?.(),
    },
    {
      id: 'datos', donde: 'pat-name', hasta: 'pat-age', si: crea, espera: true,
      sin: { cuando: (p) => p.llenando, paso: 'alta' }, volver: (p) => p.volverABuscar?.(),
      titulo: ['tour.patients.dataTitle', 'Sus datos'],
      texto: ['tour.patients.dataText', 'Solo el nombre es obligatorio. Con la fecha de nacimiento sale su edad, y a un menor le pide registrar a su tutor legal.'],
      falta: ['tour.patients.dataAsk', 'Pon su nombre y la fecha de nacimiento de un adulto'],
      hecho: (p) => p.fichaLista, ayuda: (p) => p.ponerFicha?.({ name: 'Elena Castillo', birthDate: '1990-05-14', sex: 'F' }),
    },
    {
      id: 'registrar', donde: 'pat-save', si: crea, sin: { cuando: (p) => p.llenando && p.fichaLista, paso: 'datos' },
      titulo: ['tour.patients.saveTitle', 'Regístralo'],
      texto: ['tour.patients.saveText', 'Lo demás se puede llenar después: su seguro, sus responsables y sus datos clínicos.'],
      falta: ['tour.patients.saveAsk', 'Toca «Registrar paciente»'],
      hecho: (p) => p.registrado, ayuda: (p) => p.guardarPaciente?.(),
    },
    {
      id: 'expediente', donde: 'pat-head', hasta: 'pat-tabs', soloVer: true, sinAnterior: true,
      al: (p) => { if (!p.viendoExpediente) p.abrirExpediente(CARMEN.id); },
      titulo: ['tour.patients.recordTitle', 'Su expediente'],
      texto: ['tour.patients.recordText', 'Tiene su número y una pestaña para cada cosa: su ficha, quién responde por esa persona, sus citas y sus consentimientos.'],
    },
    {
      id: 'alertas', donde: 'pat-alerts', soloVer: true, si: clinico, al: abre('ficha'),
      titulo: ['tour.patients.alertsTitle', 'Lo que no se puede olvidar'],
      texto: ['tour.patients.alertsText', 'Carmen ya tiene historia. Sus alertas y alergias salen siempre arriba, en cualquier pestaña.'],
    },
    {
      id: 'clinicos', donde: 'pat-body', aire: 0, soloVer: true, si: clinico, al: abre('clinical'),
      titulo: ['tour.patients.clinicalTitle', 'Sus datos clínicos'],
      texto: ['tour.patients.clinicalText', 'Alergias, antecedentes, medicamentos y vacunas. Solo los ve quien tiene ese permiso, y en «Bitácora» queda quién abrió el expediente.'],
    },
    {
      id: 'consultas', donde: 'pat-body', aire: 0, soloVer: true, si: clinico, al: abre('encounters'),
      titulo: ['tour.patients.visitsTitle', 'Lo que se le ha atendido'],
      texto: ['tour.patients.visitsText', 'Cada caso junta sus consultas y el control que le toca. Si el control ya se venció, sale marcado y desde ahí le das su cita.'],
    },
    {
      id: 'cuenta', donde: 'pat-body', aire: 0, soloVer: true, si: (p) => p.veCuenta, al: abre('account'),
      titulo: ['tour.patients.accountTitle', 'Su cuenta'],
      texto: ['tour.patients.accountText', 'Lo que ha dejado de anticipo, las sesiones que le quedan de sus paquetes y lo que se le ha cobrado.'],
    },
  ],
};
