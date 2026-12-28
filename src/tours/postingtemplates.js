// Recorrido de Partidas automáticas: se arma una plantilla, se ve que cuadra y
// se le dice a una operación que la use. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaPostingtemplates } from './postingtemplatesPractice.js';

const armando = { cuando: (p) => p.armandoPlantilla, paso: 'nueva' };
/** Las líneas de una venta: [lado, cuenta, montos]. En otra operación, una a cada lado por el monto entero. */
const VENTA = (donde) => [['debit', donde, ['total']], ['credit', '410101', ['base']], ['credit', '210201', ['iva']]];
const LINEAS = {
  'pos.venta.contado': VENTA('110102'), 'pos.venta.credito': VENTA('110201'),
  'cxp.pago': [['debit', '210101'], ['credit', '110101']], 'compra.recepcion': [['debit', '110301'], ['credit', '210102']],
};
const COBRO = [['debit', '110101'], ['credit', '110201']];

export default {
  id: 'postingtemplates',
  version: 1,
  practica: practicaPostingtemplates,
  ocupado: ['tour.postingtemplates.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.postingtemplates.welcomeTitle', 'Conoce las Partidas automáticas'],
    texto: ['tour.postingtemplates.welcomeText', 'Aquí se decide qué cuentas mueve cada venta, cobro o compra. Te enseño con plantillas de ejemplo: las tuyas no cambian.'],
    dura: ['tour.postingtemplates.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.postingtemplates.doneTitle', '¡Listo, ya sabes cambiar una partida!'],
    texto: ['tour.postingtemplates.doneText', 'Era de práctica. Las tuyas ya vienen listas: cámbialas solo si tu contador te lo pide.'],
    boton: ['tour.postingtemplates.doneButton', 'Ver mis plantillas'],
  },
  pasos: [
    {
      id: 'lista', donde: 'pt-list', aire: 0, soloVer: true, al: (p) => p.verPestana('plantillas'),
      titulo: ['tour.postingtemplates.listTitle', 'La receta de cada partida'],
      texto: ['tour.postingtemplates.listText', 'Hay una por operación. Dice a qué cuentas va el dinero, para que nadie tenga que anotarlo a mano.'],
    },
    {
      id: 'nueva', donde: 'pt-new', al: (p) => p.verPestana('plantillas'),
      titulo: ['tour.postingtemplates.newTitle', 'Arma una distinta'],
      texto: ['tour.postingtemplates.newText', 'Por ejemplo, si lo que vendes de contado entra directo al banco y no a la caja.'],
      falta: ['tour.postingtemplates.newAsk', 'Toca «Nueva plantilla»'],
      hecho: (p) => p.armandoPlantilla || p.plantillaGuardada, ayuda: (p) => p.nuevaPlantilla(),
    },
    {
      id: 'caso', donde: 'pt-case', hasta: 'pt-name', espera: true, sin: armando, volver: (p) => p.cerrarPlantilla(),
      titulo: ['tour.postingtemplates.caseTitle', '¿Para qué operación?'],
      texto: ['tour.postingtemplates.caseText', 'Elige cuándo se va a usar y ponle un nombre que la distinga.'],
      falta: ['tour.postingtemplates.caseAsk', 'Escribe el nombre'],
      hecho: (p) => p.conNombre, ayuda: (p) => p.ponerNombre?.(i18n.t('tour.postingtemplates.sampleName', 'Con depósito al banco')),
    },
    {
      id: 'lineas', donde: 'pt-lines', espera: true, sin: { cuando: (p) => p.armandoPlantilla && p.conNombre, paso: 'caso' },
      titulo: ['tour.postingtemplates.linesTitle', 'Qué cuentas mueve'],
      texto: ['tour.postingtemplates.linesText', 'En cada línea va una cuenta y la parte del monto que lleva. En una venta, el total entra al banco y se reparte entre la venta y el IVA.'],
      falta: ['tour.postingtemplates.linesAsk', 'Elige la cuenta y el monto de cada línea'],
      hecho: (p) => p.plantillaCuadra, ayuda: (p) => p.ponerLineas?.(LINEAS[p.operacion] ?? COBRO),
    },
    {
      id: 'prueba', donde: 'pt-preview', soloVer: true, sin: { cuando: (p) => p.armandoPlantilla && p.plantillaCuadra, paso: 'lineas' },
      titulo: ['tour.postingtemplates.previewTitle', 'Pruébala antes de usarla'],
      texto: ['tour.postingtemplates.previewText', 'Es la partida que saldría, con montos de ejemplo. Si no cuadra, te dice qué revisar y no te deja guardarla.'],
    },
    {
      id: 'guardar', donde: 'pt-save', sin: { cuando: (p) => p.armandoPlantilla && p.plantillaCuadra, paso: 'lineas' },
      titulo: ['tour.postingtemplates.saveTitle', 'Guárdala'],
      texto: ['tour.postingtemplates.saveText', 'Todavía no cambia nada: falta decir que se use.'],
      falta: ['tour.postingtemplates.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.plantillaGuardada, ayuda: (p) => p.guardarPlantilla?.(),
    },
    {
      id: 'asociar', donde: 'pt-rules', aire: 0, sinAnterior: true, al: (p) => p.verPestana('asociacion'),
      titulo: ['tour.postingtemplates.ruleTitle', 'Di cuál se usa'],
      texto: ['tour.postingtemplates.ruleText', 'Desde ese momento, esa operación usa la tuya; lo que ya se registró no cambia. Sin una activa, la operación se detiene y te avisa.'],
      falta: ['tour.postingtemplates.ruleAsk', 'Elige tu plantilla en su operación'],
      hecho: (p) => p.plantillaAsociada, ayuda: (p) => p.asociarPlantilla?.(),
    },
  ],
};
