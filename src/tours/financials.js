// Recorrido de Estados Financieros. Cómo se arma un paso está en pos.js.
import { practicaFinancials } from './financialsPractice.js';

export default {
  id: 'financials',
  version: 1,
  practica: practicaFinancials,
  // Con sus cifras de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  bienvenida: {
    titulo: ['tour.financials.welcomeTitle', 'Conoce los Estados Financieros'],
    texto: ['tour.financials.welcomeText', 'Son dos hojas que se arman solas con tus partidas: cuánto ganaste y cuánto vale tu negocio. Te enseño a leerlas.'],
    dura: ['tour.financials.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.financials.doneTitle', '¡Listo, ya sabes leer tu negocio!'],
    texto: ['tour.financials.doneText', 'Dales una mirada cada mes, después de cerrarlo.'],
    boton: ['tour.financials.doneButton', 'Ver mis estados'],
  },
  pasos: [
    {
      id: 'periodo', donde: 'fin-period', al: (p) => p.verPestana('income'),
      titulo: ['tour.financials.periodTitle', 'Elige el período'],
      texto: ['tour.financials.periodText', 'Un mes en particular o, si lo dejas vacío, todos juntos.'],
    },
    {
      id: 'cifras', donde: 'fin-figures', soloVer: true, al: (p) => p.verPestana('income'),
      titulo: ['tour.financials.figuresTitle', '¿Ganaste o perdiste?'],
      texto: ['tour.financials.figuresText', 'Lo que entró, lo que gastaste y lo que te quedó. Al final, todo lo que tiene tu negocio.'],
    },
    {
      id: 'resultados', donde: 'fin-statement', aire: 0, soloVer: true, al: (p) => p.verPestana('income'),
      titulo: ['tour.financials.incomeTitle', 'Estado de Resultados'],
      texto: ['tour.financials.incomeText', 'Lo que vendiste menos lo que te costó y lo que gastaste. La última línea es tu ganancia o tu pérdida.'],
    },
    {
      id: 'balance', donde: 'fin-statement', aire: 0, soloVer: true, al: (p) => p.verPestana('bs'),
      titulo: ['tour.financials.balanceTitle', 'Balance General'],
      texto: ['tour.financials.balanceText', 'Lo que tienes, lo que debes y lo que es tuyo, al último día del período. Lo que tienes siempre es igual a la suma de los otros dos.'],
    },
    {
      id: 'exportar', donde: 'fin-export', hasta: 'fin-print', soloVer: true,
      titulo: ['tour.financials.exportTitle', 'Llévatelos'],
      texto: ['tour.financials.exportText', 'En Excel, en PDF o impresos, para el banco o tu contador. Sale el que tengas abierto.'],
    },
  ],
};
