// Recorrido de la Caja de la clínica: se elige una cita atendida, se revisa su
// cuenta y se cobra. Cómo se arma un paso está en pos.js.
import { practicaSaludBilling } from './salud_billingPractice.js';

const cobra = (p) => p.puedeFacturar;
const conCuenta = { cuando: (p) => p.conCuenta, paso: 'marcar' };

export default {
  id: 'salud_billing',
  version: 1,
  practica: practicaSaludBilling,
  ocupado: ['tour.salud_billing.busy', 'Termina el cobro o quita las citas marcadas antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.salud_billing.welcomeTitle', 'Conoce la Caja de la clínica'],
    texto: ['tour.salud_billing.welcomeText', 'Te enseño a cobrar una cita con todo lo que se usó en ella. Es de práctica: no factura ni toca tu caja.'],
    dura: ['tour.salud_billing.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.salud_billing.doneTitle', '¡Listo, ya sabes cobrar una cita!'],
    texto: ['tour.salud_billing.doneText', 'Hiciste un cobro de práctica completo. Ahora vuelves a tus citas por cobrar.'],
    boton: ['tour.salud_billing.doneButton', 'Ver mis cobros'],
  },
  pasos: [
    {
      id: 'cola', donde: 'cob-queue', aire: 0, soloVer: true,
      titulo: ['tour.salud_billing.queueTitle', 'Lo que falta cobrar'],
      texto: ['tour.salud_billing.queueText', 'Las citas que ya se atendieron y nadie ha cobrado, con lo más atrasado arriba. Debajo del nombre dice quién paga, si es otra persona.'],
    },
    {
      id: 'marcar', donde: 'cob-hint', hasta: 'cob-queue', espera: true,
      titulo: ['tour.salud_billing.pickTitle', 'Marca la que vas a cobrar'],
      texto: ['tour.salud_billing.pickText', 'Pueden ser varias: la mamá que trajo a dos hijos paga una sola factura. Al marcar a uno, arriba te ofrece juntar a los demás.'],
      falta: ['tour.salud_billing.pickAsk', 'Marca una cita'],
      hecho: (p) => p.conCuenta, ayuda: (p) => p.marcarCita(),
    },
    {
      id: 'cuenta', donde: 'cob-visit', soloVer: true, sin: conCuenta, volver: (p) => p.soltarCitas(),
      titulo: ['tour.salud_billing.billTitle', 'Su cuenta ya viene hecha'],
      texto: ['tour.salud_billing.billText', 'La consulta y los insumos que registró el médico. Si tiene un paquete se descuenta de ahí, y si se le hizo algo más, lo agregas como servicio extra.'],
    },
    {
      id: 'nombre', donde: 'cob-name', espera: true, si: cobra, sin: conCuenta,
      titulo: ['tour.salud_billing.nameTitle', '¿A nombre de quién?'],
      texto: ['tour.salud_billing.nameText', 'Propone a quien paga por el paciente. También puede salir a nombre del paciente, de otro cliente o como consumidor final.'],
      falta: ['tour.salud_billing.nameAsk', 'Elige a nombre de quién sale'],
      hecho: (p) => p.conNombre, ayuda: (p) => p.ponerNombre(),
    },
    {
      id: 'pago', donde: 'cob-pay', hasta: 'cob-change', espera: true, si: cobra, sin: conCuenta,
      titulo: ['tour.salud_billing.payTitle', '¿Cómo te paga?'],
      texto: ['tour.salud_billing.payText', 'En efectivo, escribe con cuánto te paga y sale su vuelto. Si paga una parte con tarjeta, divide el pago.'],
      falta: ['tour.salud_billing.payAsk', 'Escribe cuánto recibiste'],
      hecho: (p) => p.conPago, ayuda: (p) => p.ponerPago(),
    },
    {
      id: 'facturar', donde: 'cob-charge', si: cobra, sin: { cuando: (p) => p.conCuenta && p.listaParaFacturar, paso: 'pago' },
      titulo: ['tour.salud_billing.chargeTitle', 'Factúrala'],
      texto: ['tour.salud_billing.chargeText', 'El dinero entra a tu turno de caja. Si no lo has abierto, aquí mismo te deja abrirlo.'],
      falta: ['tour.salud_billing.chargeAsk', 'Toca el botón de facturar'],
      hecho: (p) => p.cobrada, ayuda: (p) => p.facturarCitas(),
    },
    {
      id: 'resultado', donde: 'cob-result', soloVer: true, si: cobra, sinAnterior: true,
      titulo: ['tour.salud_billing.resultTitle', 'Quedó cobrada'],
      texto: ['tour.salud_billing.resultText', 'La cita sale de la lista y su factura queda en Facturación. En la agenda aparece como cobrada.'],
    },
  ],
};
