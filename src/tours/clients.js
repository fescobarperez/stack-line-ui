// Recorrido de Clientes: se registra uno con su crédito, se abre su ficha y se
// convierte un prospecto. Cómo se arma un paso está en pos.js.
import { practicaClients } from './clientsPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nuevo' };

export default {
  id: 'clients',
  version: 1,
  practica: practicaClients,
  // El prospecto abierto lo sabe su pestaña, no la pantalla.
  ocupada: (p) => p.viendoProspecto,
  ocupado: ['tour.clients.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.clients.welcomeTitle', 'Conoce Clientes'],
    texto: ['tour.clients.welcomeText', 'Te enseño a registrar un cliente, darle crédito y convertir en cliente a quien te escribió. Es de práctica: no se guarda ni se le escribe a nadie.'],
    dura: ['tour.clients.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.clients.doneTitle', '¡Listo, ya conoces a tus clientes!'],
    texto: ['tour.clients.doneText', 'Registraste un cliente de práctica y convertiste un prospecto. Ahora vuelves a los tuyos.'],
    boton: ['tour.clients.doneButton', 'Ver mis clientes'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'cli-figures', soloVer: true,
      titulo: ['tour.clients.figuresTitle', 'Tus clientes de un vistazo'],
      texto: ['tour.clients.figuresText', 'Cuántos tienes, cuánto te deben entre todos, cuánto crédito les has dado y a cuántos bloqueaste.'],
    },
    {
      id: 'nuevo', donde: 'cli-new', al: (p) => p.verPestana('lista'),
      titulo: ['tour.clients.newTitle', 'Registra un cliente'],
      texto: ['tour.clients.newText', 'Con sus datos guardados, facturarle, cotizarle o fiarle es cosa de elegirlo de la lista.'],
      falta: ['tour.clients.newAsk', 'Toca «Nuevo cliente»'],
      hecho: (p) => p.creando || p.registrado, ayuda: (p) => p.nuevoCliente(),
    },
    {
      id: 'datos', donde: 'cli-name', hasta: 'cli-type', espera: true, sin: creando, volver: (p) => p.cerrarNuevo(),
      titulo: ['tour.clients.dataTitle', '¿Quién es?'],
      texto: ['tour.clients.dataText', 'Escribe su NIT y su nombre se busca solo en la SAT. Si es consumidor final, deja «CF». El tipo sirve para tus promociones.'],
      falta: ['tour.clients.dataAsk', 'Escribe su nombre'],
      hecho: (p) => p.conNombre, ayuda: (p) => p.ponerDatos(),
    },
    {
      id: 'credito', donde: 'cli-credit', hasta: 'cli-terms', espera: true, sin: creando,
      titulo: ['tour.clients.creditTitle', '¿Le vas a fiar?'],
      texto: ['tour.clients.creditText', 'El límite es lo más que te puede deber, y el plazo, los días que tiene para pagar cada compra. Con el límite en 0 no hay tope, pero la caja solo le vende al crédito a quien lo tiene definido (se cambia en Configuración).'],
      falta: ['tour.clients.creditAsk', 'Ponle un límite y un plazo'],
      hecho: (p) => p.conCredito, ayuda: (p) => p.ponerCredito(),
    },
    {
      id: 'lista', donde: 'cli-price-list', espera: true, si: (p) => p.conListas, sin: creando,
      titulo: ['tour.clients.priceListTitle', '¿Le vendes más barato?'],
      texto: ['tour.clients.priceListText', 'Elige su lista de precios y la caja y las cotizaciones le ponen su precio solas. Vacía, paga el precio público.'],
      falta: ['tour.clients.priceListAsk', 'Elige una lista'],
      hecho: (p) => p.conLista, ayuda: (p) => p.ponerLista(),
    },
    {
      id: 'guardar', donde: 'cli-save', sin: { cuando: (p) => p.creando && p.conNombre, paso: 'datos' },
      titulo: ['tour.clients.saveTitle', 'Guárdalo'],
      texto: ['tour.clients.saveText', 'Queda en tu lista, y también lo encuentras al cobrar y al cotizar.'],
      falta: ['tour.clients.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.registrado, ayuda: (p) => p.guardarCliente?.(),
    },
    {
      id: 'abrir', donde: 'cli-list', aire: 0, sinAnterior: true, al: (p) => p.verPestana('lista'),
      titulo: ['tour.clients.openTitle', 'Ábrelo'],
      texto: ['tour.clients.openText', 'La lista dice cuánto te debe cada uno.'],
      falta: ['tour.clients.openAsk', 'Toca el que acabas de registrar'],
      hecho: (p) => p.viendoCliente, ayuda: (p) => p.abrirCliente(),
    },
    {
      id: 'ficha', donde: 'cli-card', soloVer: true, sin: { cuando: (p) => p.viendoCliente, paso: 'abrir' }, volver: (p) => p.cerrarCliente(),
      titulo: ['tour.clients.cardTitle', 'Todo lo de ese cliente'],
      texto: ['tour.clients.cardText', 'Cuánto crédito le queda, lo que te debe, sus pagos y sus notas. Desde aquí lo editas, y si te debe, le registras un pago.'],
    },
    {
      id: 'deben', donde: 'cli-owing', aire: 0, soloVer: true, al: (p) => { p.cerrarCliente(); p.verPestana('cxc'); },
      titulo: ['tour.clients.owingTitle', 'Quién te debe'],
      texto: ['tour.clients.owingText', 'Aquí solo salen los que tienen saldo, con qué parte de su límite ya usaron. En rojo, los que casi lo llenan.'],
    },
    {
      id: 'prospectos', donde: 'cli-leads', aire: 0, al: (p) => p.verPestana('prospectos'),
      titulo: ['tour.clients.leadsTitle', 'Quién quiere comprarte'],
      texto: ['tour.clients.leadsText', 'Los que dejaron sus datos con TINO, por WhatsApp o en el formulario de tu web. Llegan aquí solos.'],
      falta: ['tour.clients.leadsAsk', 'Toca un prospecto'],
      hecho: (p) => p.viendoProspecto || p.convirtiendo || p.convertido, ayuda: (p) => p.abrirProspecto?.(),
    },
    {
      id: 'convertir', donde: 'cli-convert', sin: { cuando: (p) => p.viendoProspecto, paso: 'prospectos' }, volver: (p) => p.cerrarProspecto?.(),
      titulo: ['tour.clients.convertTitle', 'Conviértelo en cliente'],
      texto: ['tour.clients.convertText', 'Cuando ya va en serio. Si solo hablaste con esa persona, márcala como contactada y sigue pendiente.'],
      falta: ['tour.clients.convertAsk', 'Toca «Convertir en cliente»'],
      hecho: (p) => p.convirtiendo || p.convertido, ayuda: (p) => p.convertirProspecto?.(),
    },
    {
      id: 'terminar', donde: 'cli-form', sin: { cuando: (p) => p.convirtiendo, paso: 'convertir' }, volver: (p) => p.cerrarNuevo(),
      titulo: ['tour.clients.finishTitle', 'Sus datos ya vienen puestos'],
      texto: ['tour.clients.finishText', 'Su contacto y lo que pidió quedan en las notas. Completa lo que falte y guárdalo.'],
      falta: ['tour.clients.finishAsk', 'Toca «Guardar»'],
      hecho: (p) => p.convertido, ayuda: (p) => p.guardarCliente?.(),
    },
  ],
};
