// Recorrido de Devoluciones: una nota de crédito completa, de práctica. Cómo se
// arma un paso está en pos.js.
import { practicaReturns } from './returnsPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };
const conVenta = { cuando: (p) => p.conVenta, paso: 'venta' };

export default {
  id: 'returns',
  version: 1,
  practica: practicaReturns,
  ocupado: ['tour.returns.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.returns.welcomeTitle', 'Conoce Devoluciones'],
    texto: ['tour.returns.welcomeText', 'Te enseño a hacer una nota de crédito cuando un cliente devuelve algo. Es de práctica: no se guarda, no factura y no toca tu inventario ni tu caja.'],
    dura: ['tour.returns.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.returns.doneTitle', '¡Listo, ya sabes hacer una devolución!'],
    texto: ['tour.returns.doneText', 'Hiciste una nota de crédito de práctica completa. Si quieres repasarla, abre la ayuda cuando quieras.'],
    boton: ['tour.returns.doneButton', 'Ver mis devoluciones'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'returns-figures', soloVer: true,
      titulo: ['tour.returns.figuresTitle', 'Lo que has devuelto'],
      texto: ['tour.returns.figuresText', 'Cuántas notas de crédito llevas este mes, por cuánto, y si a la SAT le falta autorizar alguna.'],
    },
    {
      id: 'nueva', donde: 'returns-new',
      titulo: ['tour.returns.newTitle', 'Empieza una devolución'],
      texto: ['tour.returns.newText', 'Siempre sale de una venta que ya hiciste.'],
      falta: ['tour.returns.newAsk', 'Toca «Nueva nota de crédito»'],
      hecho: (p) => p.creando || p.emitida, ayuda: (p) => p.nuevaNota(),
    },
    {
      id: 'venta', donde: 'returns-sale', sin: creando, volver: (p) => p.cerrarNota(),
      titulo: ['tour.returns.saleTitle', 'Busca la venta'],
      texto: ['tour.returns.saleText', 'Por número, cliente o NIT. De ahí salen solos los productos, los precios y el IVA.'],
      falta: ['tour.returns.saleAsk', 'Elige una venta'],
      hecho: (p) => p.conVenta, ayuda: (p) => p.elegirPrimera(),
    },
    {
      id: 'tipo', donde: 'returns-type', sin: conVenta,
      titulo: ['tour.returns.typeTitle', '¿Qué pasó?'],
      texto: ['tour.returns.typeText', 'Devolución si regresan algunos productos, anulación total si regresa todo, y descuento si solo le devuelves dinero.'],
    },
    {
      id: 'cantidad', donde: 'returns-amount', espera: true, sin: conVenta,
      titulo: ['tour.returns.amountTitle', '¿Cuánto regresa?'],
      texto: ['tour.returns.amountText', 'Pon las unidades y el monto se calcula solo, al precio que se vendió.'],
      falta: ['tour.returns.amountAsk', 'Escribe cuánto devuelve'],
      hecho: (p) => p.conMonto, ayuda: (p) => p.devolverUno(),
    },
    {
      id: 'motivo', donde: 'returns-reason', espera: true, sin: conVenta,
      titulo: ['tour.returns.reasonTitle', 'Anota el motivo'],
      texto: ['tour.returns.reasonText', 'Queda en la nota, para saber después por qué se hizo.'],
      falta: ['tour.returns.reasonAsk', 'Escribe el motivo'],
      hecho: (p) => p.conMotivo, ayuda: (p) => p.escribirMotivo(),
    },
    {
      id: 'medio', donde: 'returns-method', sin: conVenta,
      titulo: ['tour.returns.methodTitle', 'Cómo se lo devuelves'],
      texto: ['tour.returns.methodText', 'En efectivo sale de una caja abierta. También puede ser con tarjeta, transferencia, cheque o a la cuenta del cliente.'],
    },
    {
      id: 'emitir', donde: 'returns-issue', sin: { cuando: (p) => p.conMonto, paso: 'cantidad' },
      titulo: ['tour.returns.issueTitle', 'Emite la nota'],
      texto: ['tour.returns.issueText', 'Se certifica ante la SAT y lo devuelto regresa a tu inventario.'],
      falta: ['tour.returns.issueAsk', 'Toca «Emitir y enviar a FEL»'],
      hecho: (p) => p.emitida, ayuda: (p) => p.emitirNota(),
    },
    {
      id: 'lista', donde: 'returns-list', aire: 0, sinAnterior: true,
      titulo: ['tour.returns.listTitle', 'Aquí queda registrada'],
      texto: ['tour.returns.listText', 'Tócala para ver su detalle. Si la SAT rechaza alguna, desde aquí la vuelves a enviar.'],
    },
  ],
};
