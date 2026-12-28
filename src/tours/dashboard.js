// Recorrido del Dashboard: un paseo por las cifras, sin nada que hacer. Es de
// lo primero que ve quien entra al sistema. Cómo se arma un paso está en pos.js.
import { practicaDashboard } from './dashboardPractice.js';

export default {
  id: 'dashboard',
  version: 1,
  practica: practicaDashboard,
  // Con sus cifras de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  bienvenida: {
    titulo: ['tour.dashboard.welcomeTitle', '¡Hola! Soy Tino'],
    texto: ['tour.dashboard.welcomeText', 'Te muestro qué te dice el Dashboard sobre tu negocio. Es solo un paseo: no cambia nada.'],
    dura: ['tour.dashboard.duration', 'Menos de 1 minuto'],
  },
  final: {
    titulo: ['tour.dashboard.doneTitle', '¡Listo, ya sabes leer tu Dashboard!'],
    texto: ['tour.dashboard.doneText', 'Ya sabes dónde mirar cómo va tu negocio. Si quieres repasarlo, abre la ayuda cuando quieras.'],
    boton: ['tour.dashboard.doneButton', 'Ver mi Dashboard'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'dash-figures', soloVer: true,
      titulo: ['tour.dashboard.figuresTitle', 'Tu día de un vistazo'],
      texto: ['tour.dashboard.figuresText', 'Cuánto vendiste hoy y en cuántos tickets, de cuánto es cada venta en promedio y cuántos productos se están acabando.'],
    },
    {
      id: 'periodo', donde: 'dash-range',
      titulo: ['tour.dashboard.rangeTitle', 'Elige el período'],
      texto: ['tour.dashboard.rangeText', 'Hoy, 7, 14 o 30 días: cambian las gráficas, los productos y los métodos de pago.'],
    },
    {
      id: 'tendencia', donde: 'dash-trend', soloVer: true,
      titulo: ['tour.dashboard.trendTitle', 'Cómo van tus ventas'],
      texto: ['tour.dashboard.trendText', 'Lo vendido cada día. Sirve para ver qué días se vende más y si vas subiendo o bajando.'],
    },
    {
      id: 'productos', donde: 'dash-products', soloVer: true, si: (p) => p.conProductos,
      titulo: ['tour.dashboard.productsTitle', 'Lo que más se vende'],
      texto: ['tour.dashboard.productsText', 'Los productos que más dinero trajeron en el período, y cuántas unidades salieron.'],
    },
    {
      id: 'alertas', donde: 'dash-alerts', soloVer: true, si: (p) => p.conAlertas,
      titulo: ['tour.dashboard.alertsTitle', 'Lo que se está acabando'],
      texto: ['tour.dashboard.alertsText', 'Productos por debajo de su mínimo: cuánto queda, cuánto debería haber y cuánto falta.'],
    },
    {
      id: 'tickets', donde: 'dash-tickets', soloVer: true, si: (p) => p.conTickets,
      titulo: ['tour.dashboard.ticketsTitle', 'Las últimas ventas'],
      texto: ['tour.dashboard.ticketsText', 'Las más recientes, con su hora, cómo pagaron y el total.'],
    },
    {
      id: 'exportar', donde: 'dash-export', soloVer: true,
      titulo: ['tour.dashboard.exportTitle', 'Llévatelo a Excel o PDF'],
      texto: ['tour.dashboard.exportText', '«Exportar» descarga el resumen del período que elegiste, para guardarlo o enviarlo.'],
    },
  ],
};
