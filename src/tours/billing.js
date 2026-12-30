// Recorrido de Facturación: encontrar una venta, volver a dar su ticket y
// anularla. Cómo se arma un paso está en pos.js.
import { practicaBilling } from './billingPractice.js';

const conDetalle = { cuando: (p) => p.conDetalle, paso: 'abrir' };
const anulando = { cuando: (p) => p.anulando, paso: 'anular' };

export default {
  id: 'billing',
  version: 1,
  practica: practicaBilling,
  ocupado: ['tour.billing.busy', 'Cierra la venta que tienes abierta antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.billing.welcomeTitle', 'Conoce Facturación'],
    texto: ['tour.billing.welcomeText', 'Te enseño a encontrar una venta, volver a dar su ticket y anularla. Son ventas de ejemplo: no se guarda nada ni se envía a la SAT.'],
    dura: ['tour.billing.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.billing.doneTitle', '¡Listo, ya conoces Facturación!'],
    texto: ['tour.billing.doneText', 'Practicaste cómo encontrar una venta y anularla. Ahora vuelves a ver tus ventas de verdad.'],
    boton: ['tour.billing.doneButton', 'Ver mis ventas'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'billing-figures', soloVer: true,
      titulo: ['tour.billing.figuresTitle', 'Lo que llevas facturado'],
      texto: ['tour.billing.figuresText', 'El total y su IVA, las ventas vigentes y las anuladas. Una venta anulada ya no suma.'],
    },
    {
      id: 'buscar', donde: 'billing-filters',
      titulo: ['tour.billing.searchTitle', 'Encuentra una venta'],
      texto: ['tour.billing.searchText', 'Búscala por documento, cliente o NIT, o fíltrala por estado y forma de pago.'],
    },
    {
      id: 'abrir', donde: 'billing-sales', aire: 0, al: (p) => p.mostrarVentas(),
      titulo: ['tour.billing.openTitle', 'Abre una venta'],
      texto: ['tour.billing.openText', 'Ahí están su ticket, sus datos y todo lo que puedes hacer con ella.'],
      falta: ['tour.billing.openAsk', 'Toca cualquier venta'],
      hecho: (p) => p.conDetalle, ayuda: (p) => p.abrirVenta(),
    },
    {
      id: 'ticket', donde: 'billing-ticket', soloVer: true, sin: conDetalle, volver: (p) => p.cerrarVenta(),
      titulo: ['tour.billing.ticketTitle', 'Vuelve a dar el ticket'],
      texto: ['tour.billing.ticketText', 'Reimprímelo, descárgalo en PDF o envíalo por correo al cliente.'],
    },
    {
      id: 'fel', donde: 'billing-fel', si: (p) => p.conFel, sin: conDetalle,
      titulo: ['tour.billing.felTitle', 'Su factura ante la SAT'],
      texto: ['tour.billing.felText', 'El número con que la SAT la reconoce. Si la SAT no la acepta, aquí ves por qué, la corriges y la reenvías.'],
    },
    {
      id: 'anular', donde: 'billing-void', sin: conDetalle,
      titulo: ['tour.billing.voidTitle', 'Anula si hubo un error'],
      texto: ['tour.billing.voidText', 'Deshace la venta completa: lo vendido vuelve al inventario y deja de contar en tus reportes.'],
      falta: ['tour.billing.voidAsk', 'Toca «Anular venta»'],
      hecho: (p) => p.anulando || p.anulada, ayuda: (p) => p.pedirAnular(),
    },
    {
      id: 'motivo', donde: 'billing-reason', espera: true, sin: anulando, volver: (p) => p.cerrarAnular(),
      titulo: ['tour.billing.reasonTitle', 'Escribe por qué'],
      texto: ['tour.billing.reasonText', 'Es obligatorio y queda guardado con tu usuario.'],
      falta: ['tour.billing.reasonAsk', 'Escribe el motivo'],
      hecho: (p) => p.conMotivo, ayuda: (p) => p.escribirMotivo(),
    },
    {
      id: 'confirmar', donde: 'billing-confirm', sin: anulando,
      titulo: ['tour.billing.confirmTitle', 'Confirma la anulación'],
      texto: ['tour.billing.confirmText', 'No se puede deshacer: si te equivocaste de venta, habría que hacerla otra vez.'],
      falta: ['tour.billing.voidAsk', 'Toca «Anular venta»'],
      hecho: (p) => p.anulada, ayuda: (p) => p.confirmarAnular(),
    },
    {
      id: 'libro', donde: 'billing-book', soloVer: true, si: (p) => p.conFel, sinAnterior: true, al: (p) => p.verLibro(),
      titulo: ['tour.billing.bookTitle', 'El libro de ventas, ya hecho'],
      texto: ['tour.billing.bookText', 'Las facturas de cada mes con su IVA. Expórtalo a Excel o PDF para tu contador.'],
    },
  ],
};
