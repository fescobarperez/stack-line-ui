// Recorrido de Productos y stock. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaInventory } from './inventoryPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nuevo' };

export default {
  id: 'inventory',
  version: 2,
  practica: practicaInventory,
  ocupada: (p) => p.ajustando || p.reubicando,
  ocupado: ['tour.inventory.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.inventory.welcomeTitle', 'Conoce tu inventario'],
    texto: ['tour.inventory.welcomeText', 'Te enseño a agregar un producto, ver cuánto hay en cada sucursal y corregir existencias. Son productos de ejemplo: nada se guarda.'],
    dura: ['tour.inventory.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.inventory.doneTitle', '¡Listo, ya conoces tu inventario!'],
    texto: ['tour.inventory.doneText', 'Practicaste con productos de ejemplo. Ahora vuelves a los tuyos.'],
    boton: ['tour.inventory.doneButton', 'Ver mis productos'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'inv-figures', soloVer: true, al: (p) => p.verTab('productos'),
      titulo: ['tour.inventory.figuresTitle', 'Tu inventario en cifras'],
      texto: ['tour.inventory.figuresText', 'Cuántos productos tienes, cuánto valen, lo que ganarías si los vendes todos y cuántos piden atención.'],
    },
    {
      id: 'buscar', donde: 'inv-search',
      titulo: ['tour.inventory.searchTitle', 'Encuentra un producto'],
      texto: ['tour.inventory.searchText', 'Por nombre, código de barras o marca; por categoría, o solo los que tienen stock bajo o están agotados.'],
    },
    {
      id: 'nuevo', donde: 'inv-new',
      titulo: ['tour.inventory.newTitle', 'Agrega un producto'],
      texto: ['tour.inventory.newText', 'Lo que vendes, lo que compras para fabricar y también tus servicios.'],
      falta: ['tour.inventory.newAsk', 'Toca «Nuevo producto»'],
      hecho: (p) => p.creando || p.creado, ayuda: (p) => p.nuevoProducto(),
    },
    {
      id: 'datos', donde: 'inv-name', hasta: 'product-brand', espera: true, sin: creando, volver: (p) => p.cerrarNuevo(),
      titulo: ['tour.inventory.basicsTitle', 'Nombre y código'],
      texto: ['tour.inventory.basicsText', 'El código es el que tú le pones. Los de barras van aparte: escanéalos y con cualquiera lo encuentras al vender.'],
      falta: ['tour.inventory.basicsAsk', 'Escribe el nombre y el código'],
      hecho: (p) => p.conDatos, ayuda: (p) => p.llenar({ name: i18n.t('tour.inventory.sampleName', 'Galletas de avena'), sku: 'EJ-20' }),
    },
    {
      id: 'precios', donde: 'inv-cost', hasta: 'inv-price', espera: true, sin: creando,
      titulo: ['tour.inventory.priceTitle', 'Costo y precio'],
      texto: ['tour.inventory.priceText', 'Con los dos, la lista te dice cuánto le ganas. Si también lo vendes por caja o quintal, o más barato desde cierta cantidad, dilo en «Cómo se vende». Más abajo pones cuánto tienes hoy y un mínimo, para que avise cuando se esté acabando.'],
      falta: ['tour.inventory.priceAsk', 'Escribe el costo y el precio'],
      hecho: (p) => p.conPrecio, ayuda: (p) => p.llenar({ cost: '12.50', price: '20', stock: '24', min: '10' }),
    },
    {
      id: 'guardar', donde: 'inv-save', sin: creando,
      titulo: ['tour.inventory.saveTitle', 'Guárdalo'],
      texto: ['tour.inventory.saveText', 'Queda en tu catálogo con el stock inicial que le pusiste. Lo que llegue después entra con una compra.'],
      falta: ['tour.inventory.newAsk', 'Toca «Nuevo producto»'],
      hecho: (p) => p.creado, ayuda: (p) => p.guardarNuevo(),
    },
    {
      id: 'cargar', donde: 'inv-load', soloVer: true, sinAnterior: true, al: (p) => p.verTab('productos'),
      titulo: ['tour.inventory.loadTitle', '¿Tienes muchos?'],
      texto: ['tour.inventory.loadText', 'Aquí los subes todos de una vez desde un Excel o CSV: productos nuevos, precios y existencia inicial. Antes de guardar ves qué cambia y qué hay que corregir.'],
    },
    {
      id: 'abrir', donde: 'inv-list', aire: 0, al: (p) => { p.verTab('productos'); p.quitarFiltros(); },
      titulo: ['tour.inventory.openTitle', 'Abre un producto'],
      texto: ['tour.inventory.openText', 'Ahí están sus datos y lo que tienes de él.'],
      falta: ['tour.inventory.openAsk', 'Toca cualquier producto'],
      hecho: (p) => p.viendo, ayuda: (p) => p.abrirProducto(),
    },
    {
      id: 'sucursales', donde: 'inv-branches', sin: { cuando: (p) => p.viendo, paso: 'abrir' }, volver: (p) => p.cerrarProducto(),
      titulo: ['tour.inventory.branchesTitle', 'Cuánto hay en cada sucursal'],
      texto: ['tour.inventory.branchesText', 'Con su lote y vencimiento, si el producto los lleva. Más abajo puedes poner un mínimo distinto en cada una.'],
    },
    {
      id: 'ajuste', donde: 'inv-adjust', al: (p) => { p.cerrarProducto(); p.verTab('ajustes'); },
      titulo: ['tour.inventory.adjustTitle', 'Corrige las existencias'],
      texto: ['tour.inventory.adjustText', 'Lo que se dañó, se perdió o se usó sale aquí; lo que ya tenías entra. Siempre con su motivo.'],
    },
    {
      id: 'kardex', donde: 'inv-kardex', al: (p) => p.verTab('kardex'),
      titulo: ['tour.inventory.movementsTitle', 'Todo queda anotado'],
      texto: ['tour.inventory.movementsText', 'Cada entrada y cada salida, con su fecha, su documento y quién la hizo: ventas, compras, traslados y ajustes.'],
    },
    {
      id: 'alertas', donde: 'inv-alerts', soloVer: true, al: (p) => p.verTab('alertas'),
      titulo: ['tour.inventory.alertsTitle', 'Lo que pide atención'],
      texto: ['tour.inventory.alertsText', 'Los productos que bajaron de su mínimo y los lotes por vencer, para resolverlos a tiempo.'],
    },
  ],
};
