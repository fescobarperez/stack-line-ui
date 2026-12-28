// Recorrido de Variantes. Cómo se arma un paso está en pos.js.
import { practicaVariants } from './variantsPractice.js';

const eligiendo = { cuando: (p) => p.eligiendo, paso: 'nuevo' };
const agregando = { cuando: (p) => p.agregando, paso: 'nuevo' };

export default {
  id: 'variants',
  version: 1,
  practica: practicaVariants,
  ocupado: ['tour.variants.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.variants.welcomeTitle', 'Conoce las Variantes'],
    texto: ['tour.variants.welcomeText', 'Son las presentaciones de un mismo producto: por tamaño, peso, sabor o color. Te enseño a agregar una con productos de ejemplo: nada se guarda.'],
    dura: ['tour.variants.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.variants.doneTitle', '¡Listo, ya sabes usar las variantes!'],
    texto: ['tour.variants.doneText', 'Practicaste con productos de ejemplo. Ahora vuelves a los tuyos.'],
    boton: ['tour.variants.doneButton', 'Ver mis variantes'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'var-figures', soloVer: true,
      titulo: ['tour.variants.figuresTitle', 'Tus variantes en cifras'],
      texto: ['tour.variants.figuresText', 'Cuántos productos tienen variantes, en cuáles alguna se agotó o se está acabando, y qué parte tiene stock suficiente.'],
    },
    {
      id: 'nuevo', donde: 'var-new',
      titulo: ['tour.variants.newTitle', 'Agrega una variante'],
      texto: ['tour.variants.newText', 'Un grupo es un producto con todas sus variantes.'],
      falta: ['tour.variants.newAsk', 'Toca «Nuevo grupo»'],
      hecho: (p) => p.eligiendo || p.agregando || p.agregada, ayuda: (p) => p.nuevoGrupo(),
    },
    {
      id: 'producto', donde: 'var-product', espera: true, sin: eligiendo, volver: (p) => p.cancelarGrupo(),
      titulo: ['tour.variants.productTitle', '¿De qué producto y en qué cambia?'],
      texto: ['tour.variants.productText', 'Elige uno de tu catálogo y si cambia de tamaño, peso, sabor o color.'],
      falta: ['tour.variants.productAsk', 'Elige un producto'],
      hecho: (p) => p.conProducto, ayuda: (p) => p.elegirProducto(),
    },
    {
      id: 'seguir', donde: 'var-continue', sin: eligiendo,
      titulo: ['tour.variants.continueTitle', 'Sigue con sus datos'],
      texto: ['tour.variants.continueText', 'Si el producto ya tenía variantes, esta se suma a las demás.'],
      falta: ['tour.variants.continueAsk', 'Toca «Agregar variante»'],
      hecho: (p) => p.agregando || p.agregada, ayuda: (p) => p.seguir(),
    },
    {
      id: 'datos', donde: 'var-form', espera: true, sin: agregando, volver: (p) => p.cancelarVariante(),
      titulo: ['tour.variants.dataTitle', 'Lo que la hace distinta'],
      texto: ['tour.variants.dataText', 'Cada variante lleva su propio código, precio, costo y existencias. Con el precio y el costo ves cuánto le ganas.'],
      falta: ['tour.variants.dataAsk', 'Escribe la variante, su código, precio y costo'],
      hecho: (p) => p.conVariante, ayuda: (p) => p.llenar({ label: '2 kg', sku: 'EJ-21', price: '225', cost: '150', stock: '8', min: '4' }),
    },
    {
      id: 'guardar', donde: 'var-save', sin: agregando,
      titulo: ['tour.variants.saveTitle', 'Guárdala'],
      texto: ['tour.variants.saveText', 'Queda dentro de su grupo.'],
      falta: ['tour.variants.continueAsk', 'Toca «Agregar variante»'],
      hecho: (p) => p.agregada, ayuda: (p) => p.guardarVariante(),
    },
    {
      id: 'abrir', donde: 'var-list', aire: 0, sinAnterior: true,
      titulo: ['tour.variants.openTitle', 'Abre un grupo'],
      texto: ['tour.variants.openText', 'La lista suma las existencias de todas sus variantes y avisa si alguna se agotó.'],
      falta: ['tour.variants.openAsk', 'Toca cualquier grupo'],
      hecho: (p) => p.viendo, ayuda: (p) => p.abrirGrupo(),
    },
    {
      id: 'detalle', donde: 'var-detail', sin: { cuando: (p) => p.viendo, paso: 'abrir' }, volver: (p) => p.cerrarGrupo(),
      titulo: ['tour.variants.detailTitle', 'Compara sus variantes'],
      texto: ['tour.variants.detailText', 'El punto de color dice cómo está cada una. La que ya no manejes la apagas en su estado, sin borrarla.'],
    },
  ],
};
