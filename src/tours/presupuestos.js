// Recorrido de Presupuestos: se ve cómo va el año y se presupuesta un gasto.
// Cómo se arma un paso está en pos.js.
import { practicaPresupuestos } from './presupuestosPractice.js';

const agregando = { cuando: (p) => p.agregandoLinea, paso: 'nueva' };

export default {
  id: 'presupuestos',
  version: 1,
  practica: practicaPresupuestos,
  ocupado: ['tour.presupuestos.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.presupuestos.welcomeTitle', 'Conoce Presupuestos'],
    texto: ['tour.presupuestos.welcomeText', 'Te enseño a planear cuánto quieres vender y gastar, y a ver si lo cumples. Es con un año de ejemplo: el tuyo no cambia.'],
    dura: ['tour.presupuestos.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.presupuestos.doneTitle', '¡Listo, ya sabes planear tu año!'],
    texto: ['tour.presupuestos.doneText', 'Practicaste con cifras de ejemplo. Empieza por lo que más vendes y lo que más gastas.'],
    boton: ['tour.presupuestos.doneButton', 'Ver mi presupuesto'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'bud-figures', soloVer: true, al: (p) => p.verPestana('resumen'),
      titulo: ['tour.presupuestos.figuresTitle', '¿Vas como lo planeaste?'],
      texto: ['tour.presupuestos.figuresText', 'Lo que llevas del año contra lo que presupuestaste: ingresos, gastos y lo que te queda.'],
    },
    {
      id: 'departamentos', donde: 'bud-departments', aire: 0, al: (p) => p.verPestana('resumen'),
      titulo: ['tour.presupuestos.departmentsTitle', 'Dónde te pasaste'],
      texto: ['tour.presupuestos.departmentsText', 'En verde, lo que va bien. En rojo, lo que vendiste de menos o gastaste de más.'],
      falta: ['tour.presupuestos.departmentsAsk', 'Toca un departamento'],
      hecho: (p) => p.viendoDepto, ayuda: (p) => p.verDepto(),
    },
    {
      id: 'depto', donde: 'bud-drawer', aire: 0, soloVer: true, sin: { cuando: (p) => p.viendoDepto, paso: 'departamentos' }, volver: (p) => p.cerrarDepto(),
      titulo: ['tour.presupuestos.departmentTitle', 'Línea por línea'],
      texto: ['tour.presupuestos.departmentText', 'Lo real no se escribe: sale solo de las partidas que tiene cada cuenta en tu contabilidad.'],
    },
    {
      id: 'nueva', donde: 'bud-new', al: (p) => p.cerrarDepto(),
      titulo: ['tour.presupuestos.newTitle', 'Presupuesta algo más'],
      texto: ['tour.presupuestos.newText', 'Un ingreso que esperas o un gasto que quieres cuidar.'],
      falta: ['tour.presupuestos.newAsk', 'Toca «Nueva línea»'],
      hecho: (p) => p.agregandoLinea || p.lineaAgregada, ayuda: (p) => p.nuevaLinea(),
    },
    {
      id: 'cuenta', donde: 'bud-dept', hasta: 'bud-account', espera: true, sin: agregando, volver: (p) => p.cerrarLinea(),
      titulo: ['tour.presupuestos.accountTitle', '¿De qué es?'],
      texto: ['tour.presupuestos.accountText', 'El departamento dice si es ingreso o gasto. De la cuenta sale lo que llevas gastado de verdad.'],
      falta: ['tour.presupuestos.accountAsk', 'Elige la cuenta contable'],
      hecho: (p) => p.conCuenta, ayuda: (p) => p.ponerCuenta?.('Marketing y Ventas', '520201'),
    },
    {
      id: 'monto', donde: 'bud-amount', espera: true, sin: { cuando: (p) => p.agregandoLinea && p.conCuenta, paso: 'cuenta' },
      titulo: ['tour.presupuestos.amountTitle', '¿Cuánto al mes?'],
      texto: ['tour.presupuestos.amountText', 'Es el mismo monto para los doce meses.'],
      falta: ['tour.presupuestos.amountAsk', 'Escribe el monto'],
      hecho: (p) => p.conMonto, ayuda: (p) => p.ponerMonto?.(1200),
    },
    {
      id: 'guardar', donde: 'bud-save', sin: { cuando: (p) => p.agregandoLinea && p.conMonto, paso: 'monto' },
      titulo: ['tour.presupuestos.saveTitle', 'Guárdala'],
      texto: ['tour.presupuestos.saveText', 'Si te equivocas, después la puedes editar o eliminar.'],
      falta: ['tour.presupuestos.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.lineaAgregada, ayuda: (p) => p.guardarLinea?.(),
    },
    {
      id: 'detalle', donde: 'bud-detail', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verDetalle(),
      titulo: ['tour.presupuestos.detailTitle', 'Mes por mes'],
      texto: ['tour.presupuestos.detailText', 'Ahí está la tuya. Arriba eliges el departamento y si quieres ver lo presupuestado, lo real o la variación.'],
    },
    {
      id: 'comparativo', donde: 'bud-comparison', aire: 0, soloVer: true, al: (p) => p.verPestana('comparativo'),
      titulo: ['tour.presupuestos.comparisonTitle', 'Todo tu año'],
      texto: ['tour.presupuestos.comparisonText', 'Ingresos, gastos y utilidad de cada mes, lo que esperabas y lo que pasó. Se puede exportar a Excel o PDF.'],
    },
  ],
};
