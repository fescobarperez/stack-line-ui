// Recorrido de Reportes de salud: un paseo por cada cuadro, sin nada que
// hacer. Cómo se arma un paso está en pos.js.
import { practicaSaludReports } from './salud_reportsPractice.js';

export default {
  id: 'salud_reports',
  version: 1,
  practica: practicaSaludReports,
  // Con sus cifras de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  bienvenida: {
    titulo: ['tour.salud_reports.welcomeTitle', 'Conoce los Reportes de salud'],
    texto: ['tour.salud_reports.welcomeText', 'Te muestro qué responde cada cuadro. Es solo un paseo: no cambia nada.'],
    dura: ['tour.salud_reports.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.salud_reports.doneTitle', '¡Listo, ya sabes leer tu clínica!'],
    texto: ['tour.salud_reports.doneText', 'Ya sabes dónde ver cuánto atiendes, cuánto entra y a quién se le pasó su control.'],
    boton: ['tour.salud_reports.doneButton', 'Ver mis reportes'],
  },
  pasos: [
    {
      id: 'periodo', donde: 'rsa-range',
      titulo: ['tour.salud_reports.rangeTitle', 'Elige el período'],
      texto: ['tour.salud_reports.rangeText', 'Hoy, la semana, el mes, o las fechas que quieras. Todo lo de abajo cambia con él, menos los controles vencidos.'],
    },
    {
      id: 'cifras', donde: 'rsa-figures', soloVer: true,
      titulo: ['tour.salud_reports.figuresTitle', 'Cómo te fue'],
      texto: ['tour.salud_reports.figuresText', 'Cuántas citas tuviste, qué parte no vino, cuánto vale lo que atendiste y cuánto dinero entró.'],
    },
    {
      id: 'servicios', donde: 'rsa-services', aire: 0, soloVer: true,
      titulo: ['tour.salud_reports.servicesTitle', 'Qué servicio te deja más'],
      texto: ['tour.salud_reports.servicesText', 'Lo atendido y lo que entró no siempre coinciden: una sesión de paquete se atiende hoy, pero se pagó cuando lo vendiste.'],
    },
    {
      id: 'insumos', donde: 'rsa-supplies', aire: 0, soloVer: true,
      titulo: ['tour.salud_reports.suppliesTitle', 'Cuánto gastas en insumos'],
      texto: ['tour.salud_reports.suppliesText', 'Lo que cuestan en promedio por cita y en cuánto los vendes. Lo puedes ver por tipo de cita, por profesional o por insumo.'],
    },
    {
      id: 'profesionales', donde: 'rsa-professionals', aire: 0, soloVer: true,
      titulo: ['tour.salud_reports.professionalsTitle', 'Cuánto atiende cada quien'],
      texto: ['tour.salud_reports.professionalsText', 'Y a quién le faltan más sus pacientes. Debajo está lo mismo día por día.'],
    },
    {
      id: 'vencidos', donde: 'rsa-overdue', aire: 0, soloVer: true,
      titulo: ['tour.salud_reports.overdueTitle', 'A quién se le pasó su control'],
      texto: ['tour.salud_reports.overdueText', 'Son los vencidos a hoy. «Agendar» les da su cita desde aquí.'],
    },
  ],
};
