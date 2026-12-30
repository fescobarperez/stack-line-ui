// Recorrido de Cotizaciones: una completa, de los materiales a la aprobación.
// Cómo se arma un paso está en pos.js.
import { practicaQuotes } from './quotesPractice.js';

const armando = { cuando: (p) => p.armando, paso: 'nueva' };
const viendo = { cuando: (p) => p.viendo, paso: 'abrir' };

export default {
  id: 'quotes',
  version: 1,
  practica: practicaQuotes,
  ocupado: ['tour.quotes.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.quotes.welcomeTitle', 'Conoce Cotizaciones'],
    texto: ['tour.quotes.welcomeText', 'Te enseño a hacer una cotización, ponerle tu ganancia y enviarla. Es de práctica: a nadie le llega nada.'],
    dura: ['tour.quotes.duration', 'Unos 4 minutos'],
  },
  final: {
    titulo: ['tour.quotes.doneTitle', '¡Listo, ya sabes cotizar!'],
    texto: ['tour.quotes.doneText', 'Hiciste una cotización de práctica completa, de los materiales a la aprobación. Ahora vuelves a las tuyas.'],
    boton: ['tour.quotes.doneButton', 'Ver mis cotizaciones'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'quo-figures', soloVer: true,
      titulo: ['tour.quotes.figuresTitle', 'Cómo van tus cotizaciones'],
      texto: ['tour.quotes.figuresText', 'Las que están en proceso, las que ya te aprobaron y las que se vencieron o te rechazaron.'],
    },
    {
      id: 'nueva', donde: 'quo-new',
      titulo: ['tour.quotes.newTitle', 'Haz una cotización'],
      texto: ['tour.quotes.newText', 'Sale de los materiales de un proyecto: así sabes cuánto te cuesta antes de ponerle precio.'],
      falta: ['tour.quotes.newAsk', 'Toca «Nueva cotización»'],
      hecho: (p) => p.eligiendo || p.armando || p.cotizada, ayuda: (p) => p.nuevaCotizacion(),
    },
    {
      id: 'proyecto', donde: 'quo-project', sin: { cuando: (p) => p.eligiendo, paso: 'nueva' }, volver: (p) => p.cancelarCotizacion(),
      titulo: ['tour.quotes.projectTitle', '¿Para qué proyecto es?'],
      texto: ['tour.quotes.projectText', 'El cliente es el del proyecto. Si todavía no lo tienes, créalo antes en Proyectos.'],
      falta: ['tour.quotes.projectAsk', 'Elige el proyecto'],
      hecho: (p) => p.armando || p.cotizada, ayuda: (p) => p.elegirProyecto(),
    },
    {
      id: 'lineas', donde: 'quo-tree', espera: true, sin: armando, volver: (p) => p.otroProyecto(),
      titulo: ['tour.quotes.linesTitle', 'Lo que vas a cotizar'],
      texto: ['tour.quotes.linesText', 'Una carpeta entera se vuelve una línea. Tu cliente ve el nombre y el precio, no los materiales que lleva.'],
      falta: ['tour.quotes.linesAsk', 'Toca «Carpeta como línea» en una carpeta'],
      hecho: (p) => p.conLineas, ayuda: (p) => p.tomarCarpeta(),
    },
    {
      id: 'precio', donde: 'quo-lines', hasta: 'quo-profit', espera: true, sin: { cuando: (p) => p.conLineas, paso: 'lineas' },
      titulo: ['tour.quotes.priceTitle', 'El precio y tu ganancia'],
      texto: ['tour.quotes.priceText', 'Empieza en lo que te cuestan los materiales. Abajo le sumas tu ganancia, en monto o en porcentaje: el cliente no la ve aparte.'],
      falta: ['tour.quotes.priceAsk', 'Escribe cuánto quieres ganar'],
      hecho: (p) => p.conGanancia, ayuda: (p) => p.ponerGanancia(),
    },
    {
      id: 'crear', donde: 'quo-create', sin: { cuando: (p) => p.conLineas, paso: 'lineas' },
      titulo: ['tour.quotes.createTitle', 'Créala'],
      texto: ['tour.quotes.createText', 'Queda en borrador: nadie la recibe hasta que tú la envíes.'],
      falta: ['tour.quotes.createAsk', 'Toca «Crear cotización»'],
      hecho: (p) => p.cotizada, ayuda: (p) => p.crearCotizacion(),
    },
    {
      id: 'abrir', donde: 'quo-list', aire: 0, sinAnterior: true, al: (p) => p.quitarFiltros(),
      titulo: ['tour.quotes.openTitle', 'Ábrela'],
      texto: ['tour.quotes.openText', 'La lista dice en qué va cada una: borrador, enviada, aprobada.'],
      falta: ['tour.quotes.openAsk', 'Toca la que está en borrador'],
      hecho: (p) => p.viendo === 'borrador', ayuda: (p) => p.abrirBorrador(),
    },
    {
      id: 'total', donde: 'quo-total', soloVer: true, sin: viendo, volver: (p) => p.cerrarCotizacion(),
      titulo: ['tour.quotes.totalTitle', 'De dónde sale el total'],
      texto: ['tour.quotes.totalText', 'Lo que cotizaste, tus gastos y tu ganancia; y al final, el IVA. Se calcula solo.'],
    },
    {
      id: 'plan', donde: 'quo-plan', espera: true, sin: viendo,
      titulo: ['tour.quotes.planTitle', '¿Cómo te lo van a pagar?'],
      texto: ['tour.quotes.planText', 'Parte el total en cuotas, con anticipo si quieres. Para poder enviarla, las cuotas tienen que sumar el total.'],
      falta: ['tour.quotes.planAsk', 'Toca «Generar plan»'],
      hecho: (p) => p.planCompleto, ayuda: (p) => p.generarPlan(),
    },
    {
      id: 'enviar', donde: 'quo-send', sin: { cuando: (p) => p.planCompleto, paso: 'plan' },
      titulo: ['tour.quotes.sendTitle', 'Envíasela a tu cliente'],
      texto: ['tour.quotes.sendText', 'Le llega a su correo con el PDF. Ahora estás practicando, así que no sale nada.'],
      falta: ['tour.quotes.sendAsk', 'Toca «Enviar al cliente»'],
      hecho: (p) => ['enviada', 'aprobada'].includes(p.viendo), ayuda: (p) => p.enviarCotizacion(),
    },
    {
      id: 'aprobar', donde: 'quo-approve', sinAnterior: true, sin: viendo,
      titulo: ['tour.quotes.approveTitle', 'Cuando te diga que sí'],
      texto: ['tour.quotes.approveText', 'Márcala aprobada y su proyecto queda abierto. Si te dijo que no, con «Rechazar», en el menú ⋮, los materiales quedan libres para otra.'],
      falta: ['tour.quotes.approveAsk', 'Toca «Marcar aprobada»'],
      hecho: (p) => p.viendo === 'aprobada', ayuda: (p) => p.aprobarCotizacion(),
    },
    {
      id: 'vender', donde: 'quo-sell', soloVer: true, sinAnterior: true, sin: viendo,
      titulo: ['tour.quotes.sellTitle', 'Y por último, factúrala'],
      texto: ['tour.quotes.sellText', '«Convertir a venta» hace la factura con estos mismos datos: no vuelves a escribir nada.'],
    },
    {
      id: 'proveedores', donde: 'quo-type', soloVer: true, sinAnterior: true, al: (p) => p.cerrarCotizacion(),
      titulo: ['tour.quotes.suppliersTitle', 'También le cotizas a tus proveedores'],
      texto: ['tour.quotes.suppliersText', 'En «A proveedores» les pides precio y, cuando te conviene uno, lo conviertes en orden de compra.'],
    },
  ],
};
