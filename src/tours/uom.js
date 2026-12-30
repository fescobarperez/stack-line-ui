// Recorrido de Unidades de Medida. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaUom } from './uomPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };

export default {
  id: 'uom',
  version: 2,
  practica: practicaUom,
  ocupado: ['tour.uom.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.uom.welcomeTitle', 'Conoce las Unidades de Medida'],
    texto: ['tour.uom.welcomeText', 'Es el catálogo de cómo mides tus productos: por unidad, por peso o por volumen. Te enseño a agregar una de práctica: no se guarda.'],
    dura: ['tour.uom.duration', 'Menos de 1 minuto'],
  },
  final: {
    titulo: ['tour.uom.doneTitle', '¡Listo, ya sabes agregar una unidad!'],
    texto: ['tour.uom.doneText', 'Practicaste con un catálogo de ejemplo. Ahora vuelves al tuyo.'],
    boton: ['tour.uom.doneButton', 'Ver mis unidades'],
  },
  pasos: [
    {
      id: 'lista', donde: 'uom-list', aire: 0, al: (p) => p.verCatalogo(),
      titulo: ['tour.uom.listTitle', 'Tus unidades'],
      texto: ['tour.uom.listText', 'Cada una con su código, su símbolo y qué mide. Toca una para decir de cuánto en cuánto se vende; la que ya no uses la desactivas, sin borrarla.'],
    },
    {
      id: 'nueva', donde: 'uom-new', al: (p) => p.verCatalogo(),
      titulo: ['tour.uom.newTitle', 'Agrega una unidad'],
      texto: ['tour.uom.newText', 'Por ejemplo quintal, docena o galón.'],
      falta: ['tour.uom.newAsk', 'Toca «Nueva unidad»'],
      hecho: (p) => p.creando || p.creada, ayuda: (p) => p.nuevaUnidad(),
    },
    {
      id: 'datos', donde: 'uom-form', espera: true, sin: creando, volver: (p) => p.cancelarUnidad(),
      titulo: ['tour.uom.dataTitle', 'Ponle nombre'],
      texto: ['tour.uom.dataText', 'El código no se puede repetir y el símbolo es como se escribe corto. En «Se vende de a» pon 0.25 si también vendes un cuarto.'],
      falta: ['tour.uom.dataAsk', 'Escribe el código, el nombre y el símbolo'],
      hecho: (p) => p.conUnidad, ayuda: (p) => p.llenar({ code: 'QQ', name: i18n.t('tour.uom.sampleName', 'Quintal'), symbol: 'qq', type: 'weight', sellStep: '0.25' }),
    },
    {
      id: 'guardar', donde: 'uom-save', sin: creando,
      titulo: ['tour.uom.saveTitle', 'Guárdala'],
      texto: ['tour.uom.saveText', 'Queda activa en tu catálogo.'],
      falta: ['tour.uom.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.creada, ayuda: (p) => p.guardarUnidad(),
    },
    {
      id: 'productos', donde: 'uom-products', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verProductos(),
      titulo: ['tour.uom.productsTitle', 'En qué se guarda y en qué se compra'],
      texto: ['tour.uom.productsText', 'Si un producto lo compras por caja, aquí dices cuántas unidades trae: al recibir la compra entran ya contadas por unidad.'],
    },
  ],
};
