// Recorrido de Fidelización: las reglas, un miembro nuevo y un ajuste de
// puntos. Cómo se arma un paso está en pos.js.
import { practicaLoyalty } from './loyaltyPractice.js';

const inscribiendo = { cuando: (p) => p.inscribiendo, paso: 'nuevo' };
const viendo = { cuando: (p) => p.viendoMiembro, paso: 'abrir' };
const ajustando = { cuando: (p) => p.ajustando, paso: 'ajustar' };

export default {
  id: 'loyalty',
  version: 1,
  practica: practicaLoyalty,
  // Las reglas a medio cambiar se perderían: la pantalla empieza limpia.
  ocupada: (p) => p.reglasCambiadas,
  ocupado: ['tour.loyalty.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.loyalty.welcomeTitle', 'Conoce Fidelización'],
    texto: ['tour.loyalty.welcomeText', 'Te enseño cómo tus clientes ganan puntos, a inscribir a uno y a corregir su saldo. Es de práctica: no cambian tus reglas ni los puntos de nadie.'],
    dura: ['tour.loyalty.duration', 'Unos 3 minutos'],
  },
  final: {
    titulo: ['tour.loyalty.doneTitle', '¡Listo, ya sabes premiar a tus clientes!'],
    texto: ['tour.loyalty.doneText', 'Inscribiste a un cliente de práctica y corregiste un saldo. Ahora vuelves a tu programa.'],
    boton: ['tour.loyalty.doneButton', 'Ver mi programa'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'loy-figures', soloVer: true, al: (p) => p.verPestana('resumen'),
      titulo: ['tour.loyalty.figuresTitle', 'Cómo va tu programa'],
      texto: ['tour.loyalty.figuresText', 'Cuántos miembros tienes, los puntos que todavía pueden canjear y cuánto te costarían en descuentos.'],
    },
    {
      id: 'reglas', donde: 'loy-rules', soloVer: true, al: (p) => p.verPestana('config'),
      titulo: ['tour.loyalty.rulesTitle', 'Tú pones las reglas'],
      texto: ['tour.loyalty.rulesText', 'Cuántos puntos da cada Q 10 de compra, cuánto vale un punto al canjearlo y en cuánto tiempo vencen si el cliente no vuelve.'],
    },
    {
      id: 'niveles', donde: 'loy-tiers', soloVer: true, al: (p) => p.verPestana('config'),
      titulo: ['tour.loyalty.tiersTitle', 'El que más compra gana más'],
      texto: ['tour.loyalty.tiersText', 'Cada nivel multiplica los puntos de la compra. Se sube con los puntos ganados, y canjearlos no baja de nivel.'],
    },
    {
      id: 'nuevo', donde: 'loy-new',
      titulo: ['tour.loyalty.newTitle', 'Inscribe a un cliente'],
      texto: ['tour.loyalty.newText', 'También puedes hacerlo al cobrarle, desde el Punto de Venta.'],
      falta: ['tour.loyalty.newAsk', 'Toca «Nuevo miembro»'],
      hecho: (p) => p.inscribiendo || p.inscrito, ayuda: (p) => p.nuevoMiembro(),
    },
    {
      id: 'cliente', donde: 'loy-client', espera: true, sin: inscribiendo, volver: (p) => p.cerrarInscripcion(),
      titulo: ['tour.loyalty.clientTitle', '¿A quién?'],
      texto: ['tour.loyalty.clientText', 'Búscalo por nombre o NIT. Solo salen los que todavía no son miembros.'],
      falta: ['tour.loyalty.clientAsk', 'Elige un cliente'],
      hecho: (p) => p.conCliente, ayuda: (p) => p.elegirCliente?.(),
    },
    {
      id: 'inscribir', donde: 'loy-enroll', sin: { cuando: (p) => p.conCliente, paso: 'cliente' },
      titulo: ['tour.loyalty.enrollTitle', 'Inscríbelo'],
      texto: ['tour.loyalty.enrollText', 'Le toca un número de miembro, y desde su próxima compra gana puntos solo.'],
      falta: ['tour.loyalty.enrollAsk', 'Toca «Inscribir»'],
      hecho: (p) => p.inscrito, ayuda: (p) => p.inscribir?.(),
    },
    {
      id: 'abrir', donde: 'loy-members', aire: 0, sinAnterior: true, al: (p) => p.verPestana('miembros'),
      titulo: ['tour.loyalty.openTitle', 'Abre a un miembro'],
      texto: ['tour.loyalty.openText', 'Aquí están todos, del que tiene más puntos al que tiene menos.'],
      falta: ['tour.loyalty.openAsk', 'Toca al primero de la lista'],
      hecho: (p) => p.viendoMiembro || p.ajustando || p.ajustado, ayuda: (p) => p.abrirMiembro(),
    },
    {
      id: 'ficha', donde: 'loy-card', soloVer: true, sin: viendo, volver: (p) => p.cerrarMiembro(),
      titulo: ['tour.loyalty.cardTitle', 'Sus puntos'],
      texto: ['tour.loyalty.cardText', 'Cuántos tiene y lo que valen en quetzales, lo que le falta para el siguiente nivel y de qué compras salieron.'],
    },
    {
      id: 'ajustar', donde: 'loy-adjust', sin: viendo,
      titulo: ['tour.loyalty.adjustTitle', 'Corrige su saldo'],
      texto: ['tour.loyalty.adjustText', 'Si hubo un error o le quieres regalar puntos.'],
      falta: ['tour.loyalty.adjustAsk', 'Toca «Ajustar puntos manualmente»'],
      hecho: (p) => p.ajustando || p.ajustado, ayuda: (p) => p.ajustarMiembro(),
    },
    {
      id: 'puntos', donde: 'loy-points', hasta: 'loy-reason', espera: true, sin: ajustando, volver: (p) => p.cerrarAjuste(),
      titulo: ['tour.loyalty.pointsTitle', '¿Cuántos y por qué?'],
      texto: ['tour.loyalty.pointsText', 'Un número positivo suma, y con un menos adelante, resta. El motivo queda anotado para quien lo revise después.'],
      falta: ['tour.loyalty.pointsAsk', 'Escribe cuántos puntos'],
      hecho: (p) => p.conPuntos, ayuda: (p) => p.ponerPuntos?.(),
    },
    {
      id: 'aplicar', donde: 'loy-apply', sin: { cuando: (p) => p.conPuntos, paso: 'puntos' },
      titulo: ['tour.loyalty.applyTitle', 'Aplícalo'],
      texto: ['tour.loyalty.applyText', 'Su saldo cambia al momento, y no cuenta como compra ni como canje.'],
      falta: ['tour.loyalty.applyAsk', 'Toca «Aplicar ajuste»'],
      hecho: (p) => p.ajustado, ayuda: (p) => p.aplicarAjuste?.(),
    },
    {
      id: 'movimientos', donde: 'loy-moves', aire: 0, soloVer: true, sinAnterior: true, al: (p) => p.verPestana('movimientos'),
      titulo: ['tour.loyalty.movesTitle', 'Todo queda anotado'],
      texto: ['tour.loyalty.movesText', 'Cada compra, canje, ajuste y devolución, con su fecha y su documento. El tuyo es el primero.'],
    },
  ],
};
