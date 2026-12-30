// Recorrido del Punto de venta: una venta completa, de práctica.
//
// Cada paso señala algo que ya está en pantalla (data-tour="…" en POS.jsx):
//   donde    qué se ilumina
//   hasta    otro elemento: la luz abarca de `donde` hasta él (varios campos de un formulario)
//   ver      en el teléfono, cuál de las dos vistas: productos o carrito
//   al       al entrar al paso
//   falta    lo que se le pide a la persona, y `hecho`, cuándo se cumplió;
//            sin `hecho` el paso solo se lee
//   ayuda    lo hace por la persona si toca «Siguiente» sin haberlo hecho
//   espera   ya cumplido no avanza solo: se quiere ver el resultado
//   volver   deshace el paso al tocar «Anterior»
//   sin      a qué paso regresa si lo que necesita ya no está
//   si       si no se cumple, el paso no sale (con datos de ejemplo salen todos)
//   soloVer       lo iluminado no se puede tocar
//   sinAnterior   lo que se hizo ya no se deshace: no hay a dónde regresar
//
// `p` es lo que la pantalla publica con useTourScreen, más lo que la práctica
// anota con `logra`. Fuera de los pasos, `cinta(conEjemplos)` cambia el aviso
// de arriba; sin ella dice que es práctica. `ocupada(p)` suma a `p.busy` lo que
// está a medias en una parte de la pantalla.
import { practicaPos } from './posPractice.js';

const conLineas = { cuando: (p) => p.lineas > 0, paso: 'agregar' };
const cobrando = { cuando: (p) => p.cobrando, paso: 'cobrar' };

export default {
  id: 'pos',
  // Súbela si la pantalla cambia tanto que vale la pena volver a enseñarla.
  version: 2,
  practica: practicaPos,
  ocupado: ['tour.pos.busy', 'Termina o vacía la venta actual antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.pos.welcomeTitle', '¡Hola! Soy Tino'],
    texto: ['tour.pos.welcomeText', 'Te enseño a usar el Punto de venta con una venta de práctica: no se guarda, no factura y no toca tu inventario.'],
    dura: ['tour.pos.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.pos.doneTitle', '¡Listo, ya sabes vender!'],
    texto: ['tour.pos.doneText', 'Hiciste una venta de práctica completa. Si quieres repasarla, abre la ayuda cuando quieras.'],
    boton: ['tour.pos.doneButton', 'Empezar a vender'],
  },
  pasos: [
    {
      id: 'buscar', donde: 'pos-search', ver: 'products', tecla: 'F2', al: (p) => p.contar(null),
      titulo: ['tour.pos.searchTitle', 'Busca o escanea'],
      texto: ['tour.pos.searchText', 'En este campo encuentras todo: nombre, marca, medida, SKU o código de barras. Si lo escaneas, entra solo a la venta.'],
    },
    {
      // Se ve la etiqueta puesta; al seguir se quita, para que el producto entre de a uno.
      id: 'varias', donde: 'pos-search', ver: 'products', al: (p) => p.contar(100),
      titulo: ['tour.pos.timesTitle', '¿Son muchos? Pon la cantidad antes'],
      texto: ['tour.pos.timesText', 'Escribe 100* y luego busca o escanea el producto: entran 100 de una vez. Para quitar la etiqueta, tócala.'],
    },
    {
      id: 'categorias', donde: 'pos-categories', ver: 'products', si: (p) => p.conCategorias, al: (p) => p.contar(null),
      titulo: ['tour.pos.categoriesTitle', 'O ve por categoría'],
      texto: ['tour.pos.categoriesText', 'Toca una categoría para ver solo esos productos.'],
    },
    {
      id: 'agregar', donde: 'pos-products', ver: 'products', aire: 0, al: (p) => { p.contar(null); p.mostrarProductos(); },
      titulo: ['tour.pos.addTitle', 'Agrega un producto'],
      texto: ['tour.pos.addText', 'Tócalo y pasa a la venta. Si lo tocas otra vez, suma uno más.'],
      falta: ['tour.pos.addAsk', 'Toca cualquier producto'],
      hecho: (p) => p.lineas > 0, ayuda: (p) => p.agregar(),
    },
    {
      id: 'cantidad', donde: 'pos-line', ver: 'cart', sin: conLineas,
      titulo: ['tour.pos.quantityTitle', 'Ajusta la cantidad'],
      texto: ['tour.pos.quantityText', 'Usa + y −, o toca el número y escríbelo. Si el producto se vende también por caja o quintal, ahí cambias la unidad, y si llevando más baja el precio, ahí mismo te avisa. También te dice cuánto hay si no alcanza. El ícono de basura lo quita de la venta.'],
    },
    {
      id: 'cliente', donde: 'pos-client', ver: 'cart', sin: conLineas,
      titulo: ['tour.pos.clientTitle', '¿A nombre de quién?'],
      texto: ['tour.pos.clientText', 'Si no cambias nada, sale a Consumidor Final. Toca «Cambiar» para buscar por nombre o NIT. Si tiene lista de precios, la venta cambia sola a los suyos.'],
    },
    {
      id: 'descuento', donde: 'pos-discount', ver: 'cart', sin: conLineas,
      titulo: ['tour.pos.discountTitle', 'Aplica un descuento'],
      texto: ['tour.pos.discountText', 'En porcentaje o en quetzales. Si pasa de tu límite, un supervisor lo autoriza ahí mismo.'],
    },
    {
      id: 'cobrar', donde: 'pos-charge', ver: 'cart', tecla: 'F9', sin: conLineas,
      titulo: ['tour.pos.chargeTitle', 'Cobra la venta'],
      texto: ['tour.pos.chargeText', 'Aquí ves el total. Tócalo para elegir cómo te pagan.'],
      falta: ['tour.pos.chargeAsk', 'Toca «Cobrar»'],
      hecho: (p) => p.cobrando, ayuda: (p) => p.cobrar(),
    },
    {
      id: 'pago', donde: 'pos-payment', espera: true, sin: cobrando, volver: (p) => p.cerrarCobro(),
      titulo: ['tour.pos.paymentTitle', 'Recibe el pago'],
      texto: ['tour.pos.paymentText', 'Elige efectivo, tarjeta o transferencia. En efectivo, pon cuánto te dieron y el cambio sale solo. Si tu empresa vende al crédito, a los clientes que pueden también les sale «Crédito», con lo que deben y cuándo vence.'],
      falta: ['tour.pos.paymentAsk', 'Elige un monto'],
      hecho: (p) => p.pagado, ayuda: (p) => p.pagar(),
    },
    {
      id: 'confirmar', donde: 'pos-confirm', sin: cobrando,
      titulo: ['tour.pos.confirmTitle', 'Confirma y entrega el ticket'],
      texto: ['tour.pos.confirmText', 'Al confirmar sale el ticket para imprimir, descargar o enviar por correo.'],
      falta: ['tour.pos.confirmAsk', 'Toca «Confirmar cobro»'],
      hecho: (p) => p.vendido, ayuda: (p) => p.confirmar(),
    },
  ],
};
