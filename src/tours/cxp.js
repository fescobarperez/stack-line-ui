// Recorrido de Cuentas por Pagar: se registra la factura de un proveedor y se
// paga una. Cómo se arma un paso está en pos.js.
import { practicaCxp } from './cxpPractice.js';

const registrando = { cuando: (p) => p.registrando, paso: 'nueva' };
const pagando = { cuando: (p) => p.pagando, paso: 'pagar' };

export default {
  id: 'cxp',
  version: 1,
  practica: practicaCxp,
  ocupado: ['tour.cxp.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.cxp.welcomeTitle', 'Conoce Cuentas por Pagar'],
    texto: ['tour.cxp.welcomeText', 'Te enseño a registrar la factura de un proveedor y a pagarla. Es de práctica: no sale dinero de ninguna cuenta.'],
    dura: ['tour.cxp.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.cxp.doneTitle', '¡Listo, ya sabes pagarle a tus proveedores!'],
    texto: ['tour.cxp.doneText', 'Registraste una factura de práctica y pagaste una. Ahora vuelves a las tuyas.'],
    boton: ['tour.cxp.doneButton', 'Ver mis cuentas'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'cxp-figures', soloVer: true,
      titulo: ['tour.cxp.figuresTitle', 'Cuánto debes'],
      texto: ['tour.cxp.figuresText', 'El total que les debes a tus proveedores, lo que ya se venció y lo que has pagado.'],
    },
    {
      id: 'antiguedad', donde: 'cxp-aging', soloVer: true, al: (p) => p.verPestana('aging'),
      titulo: ['tour.cxp.agingTitle', 'A quién pagarle primero'],
      texto: ['tour.cxp.agingText', 'Tus deudas según el tiempo que llevan vencidas. Debajo está cuánto le toca a cada proveedor.'],
    },
    {
      id: 'nueva', donde: 'cxp-new',
      titulo: ['tour.cxp.newTitle', 'Registra una factura'],
      texto: ['tour.cxp.newText', 'La que te dio el proveedor, sea por mercadería o por un servicio.'],
      falta: ['tour.cxp.newAsk', 'Toca «Registrar factura»'],
      hecho: (p) => p.registrando || p.registrada, ayuda: (p) => p.nuevaFactura(),
    },
    {
      id: 'proveedor', donde: 'cxp-supplier', hasta: 'cxp-number', espera: true, sin: registrando, volver: (p) => p.cerrarFactura(),
      titulo: ['tour.cxp.supplierTitle', '¿De quién es?'],
      texto: ['tour.cxp.supplierText', 'Si viene de una orden de compra, elígela: el proveedor y el total se llenan solos.'],
      falta: ['tour.cxp.supplierAsk', 'Elige el proveedor y escribe el número'],
      hecho: (p) => p.conProveedor, ayuda: (p) => p.ponerProveedor?.(),
    },
    {
      id: 'total', donde: 'cxp-due', hasta: 'cxp-total', espera: true, sin: registrando,
      titulo: ['tour.cxp.totalTitle', '¿Cuánto es y cuándo vence?'],
      texto: ['tour.cxp.totalText', 'El vencimiento sale del plazo que te da el proveedor, y el IVA, del total. Los puedes cambiar si la factura dice otra cosa.'],
      falta: ['tour.cxp.totalAsk', 'Escribe el total de la factura'],
      hecho: (p) => p.conTotal, ayuda: (p) => p.ponerTotal?.(),
    },
    {
      id: 'guardar', donde: 'cxp-save', sin: { cuando: (p) => p.registrando && p.conTotal, paso: 'total' },
      titulo: ['tour.cxp.saveTitle', 'Regístrala'],
      texto: ['tour.cxp.saveText', 'Queda por pagar, y la partida contable se hace sola.'],
      falta: ['tour.cxp.saveAsk', 'Toca «Registrar factura»'],
      hecho: (p) => p.registrada, ayuda: (p) => p.registrarFactura?.(),
    },
    {
      id: 'pagar', donde: 'cxp-documents', aire: 0, sinAnterior: true, al: (p) => p.verPestana('bills'),
      titulo: ['tour.cxp.payTitle', 'Paga una'],
      texto: ['tour.cxp.payText', 'La tuya está de primera. Las que ya pagaste salen al filtrar por «Pagados».'],
      falta: ['tour.cxp.payAsk', 'Toca «Pagar» en cualquiera'],
      hecho: (p) => p.pagando || p.pagada, ayuda: (p) => p.pagarFactura(),
    },
    {
      id: 'forma', donde: 'cxp-payment', espera: true, sin: pagando, volver: (p) => p.cerrarPago(),
      titulo: ['tour.cxp.methodTitle', '¿Cuánto y de dónde sale?'],
      texto: ['tour.cxp.methodText', 'Viene puesto todo lo que debes: si pagas solo una parte, cámbialo. Luego elige si sale de la caja o del banco.'],
      falta: ['tour.cxp.methodAsk', 'Escribe cuánto vas a pagar'],
      hecho: (p) => p.conPago, ayuda: (p) => p.ponerPago?.(),
    },
    {
      id: 'registrar', donde: 'cxp-pay', sin: { cuando: (p) => p.pagando && p.conPago, paso: 'forma' },
      titulo: ['tour.cxp.confirmTitle', 'Registra el pago'],
      texto: ['tour.cxp.confirmText', 'La factura baja de tus deudas y el retiro queda anotado en esa cuenta.'],
      falta: ['tour.cxp.confirmAsk', 'Toca «Registrar pago»'],
      hecho: (p) => p.pagada, ayuda: (p) => p.registrarPago?.(),
    },
    {
      id: 'pagos', donde: 'cxp-payments', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestana('payments'),
      titulo: ['tour.cxp.paymentsTitle', 'Lo que ya pagaste'],
      texto: ['tour.cxp.paymentsText', 'Cada pago con su fecha, cuánto fue y cómo salió. Te sirve si un proveedor dice que no le ha llegado.'],
    },
  ],
};
