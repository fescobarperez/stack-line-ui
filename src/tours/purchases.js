// Recorrido de Compras: una compra completa, de práctica. Cómo se arma un paso
// está en pos.js.
import { practicaPurchases } from './purchasesPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };
const viendo = { cuando: (p) => p.porRecibir, paso: 'abrir' };

export default {
  id: 'purchases',
  version: 1,
  practica: practicaPurchases,
  ocupado: ['tour.purchases.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.purchases.welcomeTitle', 'Conoce Compras'],
    texto: ['tour.purchases.welcomeText', 'Te enseño a hacer una orden de compra y a recibirla cuando llega. Es de práctica: no se le pide nada a nadie ni entra a tu inventario.'],
    dura: ['tour.purchases.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.purchases.doneTitle', '¡Listo, ya sabes comprar!'],
    texto: ['tour.purchases.doneText', 'Hiciste una compra de práctica completa, del pedido a la bodega. Ahora vuelves a las tuyas.'],
    boton: ['tour.purchases.doneButton', 'Ver mis compras'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'pur-figures', soloVer: true,
      titulo: ['tour.purchases.figuresTitle', 'Cómo van tus compras'],
      texto: ['tour.purchases.figuresText', 'Cuántas órdenes llevas, cuánto suman y lo que todavía no ha llegado.'],
    },
    {
      id: 'nueva', donde: 'pur-new',
      titulo: ['tour.purchases.newTitle', 'Haz una orden de compra'],
      texto: ['tour.purchases.newText', 'Deja por escrito qué pediste, a quién y a qué precio.'],
      falta: ['tour.purchases.newAsk', 'Toca «Nueva OC»'],
      hecho: (p) => p.creando || p.creada, ayuda: (p) => p.nuevaOrden(),
    },
    {
      id: 'destino', donde: 'pur-where', espera: true, sin: creando, volver: (p) => p.cancelarOrden(),
      titulo: ['tour.purchases.whereTitle', '¿A quién y para dónde?'],
      texto: ['tour.purchases.whereText', 'El proveedor y la sucursal que lo recibe. Si es para un proyecto, elígelo y su costo se suma ahí.'],
      falta: ['tour.purchases.whereAsk', 'Elige la sucursal destino'],
      hecho: (p) => p.conSucursal, ayuda: (p) => p.ponerDestino(),
    },
    {
      id: 'productos', donde: 'pur-search', hasta: 'pur-items', espera: true, sin: creando,
      titulo: ['tour.purchases.itemsTitle', 'Lo que vas a pedir'],
      texto: ['tour.purchases.itemsText', 'Búscalo o escanéalo arriba y pon cuánto quieres. El costo sale del producto, y lo cambias si te dieron otro precio.'],
      falta: ['tour.purchases.itemsAsk', 'Busca un producto y tócalo'],
      hecho: (p) => p.conProductos, ayuda: (p) => p.ponerProducto(),
    },
    {
      id: 'crear', donde: 'pur-create', sin: { cuando: (p) => p.conProductos, paso: 'productos' },
      titulo: ['tour.purchases.createTitle', 'Crea la orden'],
      texto: ['tour.purchases.createText', 'Queda pendiente: a tu inventario no entra nada hasta que la recibas.'],
      falta: ['tour.purchases.createAsk', 'Toca «Crear OC»'],
      hecho: (p) => p.creada, ayuda: (p) => p.crearOrden(),
    },
    {
      id: 'abrir', donde: 'pur-list', aire: 0, sinAnterior: true, al: (p) => p.quitarFiltros(),
      titulo: ['tour.purchases.openTitle', 'Cuando llegue, ábrela'],
      texto: ['tour.purchases.openText', 'La lista dice qué parte de cada orden ya recibiste.'],
      falta: ['tour.purchases.openAsk', 'Toca la orden pendiente'],
      hecho: (p) => p.porRecibir || p.recibida, ayuda: (p) => p.abrirPendiente(),
    },
    {
      id: 'recibir', donde: 'pur-receive', sin: viendo, volver: (p) => p.cerrarOrden(),
      titulo: ['tour.purchases.receiveTitle', 'Recibe la mercadería'],
      texto: ['tour.purchases.receiveText', 'Si el pedido ya no va, la cancelas desde aquí mismo.'],
      falta: ['tour.purchases.receiveAsk', 'Toca «Recibir»'],
      hecho: (p) => p.recibiendo || p.recibida, ayuda: (p) => p.recibir(),
    },
    {
      id: 'cantidades', donde: 'pur-quantities', sin: { cuando: (p) => p.recibiendo, paso: 'recibir' }, volver: (p) => p.cancelarRecibir(),
      titulo: ['tour.purchases.quantitiesTitle', 'Anota cuánto llegó'],
      texto: ['tour.purchases.quantitiesText', 'Si vino menos, cambia la cantidad: el resto queda pendiente para otra entrega.'],
    },
    {
      id: 'confirmar', donde: 'pur-confirm', sin: { cuando: (p) => p.recibiendo, paso: 'recibir' },
      titulo: ['tour.purchases.confirmTitle', 'Confirma la recepción'],
      texto: ['tour.purchases.confirmText', 'Ahora sí entra a la bodega de esa sucursal, con el costo de esta compra.'],
      falta: ['tour.purchases.confirmAsk', 'Toca «Confirmar recepción»'],
      hecho: (p) => p.recibida, ayuda: (p) => p.confirmarRecepcion(),
    },
    {
      id: 'factura', donde: 'pur-invoice', soloVer: true, sinAnterior: true,
      titulo: ['tour.purchases.invoiceTitle', 'Y cuando te den la factura'],
      texto: ['tour.purchases.invoiceText', 'La registras desde la misma orden: así sabes cuánto le debes al proveedor y cuándo vence.'],
    },
  ],
};
