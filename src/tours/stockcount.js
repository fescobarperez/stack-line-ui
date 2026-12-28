// Recorrido de Conteo físico: un conteo completo, de práctica. Cómo se arma un
// paso está en pos.js.
import i18n from 'i18next';
import { practicaStockcount } from './stockcountPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };
const viendo = { cuando: (p) => p.viendo, paso: 'abrir' };

export default {
  id: 'stockcount',
  version: 1,
  practica: practicaStockcount,
  ocupado: ['tour.stockcount.busy', 'Termina o cierra el conteo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.stockcount.welcomeTitle', 'Conoce el Conteo físico'],
    texto: ['tour.stockcount.welcomeText', 'Sirve para comprobar que en la bodega hay lo que dice el sistema. Haremos uno de práctica: no cambia tus existencias.'],
    dura: ['tour.stockcount.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.stockcount.doneTitle', '¡Listo, ya sabes hacer un conteo!'],
    texto: ['tour.stockcount.doneText', 'Contaste una sucursal de práctica completa. Cuando te toque hacer uno de verdad, empieza con «Nueva sesión».'],
    boton: ['tour.stockcount.doneButton', 'Ver mis conteos'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'count-figures', soloVer: true,
      titulo: ['tour.stockcount.figuresTitle', 'Cómo van tus conteos'],
      texto: ['tour.stockcount.figuresText', 'Cuántos están abiertos, lo que falta por contar, los productos que no cuadran y cuándo fue el último.'],
    },
    {
      id: 'nueva', donde: 'count-new',
      titulo: ['tour.stockcount.newTitle', 'Empieza un conteo'],
      texto: ['tour.stockcount.newText', 'Se hace por sucursal: toda, o solo una categoría.'],
      falta: ['tour.stockcount.newAsk', 'Toca «Nueva sesión»'],
      hecho: (p) => p.creando || p.creada, ayuda: (p) => p.nuevaSesion(),
    },
    {
      id: 'sesion', donde: 'count-form', espera: true, sin: creando, volver: (p) => p.cancelarSesion(),
      titulo: ['tour.stockcount.sessionTitle', '¿Dónde y quién cuenta?'],
      texto: ['tour.stockcount.sessionText', 'Si la sucursal es grande, cuéntala por categorías, una sesión para cada una.'],
      falta: ['tour.stockcount.sessionAsk', 'Elige la sucursal y escribe quién cuenta'],
      hecho: (p) => p.conSesion, ayuda: (p) => p.llenarSesion(i18n.t('tour.stockcount.sampleOwner', 'Encargado de bodega')),
    },
    {
      id: 'iniciar', donde: 'count-start', sin: creando,
      titulo: ['tour.stockcount.startTitle', 'Inicia la sesión'],
      texto: ['tour.stockcount.startText', 'Se guarda cuánto debería haber en este momento. Para que cuadre, cuenta cuando no se esté vendiendo.'],
      falta: ['tour.stockcount.startAsk', 'Toca «Iniciar sesión»'],
      hecho: (p) => p.creada, ayuda: (p) => p.iniciarSesion(),
    },
    {
      id: 'abrir', donde: 'count-sessions', sinAnterior: true,
      titulo: ['tour.stockcount.openTitle', 'Abre tu conteo'],
      texto: ['tour.stockcount.openText', 'Aquí quedan los que no has terminado.'],
      falta: ['tour.stockcount.openAsk', 'Toca la sesión'],
      hecho: (p) => p.viendo, ayuda: (p) => p.abrirSesion(),
    },
    {
      id: 'contar', donde: 'count-lines', espera: true, sin: viendo, volver: (p) => p.cerrarSesion(),
      titulo: ['tour.stockcount.countTitle', 'Escribe lo que contaste'],
      texto: ['tour.stockcount.countText', 'La diferencia sale al momento. No cierres esta ventana antes de finalizar, o se pierde lo que escribiste.'],
      falta: ['tour.stockcount.countAsk', 'Escribe cuánto hay de cada producto'],
      hecho: (p) => p.todoContado, ayuda: (p) => p.contarTodo(),
    },
    {
      id: 'finalizar', donde: 'count-finish', sin: viendo,
      titulo: ['tour.stockcount.finishTitle', 'Finaliza el conteo'],
      texto: ['tour.stockcount.finishText', 'Todavía no cambia nada: primero revisas lo que no cuadró.'],
      falta: ['tour.stockcount.finishAsk', 'Toca «Finalizar conteo»'],
      hecho: (p) => p.enRevision || p.aplicado, ayuda: (p) => p.finalizar(),
    },
    {
      id: 'revisar', donde: 'count-summary', sinAnterior: true, sin: viendo,
      titulo: ['tour.stockcount.reviewTitle', 'Revisa las diferencias'],
      texto: ['tour.stockcount.reviewText', 'Cuántos productos no cuadran y cuánto dinero representan. Si algo se ve raro, vuelve a contarlo antes de seguir.'],
    },
    {
      id: 'aplicar', donde: 'count-apply', sin: viendo,
      titulo: ['tour.stockcount.applyTitle', 'Ajusta el inventario'],
      texto: ['tour.stockcount.applyText', 'Las existencias quedan como las contaste. Un conteo aplicado ya no se cambia.'],
      falta: ['tour.stockcount.applyAsk', 'Toca «Aplicar ajustes al inventario»'],
      hecho: (p) => p.aplicado, ayuda: (p) => p.aplicar(),
    },
    {
      id: 'historial', donde: 'count-history', aire: 0, sinAnterior: true, al: (p) => p.verHistorial(),
      titulo: ['tour.stockcount.historyTitle', 'Todos tus conteos'],
      texto: ['tour.stockcount.historyText', 'Quién contó, cuándo y cuántas unidades se ajustaron.'],
    },
  ],
};
