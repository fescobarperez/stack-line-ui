// Recorrido de Contabilidad: se crea una cuenta, se registra una partida a mano
// y se cierra un mes. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaAccounting } from './accountingPractice.js';

const creando = { cuando: (p) => p.creandoCuenta, paso: 'nueva' };
const anotando = { cuando: (p) => p.creandoPartida, paso: 'partida' };
const cerrando = { cuando: (p) => p.cerrandoPeriodo, paso: 'periodos' };
const COMISIONES = ['tour.accounting.sampleAccount', 'Comisiones bancarias'];

export default {
  id: 'accounting',
  version: 1,
  practica: practicaAccounting,
  ocupada: (p) => p.cerrandoPeriodo || p.reabriendoPeriodo,
  ocupado: ['tour.accounting.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.accounting.welcomeTitle', 'Conoce Contabilidad'],
    texto: ['tour.accounting.welcomeText', 'Te enseño tu plan de cuentas, a registrar una partida y a cerrar el mes. Es de práctica, con una contabilidad de ejemplo: la tuya no se toca.'],
    dura: ['tour.accounting.duration', 'Unos 4 minutos'],
  },
  final: {
    titulo: ['tour.accounting.doneTitle', '¡Listo, ya sabes llevar tus libros!'],
    texto: ['tour.accounting.doneText', 'Creaste una cuenta, registraste una partida y cerraste un mes de práctica. Ahora vuelves a tu contabilidad.'],
    boton: ['tour.accounting.doneButton', 'Ver mi contabilidad'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'acc-figures', soloVer: true, al: (p) => p.verPestana('plan'),
      titulo: ['tour.accounting.figuresTitle', 'Cómo van tus libros'],
      texto: ['tour.accounting.figuresText', 'Cuántos comprobantes hay, cuáles se hicieron solos y en qué mes estás.'],
    },
    {
      id: 'plan', donde: 'acc-plan', aire: 0, soloVer: true, al: (p) => p.verPestana('plan'),
      titulo: ['tour.accounting.planTitle', 'Tu plan de cuentas'],
      texto: ['tour.accounting.planText', 'Dónde se anota cada quetzal, de lo general a lo particular. Solo las de «Detalle» reciben partidas; las demás suman lo de sus subcuentas.'],
    },
    {
      id: 'nueva', donde: 'acc-new', al: (p) => p.verPestana('plan'),
      titulo: ['tour.accounting.newTitle', 'Agrega una cuenta'],
      texto: ['tour.accounting.newText', 'Cuando quieras ver aparte un gasto o un ingreso, como las comisiones que te cobra el banco.'],
      falta: ['tour.accounting.newAsk', 'Toca «Nueva cuenta»'],
      hecho: (p) => p.creandoCuenta || p.cuentaCreada, ayuda: (p) => p.nuevaCuenta(),
    },
    {
      id: 'padre', donde: 'acc-level', hasta: 'acc-parent', espera: true, sin: creando, volver: (p) => p.cerrarCuenta(),
      titulo: ['tour.accounting.parentTitle', '¿Dentro de cuál va?'],
      texto: ['tour.accounting.parentText', 'La cuenta padre es el grupo donde se suma. Con ella se ponen solos el código que sigue y su saldo normal.'],
      falta: ['tour.accounting.parentAsk', 'Elige la cuenta padre'],
      hecho: (p) => p.conPadre, ayuda: (p) => p.ponerPadre?.('5203'),
    },
    {
      id: 'nombre', donde: 'acc-code', hasta: 'acc-name', espera: true, sin: { cuando: (p) => p.creandoCuenta && p.conPadre, paso: 'padre' },
      titulo: ['tour.accounting.nameTitle', 'Ponle nombre'],
      texto: ['tour.accounting.nameText', 'Uno que cualquiera entienda. El código lo puedes cambiar, pero no se puede repetir.'],
      falta: ['tour.accounting.nameAsk', 'Escribe el nombre'],
      hecho: (p) => p.conNombre, ayuda: (p) => p.ponerNombre?.({ name: i18n.t(...COMISIONES), code: '9' }),
    },
    {
      id: 'crear', donde: 'acc-create', sin: { cuando: (p) => p.creandoCuenta && p.conNombre, paso: 'nombre' },
      titulo: ['tour.accounting.createTitle', 'Créala'],
      texto: ['tour.accounting.createText', 'Ya la puedes usar en tus partidas. Si un día no la quieres, la suspendes: conserva su historia.'],
      falta: ['tour.accounting.createAsk', 'Toca «Crear cuenta»'],
      hecho: (p) => p.cuentaCreada, ayuda: (p) => p.guardarCuenta?.(),
    },
    {
      id: 'partidas', donde: 'acc-entries', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestana('partidas'),
      titulo: ['tour.accounting.entriesTitle', 'Casi todas se hacen solas'],
      texto: ['tour.accounting.entriesText', 'Cada venta, cobro, compra y pago deja aquí su partida. A mano solo registras lo que no sale de una operación.'],
    },
    {
      id: 'partida', donde: 'acc-new', al: (p) => p.verPestana('partidas'),
      titulo: ['tour.accounting.entryTitle', 'Registra una a mano'],
      texto: ['tour.accounting.entryText', 'Hagamos la de una comisión que te cobró el banco.'],
      falta: ['tour.accounting.entryAsk', 'Toca «Nueva partida»'],
      hecho: (p) => p.creandoPartida || p.partidaCreada, ayuda: (p) => p.nuevaPartida(),
    },
    {
      id: 'concepto', donde: 'ent-date', hasta: 'ent-description', espera: true, sin: anotando, volver: (p) => p.cerrarPartida(),
      titulo: ['tour.accounting.conceptTitle', '¿Cuándo fue y de qué es?'],
      texto: ['tour.accounting.conceptText', 'La fecha decide en qué mes queda; si ese mes ya está cerrado, te avisa.'],
      falta: ['tour.accounting.conceptAsk', 'Escribe la descripción'],
      hecho: (p) => p.conConcepto, ayuda: (p) => p.ponerConcepto?.(i18n.t('tour.accounting.sampleEntry', 'Comisión del banco')),
    },
    {
      id: 'lineas', donde: 'ent-lines', espera: true, sin: { cuando: (p) => p.creandoPartida && p.conConcepto, paso: 'concepto' },
      titulo: ['tour.accounting.linesTitle', 'De dónde salió y a dónde fue'],
      texto: ['tour.accounting.linesText', 'El gasto va al débito y el banco, de donde salió el dinero, al crédito. Las dos columnas tienen que sumar lo mismo.'],
      falta: ['tour.accounting.linesAsk', 'Elige las dos cuentas y escribe el monto'],
      hecho: (p) => p.partidaCuadra, ayuda: (p) => p.ponerLineas?.({ cargos: ['520302', '520301'], abono: '110102', monto: 75 }),
    },
    {
      id: 'registrar', donde: 'ent-save', sin: { cuando: (p) => p.creandoPartida && p.partidaCuadra, paso: 'lineas' },
      titulo: ['tour.accounting.saveTitle', 'Regístrala'],
      texto: ['tour.accounting.saveText', 'Mientras no cuadre, el botón no se puede tocar. Si luego ves un error, la abres y tocas «Revertir».'],
      falta: ['tour.accounting.saveAsk', 'Toca «Registrar partida»'],
      hecho: (p) => p.partidaCreada, ayuda: (p) => p.registrarPartida?.(),
    },
    {
      id: 'venta', donde: 'acc-voucher', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verVenta(),
      titulo: ['tour.accounting.saleTitle', 'Así queda una venta'],
      texto: ['tour.accounting.saleText', 'Lo que entró a la caja, repartido entre la venta y el IVA. Toca cualquier partida para ver la suya.'],
    },
    {
      id: 'periodos', donde: 'acc-periods', aire: 0, al: (p) => p.verPestana('periodos'),
      titulo: ['tour.accounting.periodsTitle', 'Cierra el mes'],
      texto: ['tour.accounting.periodsText', 'Así nadie cambia lo que ya presentaste. Se cierran en orden, empezando por el más antiguo.'],
      falta: ['tour.accounting.periodsAsk', 'Toca «Cerrar período»'],
      hecho: (p) => p.cerrandoPeriodo || p.periodoCerrado, ayuda: (p) => p.cerrarPeriodo?.(),
    },
    {
      id: 'revision', donde: 'per-review', hasta: 'per-result', soloVer: true, sin: cerrando, volver: (p) => p.soltarPeriodo?.(),
      titulo: ['tour.accounting.reviewTitle', 'Se revisa solo'],
      texto: ['tour.accounting.reviewText', 'Antes de cerrar te dice si falta algo: una venta sin partida, una caja abierta, un banco sin conciliar. Abajo, cuánto ganaste ese mes.'],
    },
    {
      id: 'cerrar', donde: 'per-close', sin: cerrando,
      titulo: ['tour.accounting.closeTitle', 'Ciérralo'],
      texto: ['tour.accounting.closeText', 'Si después hace falta corregir algo, se puede reabrir y queda anotado quién y por qué.'],
      falta: ['tour.accounting.closeAsk', 'Toca «Cerrar período»'],
      hecho: (p) => p.periodoCerrado, ayuda: (p) => p.confirmarCierre?.(),
    },
    {
      id: 'cuadre', donde: 'acc-inventory', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestana('cuadre'),
      titulo: ['tour.accounting.stockTitle', 'Compárala con tu bodega'],
      texto: ['tour.accounting.stockText', 'Si tus libros y tu bodega no valen lo mismo, aquí ves la diferencia y la partida que los iguala. Antes de registrarla, consúltalo con tu contador.'],
    },
  ],
};
