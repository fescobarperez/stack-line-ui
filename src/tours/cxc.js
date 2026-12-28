// Recorrido de Cuentas por Cobrar: quién debe, desde cuándo, y un cobro
// completo con su recibo. Cómo se arma un paso está en pos.js.
import { practicaCxc } from './cxcPractice.js';

const cobrando = { cuando: (p) => p.cobrando, paso: 'cobrar' };

export default {
  id: 'cxc',
  version: 1,
  practica: practicaCxc,
  ocupado: ['tour.cxc.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.cxc.welcomeTitle', 'Conoce Cuentas por Cobrar'],
    texto: ['tour.cxc.welcomeText', 'Te enseño a ver quién te debe y desde cuándo, y a registrar lo que te pagan. Es de práctica: no entra dinero a tu caja.'],
    dura: ['tour.cxc.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.cxc.doneTitle', '¡Listo, ya sabes cobrar!'],
    texto: ['tour.cxc.doneText', 'Registraste un cobro de práctica. Ahora vuelves a tus cuentas.'],
    boton: ['tour.cxc.doneButton', 'Ver mis cuentas'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'cxc-figures', soloVer: true,
      titulo: ['tour.cxc.figuresTitle', 'Cuánto te deben'],
      texto: ['tour.cxc.figuresText', 'El total, lo que ya se venció y lo que lleva más de 60 días. Los anticipos van aparte: es dinero que tus clientes tienen a favor.'],
    },
    {
      id: 'antiguedad', donde: 'cxc-aging', soloVer: true, al: (p) => p.verPestana('aging'),
      titulo: ['tour.cxc.agingTitle', 'Desde cuándo'],
      texto: ['tour.cxc.agingText', 'Lo que te deben según el tiempo que lleva vencido. Debajo está cuánto es de cada cliente: empieza por lo más viejo.'],
    },
    {
      id: 'cobrar', donde: 'cxc-documents', aire: 0, al: (p) => p.verPestana('invoices'),
      titulo: ['tour.cxc.collectTitle', 'Cobra un documento'],
      texto: ['tour.cxc.collectText', 'Cada venta al crédito, con su vencimiento y lo que falta por pagar.'],
      falta: ['tour.cxc.collectAsk', 'Toca «Cobrar» en cualquiera'],
      hecho: (p) => p.cobrando || p.cobrada, ayuda: (p) => p.cobrarDocumento(),
    },
    {
      id: 'monto', donde: 'cxc-amount', espera: true, sin: cobrando, volver: (p) => p.cerrarCobro(),
      titulo: ['tour.cxc.amountTitle', '¿Cuánto te pagó?'],
      texto: ['tour.cxc.amountText', 'Puede ser todo o solo una parte: lo demás sigue pendiente. Si paga de más, le queda a favor.'],
      falta: ['tour.cxc.amountAsk', 'Escribe el monto'],
      hecho: (p) => p.conMonto, ayuda: (p) => p.ponerMonto?.(),
    },
    {
      id: 'metodo', donde: 'cxc-method', hasta: 'cxc-account', sin: cobrando,
      titulo: ['tour.cxc.methodTitle', '¿Cómo te pagó?'],
      texto: ['tour.cxc.methodText', 'En efectivo entra a tu caja. Con transferencia o depósito, eliges a qué cuenta del banco llegó.'],
    },
    {
      id: 'registrar', donde: 'cxc-save', sin: { cuando: (p) => p.cobrando && p.conMonto, paso: 'monto' },
      titulo: ['tour.cxc.saveTitle', 'Regístralo'],
      texto: ['tour.cxc.saveText', 'Baja lo que te debe al momento, y la partida contable se hace sola.'],
      falta: ['tour.cxc.saveAsk', 'Toca «Registrar abono»'],
      hecho: (p) => p.cobrada, ayuda: (p) => p.registrarCobro?.(),
    },
    {
      id: 'saldo', donde: 'cxc-documents', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestana('invoices'),
      titulo: ['tour.cxc.balanceTitle', 'Lo que falta'],
      texto: ['tour.cxc.balanceText', 'Si te pagó solo una parte, el documento sigue aquí con lo que aún te debe. Cuando lo termine de pagar, sale solo de la lista.'],
    },
    {
      id: 'recibo', donde: 'cxc-payments', aire: 0, soloVer: true, al: (p) => p.verPestana('payments'),
      titulo: ['tour.cxc.receiptTitle', 'Dale su recibo'],
      texto: ['tour.cxc.receiptText', 'Cada cobro tiene su número. Con la impresora le das el papel, y el reloj avisa si ya se imprimió antes.'],
    },
  ],
};
