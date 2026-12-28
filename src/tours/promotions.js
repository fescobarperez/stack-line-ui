// Recorrido de Promociones: se crea una en tres pasos, se abre y se pausa. El
// asistente lo va pasando el recorrido. Cómo se arma un paso está en pos.js.
import { practicaPromotions } from './promotionsPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };

export default {
  id: 'promotions',
  version: 1,
  practica: practicaPromotions,
  ocupado: ['tour.promotions.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.promotions.welcomeTitle', 'Conoce Promociones'],
    texto: ['tour.promotions.welcomeText', 'Te enseño a crear una promoción que la caja aplica sola. Es de práctica: no se guarda ni se le descuenta a nadie.'],
    dura: ['tour.promotions.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.promotions.doneTitle', '¡Listo, ya sabes hacer promociones!'],
    texto: ['tour.promotions.doneText', 'Creaste una de práctica y la pausaste. Ahora vuelves a las tuyas.'],
    boton: ['tour.promotions.doneButton', 'Ver mis promociones'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'promo-figures', soloVer: true,
      titulo: ['tour.promotions.figuresTitle', 'Qué tanto se usan'],
      texto: ['tour.promotions.figuresText', 'Cuántas tienes activas, cuántas veces se usaron este mes y cuánto les has rebajado a tus clientes.'],
    },
    {
      id: 'nueva', donde: 'promo-new',
      titulo: ['tour.promotions.newTitle', 'Crea una promoción'],
      texto: ['tour.promotions.newText', 'Son tres pasos: qué descuentas, a quién y hasta cuándo.'],
      falta: ['tour.promotions.newAsk', 'Toca «Nueva promoción»'],
      hecho: (p) => p.creando || p.promoCreada, ayuda: (p) => p.nuevaPromo(),
    },
    {
      id: 'descuento', donde: 'promo-form', espera: true, sin: creando, volver: (p) => p.cancelarPromo(), al: (p) => p.irAlPaso(1),
      titulo: ['tour.promotions.discountTitle', '¿Qué vas a dar?'],
      texto: ['tour.promotions.discountText', 'Un porcentaje, un monto, 2x1, un precio especial, un combo o un descuento desde cierta compra. Ponle un nombre: es el que ve quien cobra.'],
      falta: ['tour.promotions.discountAsk', 'Escribe el nombre y cuánto descuentas'],
      hecho: (p) => p.conDescuento, ayuda: (p) => p.ponerDescuento(),
    },
    {
      id: 'alcance', donde: 'promo-form', espera: true, sin: creando, al: (p) => p.irAlPaso(2),
      titulo: ['tour.promotions.scopeTitle', '¿A qué y a quién?'],
      texto: ['tour.promotions.scopeText', 'Una categoría o un producto, un tipo de cliente o una sucursal. En un descuento, lo que no toques vale para todo y para todos.'],
      falta: ['tour.promotions.scopeAsk', 'Elige la categoría o el producto'],
      hecho: (p) => p.conAlcance, ayuda: (p) => p.ponerAlcance(),
    },
    {
      id: 'vigencia', donde: 'promo-form', espera: true, sin: creando, al: (p) => p.irAlPaso(3),
      titulo: ['tour.promotions.datesTitle', '¿Desde cuándo y hasta cuándo?'],
      texto: ['tour.promotions.datesText', 'Entre esas fechas se aplica sola, y después deja de aplicarse. También puedes dejarla solo en ciertos días u horas.'],
      falta: ['tour.promotions.datesAsk', 'Revisa las fechas, las horas y los días'],
      hecho: (p) => p.conVigencia, ayuda: (p) => p.ponerVigencia(),
    },
    {
      id: 'crear', donde: 'promo-create', sin: creando,
      titulo: ['tour.promotions.createTitle', 'Actívala'],
      texto: ['tour.promotions.createText', 'Desde que la creas, el Punto de Venta hace el descuento solo. Quien cobra no tiene que acordarse.'],
      falta: ['tour.promotions.createAsk', 'Toca «Crear promoción»'],
      hecho: (p) => p.promoCreada, ayuda: (p) => p.crearPromo(),
    },
    {
      id: 'abrir', donde: 'promo-list', aire: 0, sinAnterior: true,
      titulo: ['tour.promotions.openTitle', 'Ábrela'],
      texto: ['tour.promotions.openText', 'Aquí están las activas y las pausadas. Las que aún no empiezan van en «Programadas», y las que ya terminaron, en «Historial».'],
      falta: ['tour.promotions.openAsk', 'Toca la que acabas de crear'],
      hecho: (p) => p.viendo || p.promoPausada, ayuda: (p) => p.abrirPromo(),
    },
    {
      id: 'pausar', donde: 'promo-pause', sin: { cuando: (p) => p.viendo, paso: 'abrir' }, volver: (p) => p.cerrarPromo(),
      titulo: ['tour.promotions.pauseTitle', 'Páusala cuando quieras'],
      texto: ['tour.promotions.pauseText', 'Deja de aplicarse al momento, sin borrarla. Para que vuelva, la activas desde aquí mismo.'],
      falta: ['tour.promotions.pauseAsk', 'Toca «Pausar»'],
      hecho: (p) => p.promoPausada, ayuda: (p) => p.pausarPromo(),
    },
    {
      id: 'efectividad', donde: 'promo-ranking', soloVer: true, sinAnterior: true, al: (p) => p.verPestana('efectividad'),
      titulo: ['tour.promotions.rankingTitle', 'Cuál te funciona'],
      texto: ['tour.promotions.rankingText', 'En «Efectividad» las comparas: cuántas veces se usó cada una y cuánto te costó en descuentos.'],
    },
  ],
};
