// Recorrido de Materia prima. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaRawmaterials } from './rawmaterialsPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nuevo' };

export default {
  id: 'rawmaterials',
  version: 1,
  practica: practicaRawmaterials,
  ocupado: ['tour.rawmaterials.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.rawmaterials.welcomeTitle', 'Conoce Materia prima'],
    texto: ['tour.rawmaterials.welcomeText', 'Te enseño a ordenar lo que compras para fabricar y a comparar cuánto te cobra cada proveedor. Son materiales de ejemplo: nada se guarda.'],
    dura: ['tour.rawmaterials.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.rawmaterials.doneTitle', '¡Listo, ya sabes ordenar tus materiales!'],
    texto: ['tour.rawmaterials.doneText', 'Practicaste con los de una panadería. Ahora vuelves a los tuyos.'],
    boton: ['tour.rawmaterials.doneButton', 'Ver mis materiales'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'raw-figures', soloVer: true,
      titulo: ['tour.rawmaterials.figuresTitle', 'Lo que tienes ordenado'],
      texto: ['tour.rawmaterials.figuresText', 'Cuántos productos y carpetas hay. «Sin proveedor» deja a la vista solo los que aún no dicen a quién se le compran.'],
    },
    {
      id: 'arbol', donde: 'raw-tree',
      titulo: ['tour.rawmaterials.treeTitle', 'Ordénalos en carpetas'],
      texto: ['tour.rawmaterials.treeText', 'Arrastra un material a otra carpeta, o una carpeta dentro de otra. Con «Nueva carpeta» agregas las tuyas.'],
    },
    {
      id: 'nuevo', donde: 'raw-new',
      titulo: ['tour.rawmaterials.newTitle', 'Agrega un material'],
      texto: ['tour.rawmaterials.newText', 'La materia prima no sale en el Punto de venta: se usa en tus proyectos.'],
      falta: ['tour.rawmaterials.newAsk', 'Toca «Nuevo producto»'],
      hecho: (p) => p.creando || p.creado, ayuda: (p) => p.nuevoMaterial(),
    },
    {
      id: 'datos', donde: 'raw-name', hasta: 'raw-folder', espera: true, sin: creando, volver: (p) => p.cerrarMaterial(),
      titulo: ['tour.rawmaterials.basicsTitle', 'Nombre, código y carpeta'],
      texto: ['tour.rawmaterials.basicsText', 'Si no eliges carpeta queda suelto, y después lo puedes mover.'],
      falta: ['tour.rawmaterials.basicsAsk', 'Escribe el nombre y el código'],
      hecho: (p) => p.conDatos, ayuda: (p) => p.llenar({ name: i18n.t('tour.rawmaterials.sampleName', 'Chocolate en polvo'), sku: 'EJ-20' }),
    },
    {
      id: 'proveedor', donde: 'raw-suppliers', espera: true, sin: creando,
      titulo: ['tour.rawmaterials.supplierTitle', '¿A quién se lo compras?'],
      texto: ['tour.rawmaterials.supplierText', 'Pon a cada proveedor con su precio. El costo del material es el del preferido.'],
      falta: ['tour.rawmaterials.supplierAsk', 'Elige un proveedor y escribe su costo'],
      hecho: (p) => p.conProveedor, ayuda: (p) => p.ponerProveedor(),
    },
    {
      id: 'guardar', donde: 'raw-save', sin: creando,
      titulo: ['tour.rawmaterials.saveTitle', 'Guárdalo'],
      texto: ['tour.rawmaterials.saveText', 'Y ya lo puedes pedir en una orden de compra.'],
      falta: ['tour.rawmaterials.saveAsk', 'Toca «Guardar producto»'],
      hecho: (p) => p.creado, ayuda: (p) => p.guardarMaterial(),
    },
    {
      id: 'elegir', donde: 'raw-tree', sinAnterior: true, al: (p) => p.quitarFiltros(),
      titulo: ['tour.rawmaterials.pickTitle', 'Elige un material'],
      texto: ['tour.rawmaterials.pickText', 'Cada uno muestra su costo más bajo, cuántos proveedores tiene y cuánto hay.'],
      falta: ['tour.rawmaterials.pickAsk', 'Toca cualquier material'],
      hecho: (p) => p.elegido, ayuda: (p) => p.elegir(),
    },
    {
      id: 'detalle', donde: 'raw-detail', sin: { cuando: (p) => p.elegido, paso: 'elegir' }, volver: (p) => p.soltar(),
      titulo: ['tour.rawmaterials.detailTitle', 'Compara los precios'],
      texto: ['tour.rawmaterials.detailText', 'Sus proveedores, del más barato al más caro. Aquí mismo le agregas otro.'],
    },
  ],
};
