// Recorrido del Mayor General. Cómo se arma un paso está en pos.js.
import { practicaLedger } from './ledgerPractice.js';

export default {
  id: 'ledger',
  version: 1,
  practica: practicaLedger,
  // Con sus cifras de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  bienvenida: {
    titulo: ['tour.ledger.welcomeTitle', 'Conoce el Mayor General'],
    texto: ['tour.ledger.welcomeText', 'Aquí ves cuánto tiene cada cuenta y de dónde salió. Es solo un paseo: no cambia nada.'],
    dura: ['tour.ledger.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.ledger.doneTitle', '¡Listo, ya sabes seguirle el rastro al dinero!'],
    texto: ['tour.ledger.doneText', 'Cuando un saldo no te cuadre, ábrelo aquí y busca el movimiento.'],
    boton: ['tour.ledger.doneButton', 'Ver mi mayor'],
  },
  pasos: [
    {
      id: 'periodo', donde: 'led-period', al: (p) => p.verPestana('trial'),
      titulo: ['tour.ledger.periodTitle', 'Elige el mes'],
      texto: ['tour.ledger.periodText', 'Todo lo de la pantalla cambia con él. Si lo dejas vacío, ves todos los meses juntos.'],
    },
    {
      id: 'cifras', donde: 'led-figures', soloVer: true, al: (p) => p.verPestana('trial'),
      titulo: ['tour.ledger.figuresTitle', '¿Están cuadrados?'],
      texto: ['tour.ledger.figuresText', 'Lo que sale de una cuenta entra a otra, así que los débitos y los créditos siempre deben sumar igual. Si no, aquí sale en rojo cuánto falta.'],
    },
    {
      id: 'saldos', donde: 'led-trial', aire: 0, al: (p) => p.verPestana('trial'),
      titulo: ['tour.ledger.trialTitle', 'El saldo de cada cuenta'],
      texto: ['tour.ledger.trialText', 'Con cuánto empezó el mes, qué se movió y con cuánto terminó.'],
      falta: ['tour.ledger.trialAsk', 'Toca una cuenta para ver sus movimientos'],
      hecho: (p) => p.enMayor, ayuda: (p) => p.verCuenta(),
    },
    {
      id: 'mayor', donde: 'led-account', aire: 0, soloVer: true, sin: { cuando: (p) => p.enMayor, paso: 'saldos' }, volver: (p) => p.verPestana('trial'),
      titulo: ['tour.ledger.accountTitle', 'De dónde sale ese saldo'],
      texto: ['tour.ledger.accountText', 'Cada movimiento con su fecha, su referencia y cuánto iba quedando.'],
    },
    {
      id: 'exportar', donde: 'led-export', soloVer: true,
      titulo: ['tour.ledger.exportTitle', 'Mándaselo a tu contador'],
      texto: ['tour.ledger.exportText', 'Sale en Excel o en PDF lo mismo que estás viendo: esta cuenta, o el balance de comprobación completo.'],
    },
  ],
};
