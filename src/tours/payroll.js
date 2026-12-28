// Recorrido de Planilla. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaPayroll } from './payrollPractice.js';

const generando = { cuando: (p) => p.generandoPlanilla, paso: 'generar' };

export default {
  id: 'payroll',
  version: 1,
  practica: practicaPayroll,
  ocupado: ['tour.payroll.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.payroll.welcomeTitle', 'Conoce la Planilla'],
    texto: ['tour.payroll.welcomeText', 'Calcula el sueldo de cada mes con sus descuentos. Te enseño a agregar un empleado y a generar y cerrar una planilla de práctica: no se guarda.'],
    dura: ['tour.payroll.duration', 'Dos minutos'],
  },
  final: {
    titulo: ['tour.payroll.doneTitle', '¡Listo, ya sabes llevar la planilla!'],
    texto: ['tour.payroll.doneText', 'Los empleados y la planilla eran de práctica. Ahora vuelves a los tuyos.'],
    boton: ['tour.payroll.doneButton', 'Ver mi planilla'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'pay-figures', soloVer: true,
      titulo: ['tour.payroll.figuresTitle', 'Lo que cuesta el mes'],
      texto: ['tour.payroll.figuresText', 'Los salarios, la cuota del IGSS que pone la empresa y el ISR que se les retiene. El último es todo lo que te cuesta tu equipo.'],
    },
    {
      id: 'nuevo', donde: 'pay-new',
      titulo: ['tour.payroll.newTitle', 'Agrega a alguien'],
      texto: ['tour.payroll.newText', 'Un empleado es quien recibe sueldo. No es lo mismo que un usuario, que es quien entra al sistema.'],
      falta: ['tour.payroll.newAsk', 'Toca «Nuevo empleado»'],
      hecho: (p) => p.creandoEmpleado || p.empleadoCreado, ayuda: (p) => p.nuevoEmpleado(),
    },
    {
      id: 'datos', donde: 'emp-code', hasta: 'emp-name', espera: true, sin: { cuando: (p) => p.creandoEmpleado, paso: 'nuevo' }, volver: (p) => p.cerrarEmpleado(),
      titulo: ['tour.payroll.dataTitle', '¿Quién es y cuánto gana?'],
      texto: ['tour.payroll.dataText', 'El salario base es el de un mes, sin la bonificación: esa se suma sola.'],
      falta: ['tour.payroll.dataAsk', 'Escribe su código, su salario y su nombre'],
      hecho: (p) => p.conEmpleado,
      ayuda: (p) => p.ponerEmpleado?.({ code: 'EJ-004', name: i18n.t('tour.payroll.sampleNew', 'Empleado nuevo'), salary: 4500 }),
    },
    {
      id: 'crear', donde: 'emp-save', sin: { cuando: (p) => p.creandoEmpleado && p.conEmpleado, paso: 'datos' },
      titulo: ['tour.payroll.saveTitle', 'Créalo'],
      texto: ['tour.payroll.saveText', 'El DPI y el NIT salen en los reportes del IGSS y de la SAT: si los tienes, llénalos de una vez.'],
      falta: ['tour.payroll.saveAsk', 'Toca «Crear empleado»'],
      hecho: (p) => p.empleadoCreado, ayuda: (p) => p.guardarEmpleado?.(),
    },
    {
      id: 'detalle', donde: 'pay-detail', aire: 0, soloVer: true, sinAnterior: true,
      titulo: ['tour.payroll.detailTitle', 'Su sueldo, ya calculado'],
      texto: ['tour.payroll.detailText', 'Al salario se le suma la bonificación y se le restan el IGSS y el ISR. «Ver» abre el recibo de cada quien para imprimirlo.'],
    },
    {
      id: 'generar', donde: 'pay-generate',
      titulo: ['tour.payroll.generateTitle', 'Genera la del mes'],
      texto: ['tour.payroll.generateText', 'Hasta aquí es un cálculo. Al generarla queda registrada.'],
      falta: ['tour.payroll.generateAsk', 'Toca «Generar planilla»'],
      hecho: (p) => p.generandoPlanilla || p.planillaCerrada, ayuda: (p) => p.abrirGenerar(),
    },
    {
      id: 'procesar', donde: 'gen-process', sin: generando, volver: (p) => p.cerrarGenerar(),
      titulo: ['tour.payroll.processTitle', 'Revisa y procésala'],
      texto: ['tour.payroll.processText', 'Entran todos los empleados activos. Si algo cambia la puedes generar otra vez, mientras no la cierres.'],
      falta: ['tour.payroll.processAsk', 'Toca «Generar y procesar»'],
      hecho: (p) => p.planillaLista, ayuda: (p) => p.generarPlanilla(),
    },
    {
      id: 'cerrar', donde: 'gen-foot', sin: { cuando: (p) => p.generandoPlanilla && p.planillaLista, paso: 'generar' }, sinAnterior: true,
      titulo: ['tour.payroll.closeTitle', 'Ciérrala al pagar'],
      texto: ['tour.payroll.closeText', 'De aquí salen también los reportes del IGSS y de la SAT. Al cerrarla queda fija y su partida entra sola a Contabilidad.'],
      falta: ['tour.payroll.closeAsk', 'Toca «Cerrar planilla»'],
      hecho: (p) => p.planillaCerrada, ayuda: (p) => p.cerrarPlanilla(),
    },
    {
      id: 'historial', donde: 'pay-history', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestanaPlanilla('historial'),
      titulo: ['tour.payroll.historyTitle', 'Queda en el historial'],
      texto: ['tour.payroll.historyText', 'Una por mes. Desde aquí vuelves a sacar su reporte del IGSS o de la SAT cuando lo necesites.'],
    },
  ],
};
