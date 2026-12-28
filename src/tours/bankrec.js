// Recorrido de Conciliación Bancaria. Cómo se arma un paso está en pos.js.
import { practicaBankrec } from './bankrecPractice.js';

export default {
  id: 'bankrec',
  version: 1,
  practica: practicaBankrec,
  ocupado: ['tour.bankrec.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.bankrec.welcomeTitle', 'Conoce la Conciliación Bancaria'],
    texto: ['tour.bankrec.welcomeText', 'Es comparar lo que dice tu banco con lo que tienes anotado aquí. Ten a la mano tu estado de cuenta; hoy practicamos con uno de ejemplo.'],
    dura: ['tour.bankrec.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.bankrec.doneTitle', '¡Listo, ya sabes conciliar!'],
    texto: ['tour.bankrec.doneText', 'Hazlo cada mes, cuando te llegue el estado de cuenta: así encuentras rápido lo que falte.'],
    boton: ['tour.bankrec.doneButton', 'Ver mi conciliación'],
  },
  pasos: [
    {
      id: 'cuenta', donde: 'rec-account',
      titulo: ['tour.bankrec.accountTitle', 'Elige la cuenta'],
      texto: ['tour.bankrec.accountText', 'Se hace una por una, con el estado de cuenta de cada una.'],
    },
    {
      id: 'movimientos', donde: 'rec-movements', aire: 0, soloVer: true,
      titulo: ['tour.bankrec.movementsTitle', 'Lo que tienes anotado'],
      texto: ['tour.bankrec.movementsText', 'Búscalos uno por uno en tu estado de cuenta. Lo que el banco tenga y aquí no, como una comisión, es lo que hace la diferencia.'],
    },
    {
      id: 'conciliar', donde: 'rec-open',
      titulo: ['tour.bankrec.openTitle', 'Compara los saldos'],
      texto: ['tour.bankrec.openText', 'Cuando ya los revisaste.'],
      falta: ['tour.bankrec.openAsk', 'Toca «Conciliar»'],
      hecho: (p) => p.conciliando || p.conciliada, ayuda: (p) => p.conciliar(),
    },
    {
      id: 'saldo', donde: 'rec-form', espera: true, sin: { cuando: (p) => p.conciliando, paso: 'conciliar' }, volver: (p) => p.cerrarConciliar(),
      titulo: ['tour.bankrec.balanceTitle', '¿Con cuánto cerró el banco?'],
      texto: ['tour.bankrec.balanceText', 'La fecha y el saldo final van tal como salen en tu estado de cuenta. Si te falta una comisión o un interés, lo anotas desde aquí mismo.'],
      falta: ['tour.bankrec.balanceAsk', 'Escribe el saldo del estado de cuenta'],
      hecho: (p) => p.conSaldo, ayuda: (p) => p.ponerSaldo(),
    },
    {
      id: 'guardar', donde: 'rec-save', sin: { cuando: (p) => p.conciliando && p.conSaldo, paso: 'saldo' },
      titulo: ['tour.bankrec.saveTitle', 'Regístrala'],
      texto: ['tour.bankrec.saveText', 'Si los dos saldos son iguales, queda conciliada y sus movimientos se marcan. Si no, queda abierta con su diferencia.'],
      falta: ['tour.bankrec.saveAsk', 'Toca «Conciliar»'],
      hecho: (p) => p.conciliada, ayuda: (p) => p.registrarConciliacion(),
    },
    {
      id: 'historial', donde: 'rec-history', aire: 0, soloVer: true, sinAnterior: true,
      titulo: ['tour.bankrec.historyTitle', 'Lo que ya conciliaste'],
      texto: ['tour.bankrec.historyText', 'Al cerrar el mes, Contabilidad te avisa si alguna cuenta quedó sin conciliar.'],
    },
  ],
};
