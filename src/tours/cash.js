// Recorrido de Caja y Cortes: un turno completo, de práctica. Cómo se arma un
// paso está en pos.js.
import { practicaCash } from './cashPractice.js';

const abriendo = { cuando: (p) => p.abriendo, paso: 'abrir' };
const cerrando = { cuando: (p) => p.cerrando, paso: 'cerrar' };

export default {
  id: 'cash',
  version: 1,
  practica: practicaCash,
  ocupado: ['tour.cash.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.cash.welcomeTitle', 'Conoce Caja y Cortes'],
    texto: ['tour.cash.welcomeText', 'Te enseño a abrir tu turno, ver cómo va y cerrarlo contando el efectivo. Es de práctica: no abre ni cierra ninguna caja de verdad.'],
    dura: ['tour.cash.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.cash.doneTitle', '¡Listo, ya sabes abrir y cerrar caja!'],
    texto: ['tour.cash.doneText', 'Hiciste un turno de práctica completo. Cuando vayas a vender, abre el tuyo.'],
    boton: ['tour.cash.doneButton', 'Ir a mi caja'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'cash-figures', soloVer: true,
      titulo: ['tour.cash.figuresTitle', 'Cómo van tus cajas'],
      texto: ['tour.cash.figuresText', 'Cuántas están abiertas, lo que llevan vendido, los cortes de hoy y en cuántos sobró o faltó dinero.'],
    },
    {
      id: 'abrir', donde: 'cash-open',
      titulo: ['tour.cash.openTitle', 'Abre tu caja'],
      texto: ['tour.cash.openText', 'Se hace al empezar tu turno, antes de la primera venta.'],
      falta: ['tour.cash.openAsk', 'Toca «Abrir caja»'],
      hecho: (p) => p.abriendo || p.abierto, ayuda: (p) => p.pedirAbrir(),
    },
    {
      id: 'fondo', donde: 'cash-fund', espera: true, sin: abriendo, volver: (p) => p.cancelarAbrir(),
      titulo: ['tour.cash.fundTitle', 'Elige la caja y el fondo'],
      texto: ['tour.cash.fundText', 'El fondo es el efectivo con que empiezas, para dar cambio.'],
      falta: ['tour.cash.fundAsk', 'Elige una caja'],
      hecho: (p) => p.conCaja, ayuda: (p) => p.elegirCaja(),
    },
    {
      id: 'empezar', donde: 'cash-start', sin: abriendo,
      titulo: ['tour.cash.startTitle', 'Empieza el turno'],
      texto: ['tour.cash.startText', 'Desde aquí, lo que cobres en el Punto de venta se suma solo a tu turno.'],
      falta: ['tour.cash.openAsk', 'Toca «Abrir caja»'],
      hecho: (p) => p.abierto, ayuda: (p) => p.abrirCaja(),
    },
    {
      id: 'turno', donde: 'cash-shift', sinAnterior: true,
      titulo: ['tour.cash.shiftTitle', 'Tu turno, en vivo'],
      texto: ['tour.cash.shiftText', 'Hagamos como que ya vendiste un rato. Aquí ves cuánto llevas en total, en efectivo y con tarjeta; si lo tocas, sale el detalle.'],
    },
    {
      id: 'cerrar', donde: 'cash-close',
      titulo: ['tour.cash.closeTitle', 'Cierra al terminar'],
      texto: ['tour.cash.closeText', 'El corte compara lo que debería haber en la gaveta con lo que cuentas.'],
      falta: ['tour.cash.closeAsk', 'Toca «Cerrar caja»'],
      hecho: (p) => p.cerrando || p.cerrado, ayuda: (p) => p.pedirCerrar(),
    },
    {
      id: 'contar', donde: 'cash-count', sin: { cuando: (p) => p.cerrando || p.cerrado, paso: 'cerrar' }, volver: (p) => p.cancelarCerrar(),
      titulo: ['tour.cash.countTitle', 'Cuenta el efectivo'],
      texto: ['tour.cash.countText', 'Arriba está lo que debería haber. Escribe lo que contaste y te dice si sobra o falta; con «Contar billetes y monedas» lo suma por ti. Lo que vendiste al crédito sale aparte: no es dinero en la gaveta.'],
    },
    {
      id: 'corte', donde: 'cash-confirm', sin: cerrando,
      titulo: ['tour.cash.confirmTitle', 'Guarda el corte'],
      texto: ['tour.cash.confirmText', 'Si sobró o faltó, la diferencia entra sola a Contabilidad. Para seguir vendiendo se abre un turno nuevo.'],
      falta: ['tour.cash.closeAsk', 'Toca «Cerrar caja»'],
      hecho: (p) => p.cerrado, ayuda: (p) => p.cerrarCaja(),
    },
    {
      id: 'historial', donde: 'cash-history', aire: 0, sinAnterior: true, al: (p) => p.verHistorial(),
      titulo: ['tour.cash.historyTitle', 'Todos tus cortes'],
      texto: ['tour.cash.historyText', 'Quién tuvo cada caja, cuánto vendió y si al final sobró o faltó.'],
    },
  ],
};
