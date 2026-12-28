// Recorrido de Reportería: un paseo por cada reporte, sin nada que hacer. Cada
// paso abre su pestaña. Cómo se arma un paso está en pos.js.
import { practicaReports } from './reportsPractice.js';

const abre = (reporte) => (p) => p.verReporte(reporte);

export default {
  id: 'reports',
  version: 1,
  practica: practicaReports,
  // Con sus cifras de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  bienvenida: {
    titulo: ['tour.reports.welcomeTitle', 'Conoce Reportería'],
    texto: ['tour.reports.welcomeText', 'Te muestro qué responde cada reporte. Es solo un paseo: no cambia nada.'],
    dura: ['tour.reports.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.reports.doneTitle', '¡Listo, ya sabes leer tus reportes!'],
    texto: ['tour.reports.doneText', 'Ya sabes dónde ver cuánto vendes, cuánto te queda y qué declarar. Si quieres repasarlo, abre la ayuda cuando quieras.'],
    boton: ['tour.reports.doneButton', 'Ver mis reportes'],
  },
  pasos: [
    {
      id: 'periodo', donde: 'rep-range',
      titulo: ['tour.reports.rangeTitle', 'Elige el período'],
      texto: ['tour.reports.rangeText', 'De hoy a los últimos 90 días. MTD es lo que va del mes, y YTD lo que va del año.'],
    },
    {
      id: 'reportes', donde: 'rep-tabs', soloVer: true, al: abre('ventas'),
      titulo: ['tour.reports.tabsTitle', 'Un reporte para cada pregunta'],
      texto: ['tour.reports.tabsText', 'Cuánto vendes, qué compras, cuánto te queda, qué proyectos te convienen y lo que va a la SAT. Vamos uno por uno.'],
    },
    {
      id: 'ventas', donde: 'rep-sales', hasta: 'rep-trend', soloVer: true, al: abre('ventas'),
      titulo: ['tour.reports.salesTitle', 'Cuánto vendiste'],
      texto: ['tour.reports.salesText', 'El total, en cuántos tickets y de cuánto es cada uno. La gráfica dice qué días se vende más.'],
    },
    {
      id: 'detalle', donde: 'rep-detail', soloVer: true, al: abre('ventas'),
      titulo: ['tour.reports.detailTitle', 'Venta por venta'],
      texto: ['tour.reports.detailText', 'Cada documento del período, con su cliente, cómo pagó y su IVA. Arriba está lo mismo por sucursal, por método de pago y por producto.'],
    },
    {
      id: 'compras', donde: 'rep-purchases', soloVer: true, al: abre('compras'), si: (p) => p.conCompras,
      titulo: ['tour.reports.purchasesTitle', 'Qué compraste y cuánto debes'],
      texto: ['tour.reports.purchasesText', 'Lo que has pedido, qué órdenes siguen pendientes y el saldo con tus proveedores. Aquí entra todo, sin importar el período.'],
    },
    {
      id: 'margenes', donde: 'rep-margins', soloVer: true, al: abre('rentabilidad'),
      titulo: ['tour.reports.marginsTitle', 'Lo que de verdad te queda'],
      texto: ['tour.reports.marginsText', 'Por categoría: lo que vendiste, lo que te costó y tu ganancia. Vender mucho no siempre es ganar mucho.'],
    },
    {
      id: 'proyectos', donde: 'rep-projects', soloVer: true, al: abre('proyectos'),
      titulo: ['tour.reports.projectsTitle', 'Qué proyectos te convienen'],
      texto: ['tour.reports.projectsText', 'En cuáles ganaste más y en cuáles menos. Empieza con los que ya cerraste; arriba puedes sumar los que están en marcha.'],
    },
    {
      id: 'sat', donde: 'rep-tax', soloVer: true, al: abre('fiscal'),
      titulo: ['tour.reports.taxTitle', 'El Libro de Ventas para la SAT'],
      texto: ['tour.reports.taxText', 'Día por día: cuántas facturas, lo gravable y el IVA. Es lo que te pide tu contador.'],
    },
    {
      id: 'exportar', donde: 'rep-export', soloVer: true,
      titulo: ['tour.reports.exportTitle', 'Llévatelo a Excel o PDF'],
      texto: ['tour.reports.exportText', '«Exportar» descarga completo el reporte que tienes abierto.'],
    },
  ],
};
