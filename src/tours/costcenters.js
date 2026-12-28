// Recorrido de Centros de Costo. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaCostcenters } from './costcentersPractice.js';

const creando = { cuando: (p) => p.creandoCentro, paso: 'nuevo' };

export default {
  id: 'costcenters',
  version: 1,
  practica: practicaCostcenters,
  ocupado: ['tour.costcenters.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.costcenters.welcomeTitle', 'Conoce los Centros de Costo'],
    texto: ['tour.costcenters.welcomeText', 'Son las partes de tu negocio que quieres llevar por separado: una sucursal, la oficina, un taller. Te enseño a crear uno de práctica: no se guarda.'],
    dura: ['tour.costcenters.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.costcenters.doneTitle', '¡Listo, ya sabes crear un centro!'],
    texto: ['tour.costcenters.doneText', 'Era de práctica. Ahora vuelves a los tuyos.'],
    boton: ['tour.costcenters.doneButton', 'Ver mis centros'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'cc-figures', soloVer: true,
      titulo: ['tour.costcenters.figuresTitle', 'Lo que tienen asignado'],
      texto: ['tour.costcenters.figuresText', 'Cuántos centros usas, cuánto suman sus presupuestos de un mes y cuánto llevan gastado.'],
    },
    {
      id: 'nuevo', donde: 'cc-new',
      titulo: ['tour.costcenters.newTitle', 'Crea uno'],
      texto: ['tour.costcenters.newText', 'Empieza por lo que más te interese separar.'],
      falta: ['tour.costcenters.newAsk', 'Toca «Nuevo centro»'],
      hecho: (p) => p.creandoCentro || p.centroCreado, ayuda: (p) => p.nuevoCentro(),
    },
    {
      id: 'datos', donde: 'cc-code', hasta: 'cc-name', espera: true, sin: creando, volver: (p) => p.cerrarCentro(),
      titulo: ['tour.costcenters.dataTitle', '¿Cómo se llama?'],
      texto: ['tour.costcenters.dataText', 'Es de utilidad si vende, como una sucursal, y de costo si solo gasta, como la oficina. El código ya no se cambia después.'],
      falta: ['tour.costcenters.dataAsk', 'Escribe el código y el nombre'],
      hecho: (p) => p.conDatos, ayuda: (p) => p.ponerDatos?.({ code: 'EJ-TAL', name: i18n.t('tour.costcenters.sampleName', 'Taller') }),
    },
    {
      id: 'presupuesto', donde: 'cc-group', hasta: 'cc-budget', espera: true, sin: { cuando: (p) => p.creandoCentro && p.conDatos, paso: 'datos' },
      titulo: ['tour.costcenters.budgetTitle', '¿Cuánto puede gastar?'],
      texto: ['tour.costcenters.budgetText', 'El presupuesto es de un mes. El grupo junta en la lista los que se parecen.'],
      falta: ['tour.costcenters.budgetAsk', 'Escribe su presupuesto'],
      hecho: (p) => p.conPresupuesto, ayuda: (p) => p.ponerPresupuesto?.(4000),
    },
    {
      id: 'crear', donde: 'cc-save', sin: { cuando: (p) => p.creandoCentro && p.conDatos && p.conPresupuesto, paso: 'datos' },
      titulo: ['tour.costcenters.saveTitle', 'Créalo'],
      texto: ['tour.costcenters.saveText', 'Queda activo en tu lista.'],
      falta: ['tour.costcenters.saveAsk', 'Toca «Crear centro»'],
      hecho: (p) => p.centroCreado, ayuda: (p) => p.guardarCentro?.(),
    },
    {
      id: 'lista', donde: 'cc-list', aire: 0, soloVer: true, sinAnterior: true,
      titulo: ['tour.costcenters.listTitle', 'Tu lista'],
      texto: ['tour.costcenters.listText', 'Lo gastado se suma solo: elige el centro en el proyecto o en cada línea de una partida manual. En rojo, el que ya se pasó.'],
    },
  ],
};
