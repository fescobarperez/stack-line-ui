// Recorrido de Listas de precios: se crea una, se abre y se le pone precio propio
// a un producto. Cómo se arma un paso está en pos.js.
import { practicaPriceLists } from './pricelistsPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };
const viendo = { cuando: (p) => p.viendo, paso: 'abrir' };

export default {
  id: 'pricelists',
  version: 1,
  practica: practicaPriceLists,
  ocupado: ['tour.pricelists.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.pricelists.welcomeTitle', 'Conoce las listas de precios'],
    texto: ['tour.pricelists.welcomeText', 'Sirven para venderle más barato a ciertos clientes sin acordarte de cada precio. Te enseño con una de práctica: no se guarda.'],
    dura: ['tour.pricelists.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.pricelists.doneTitle', '¡Listo! Ahora dásela a un cliente'],
    texto: ['tour.pricelists.doneText', 'En Clientes, abre su ficha y elige la lista. Desde ahí la caja y las cotizaciones le ponen su precio solas.'],
    boton: ['tour.pricelists.doneButton', 'Ver mis listas'],
  },
  pasos: [
    {
      id: 'lista', donde: 'plist-list', aire: 0, soloVer: true,
      titulo: ['tour.pricelists.listTitle', 'Tus listas'],
      texto: ['tour.pricelists.listText', 'Cada una con cuánto rebaja, cuántos productos llevan precio propio y cuántos clientes la tienen.'],
    },
    {
      id: 'nueva', donde: 'plist-new',
      titulo: ['tour.pricelists.newTitle', 'Crea una lista'],
      texto: ['tour.pricelists.newText', 'Por ejemplo para mayoristas, contratistas o empleados.'],
      falta: ['tour.pricelists.newAsk', 'Toca «Nueva lista»'],
      hecho: (p) => p.creando || p.listaCreada, ayuda: (p) => p.nuevaLista(),
    },
    {
      id: 'datos', donde: 'plist-form', espera: true, sin: creando, volver: (p) => p.cancelarLista(),
      titulo: ['tour.pricelists.dataTitle', '¿Cuánto les rebajas?'],
      texto: ['tour.pricelists.dataText', 'Es un porcentaje bajo el precio público. Si mañana sube el precio público, el de la lista sube con él.'],
      falta: ['tour.pricelists.dataAsk', 'Escribe el nombre y la rebaja'],
      hecho: (p) => p.conDatos, ayuda: (p) => p.ponerDatos(),
    },
    {
      id: 'guardar', donde: 'plist-save', sin: creando,
      titulo: ['tour.pricelists.saveTitle', 'Guárdala'],
      texto: ['tour.pricelists.saveText', 'Todavía no le cambia el precio a nadie: falta dársela a un cliente.'],
      falta: ['tour.pricelists.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.listaCreada, ayuda: (p) => p.guardarLista(),
    },
    {
      id: 'abrir', donde: 'plist-list', aire: 0, sinAnterior: true,
      titulo: ['tour.pricelists.openTitle', 'Ábrela'],
      texto: ['tour.pricelists.openText', 'Adentro ves qué productos se salen de la rebaja.'],
      falta: ['tour.pricelists.openAsk', 'Toca una lista'],
      hecho: (p) => p.viendo, ayuda: (p) => p.abrirLista(),
    },
    {
      id: 'propio', donde: 'plist-own', espera: true, sin: viendo, volver: (p) => p.cerrarLista(),
      titulo: ['tour.pricelists.ownTitle', '¿Uno va a otro precio?'],
      texto: ['tour.pricelists.ownText', 'Elige el producto y escribe cuánto cuesta en esta lista. Ese precio reemplaza a la rebaja.'],
      falta: ['tour.pricelists.ownAsk', 'Elige un producto y escribe su precio'],
      hecho: (p) => p.conPropio || p.propioPuesto, ayuda: (p) => p.ponerPropio(),
    },
    {
      id: 'guardarPropio', donde: 'plist-own-save', sin: viendo,
      titulo: ['tour.pricelists.ownSaveTitle', 'Guarda el precio'],
      texto: ['tour.pricelists.ownSaveText', 'Queda en la tabla de abajo. Tócalo ahí para cambiarlo, o quítalo para que vuelva a la rebaja.'],
      falta: ['tour.pricelists.ownSaveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.propioPuesto, ayuda: (p) => p.guardarPropio(),
    },
    {
      id: 'regla', donde: 'plist-card', soloVer: true, sinAnterior: true, sin: viendo,
      titulo: ['tour.pricelists.ruleTitle', 'Siempre se cobra el más bajo'],
      texto: ['tour.pricelists.ruleText', 'Si al cliente le toca la lista y también un precio por volumen, paga el menor de los dos. Las promociones se descuentan sobre ese precio.'],
    },
  ],
};
