// Recorrido de Proyectos: se crea uno y se le agregan materiales, y en otro ya
// en marcha se lee cuánto deja. Cómo se arma un paso está en pos.js.
import { practicaProjects } from './projectsPractice.js';

const viendo = { cuando: (p) => p.viendo, paso: 'abrir' };
const creando = { cuando: (p) => p.creando, paso: 'nuevo' };

export default {
  id: 'projects',
  version: 1,
  practica: practicaProjects,
  ocupado: ['tour.projects.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.projects.welcomeTitle', 'Conoce Proyectos'],
    texto: ['tour.projects.welcomeText', 'Te enseño a llevar un trabajo de principio a fin y a saber cuánto te deja. Es de práctica: no se guarda nada.'],
    dura: ['tour.projects.duration', 'Unos 4 minutos'],
  },
  final: {
    titulo: ['tour.projects.doneTitle', '¡Listo, ya sabes llevar un proyecto!'],
    texto: ['tour.projects.doneText', 'Creaste uno de práctica y viste cómo se lee uno en marcha. Ahora vuelves a los tuyos.'],
    boton: ['tour.projects.doneButton', 'Ver mis proyectos'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'pro-figures', soloVer: true,
      titulo: ['tour.projects.figuresTitle', 'Tus trabajos en cuatro números'],
      texto: ['tour.projects.figuresText', 'Cuántos hay en marcha, cuánto te van a pagar por ellos, cuánto llevas gastado y lo que te va quedando.'],
    },
    {
      id: 'nuevo', donde: 'pro-new',
      titulo: ['tour.projects.newTitle', 'Empieza un proyecto'],
      texto: ['tour.projects.newText', 'Un proyecto junta todo lo de un trabajo: materiales, cotizaciones, gastos y cobros.'],
      falta: ['tour.projects.newAsk', 'Toca «Nuevo proyecto»'],
      hecho: (p) => p.creando || p.proyectoCreado, ayuda: (p) => p.nuevoProyecto(),
    },
    {
      id: 'datos', donde: 'pro-form', espera: true, sin: creando, volver: (p) => p.cancelarProyecto(),
      titulo: ['tour.projects.formTitle', '¿Qué trabajo es y para quién?'],
      texto: ['tour.projects.formText', 'Con el nombre y el cliente basta. Si el cliente es nuevo, lo creas aquí mismo.'],
      falta: ['tour.projects.formAsk', 'Escribe el nombre y elige el cliente'],
      hecho: (p) => p.conDatos, ayuda: (p) => p.ponerDatos(),
    },
    {
      id: 'crear', donde: 'pro-create', sin: creando,
      titulo: ['tour.projects.createTitle', 'Créalo'],
      texto: ['tour.projects.createText', 'Queda en borrador hasta que apruebes una de sus cotizaciones.'],
      falta: ['tour.projects.createAsk', 'Toca «Crear proyecto»'],
      hecho: (p) => p.proyectoCreado, ayuda: (p) => p.crearProyecto(),
    },
    {
      id: 'abrir', donde: 'pro-list', aire: 0, sinAnterior: true, al: (p) => p.quitarFiltros(),
      titulo: ['tour.projects.openTitle', 'Ábrelo'],
      texto: ['tour.projects.openText', 'Aquí están todos, con lo que llevan gastado y lo que van dejando.'],
      falta: ['tour.projects.openAsk', 'Toca el que acabas de crear'],
      hecho: (p) => p.viendo, ayuda: (p) => p.abrirNuevo(),
    },
    {
      id: 'material', donde: 'pro-material', sin: viendo, volver: (p) => p.cerrarProyecto(),
      titulo: ['tour.projects.materialTitle', 'Qué materiales lleva'],
      texto: ['tour.projects.materialText', 'Salen de tu catálogo con su costo. Si son muchos, ordénalos en carpetas: cada una puede ser una línea de la cotización.'],
      falta: ['tour.projects.materialAsk', 'Toca «Material»'],
      hecho: (p) => p.eligiendoMaterial || p.conMateriales, ayuda: (p) => p.agregarMaterial(),
    },
    {
      id: 'elegir', donde: 'pro-catalog', espera: true, sin: { cuando: (p) => p.eligiendoMaterial, paso: 'material' }, volver: (p) => p.cerrarMateriales(),
      titulo: ['tour.projects.pickTitle', 'Elige los que vas a usar'],
      texto: ['tour.projects.pickText', 'Marca uno o varios. Si lo tienes con varios proveedores, sale el más barato y lo puedes cambiar.'],
      falta: ['tour.projects.pickAsk', 'Marca un material'],
      hecho: (p) => p.conElegidos || p.conMateriales, ayuda: (p) => p.elegirMaterial(),
    },
    {
      id: 'agregar', donde: 'pro-add', sin: { cuando: (p) => p.conElegidos, paso: 'elegir' },
      titulo: ['tour.projects.addTitle', 'Agrégalos'],
      texto: ['tour.projects.addText', 'Todavía no salen de tu bodega: esto es lo que planeas usar.'],
      falta: ['tour.projects.addAsk', 'Toca «Agregar a Raíz»'],
      hecho: (p) => p.conMateriales, ayuda: (p) => p.guardarMateriales(),
    },
    {
      id: 'cotizar', donde: 'pro-quote', soloVer: true, sinAnterior: true, sin: viendo, al: (p) => p.cerrarMateriales(),
      titulo: ['tour.projects.quoteTitle', 'Ponle precio'],
      texto: ['tour.projects.quoteText', '«Nueva cotización» toma estos materiales y les suma tu ganancia. Cuando tu cliente la aprueba, el proyecto queda abierto.'],
    },
    {
      id: 'dinero', donde: 'pro-money', soloVer: true, sinAnterior: true, al: (p) => p.abrirEnMarcha(),
      titulo: ['tour.projects.moneyTitle', '¿Cuánto te está dejando?'],
      texto: ['tour.projects.moneyText', 'Este otro ya está en marcha. El margen es lo contratado menos lo ejecutado; «proyectado» también resta lo que falta por gastar.'],
    },
    {
      id: 'gastos', donde: 'pro-costs', soloVer: true, aire: 0, sin: viendo,
      titulo: ['tour.projects.costsTitle', 'Anota lo que gastas'],
      texto: ['tour.projects.costsText', '«Consumir materia prima» saca el material de tu bodega. «Registrar gasto» es para lo demás, como la mano de obra, y hace su partida según de dónde salió el dinero.'],
    },
    {
      id: 'cobros', donde: 'pro-payments', soloVer: true, aire: 0, sin: viendo,
      titulo: ['tour.projects.paymentsTitle', 'Y lo que te pagan'],
      texto: ['tour.projects.paymentsText', 'Anticipos y pagos, cada uno con su recibo. También bajan el saldo del cliente en Cuentas por Cobrar.'],
    },
    {
      id: 'cerrar', donde: 'pro-more', hasta: 'pro-invoice', soloVer: true, sin: viendo,
      titulo: ['tour.projects.finishTitle', 'Al terminar'],
      texto: ['tour.projects.finishText', '«Facturar» hace la factura, completa o por avances. «Terminar proyecto», en el menú ⋮, lo cierra y lo manda a tus reportes.'],
    },
  ],
};
