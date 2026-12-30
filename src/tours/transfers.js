// Recorrido de Transferencias: un traslado completo, de práctica. Cómo se arma
// un paso está en pos.js.
import { practicaTransfers } from './transfersPractice.js';

const creando = { cuando: (p) => p.creando, paso: 'nueva' };

export default {
  id: 'transfers',
  version: 1,
  practica: practicaTransfers,
  ocupado: ['tour.transfers.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.transfers.welcomeTitle', 'Conoce las Transferencias'],
    texto: ['tour.transfers.welcomeText', 'Te enseño a mandar productos de una sucursal a otra sin perderles la pista. Es de práctica: tus existencias no se mueven.'],
    dura: ['tour.transfers.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.transfers.doneTitle', '¡Listo, ya sabes trasladar!'],
    texto: ['tour.transfers.doneText', 'Hiciste un traslado de práctica completo, de una sucursal a otra. Ahora vuelves a los tuyos.'],
    boton: ['tour.transfers.doneButton', 'Ver mis transferencias'],
  },
  pasos: [
    {
      id: 'resumen', donde: 'tra-figures', soloVer: true,
      titulo: ['tour.transfers.figuresTitle', 'Lo que va en camino'],
      texto: ['tour.transfers.figuresText', 'Cuántas has hecho, las que salieron y nadie ha recibido, y las que no se han despachado.'],
    },
    {
      id: 'nueva', donde: 'tra-new',
      titulo: ['tour.transfers.newTitle', 'Haz una transferencia'],
      texto: ['tour.transfers.newText', 'Para cuando a una sucursal le falta algo que en otra sobra.'],
      falta: ['tour.transfers.newAsk', 'Toca «Nueva transferencia»'],
      hecho: (p) => p.creando || p.creado, ayuda: (p) => p.nuevoTraslado(),
    },
    {
      id: 'sucursales', donde: 'tra-branches', espera: true, sin: creando, volver: (p) => p.cancelarTraslado(),
      titulo: ['tour.transfers.branchesTitle', 'De dónde sale y a dónde va'],
      texto: ['tour.transfers.branchesText', 'Abajo puedes anotar quién lo lleva.'],
      falta: ['tour.transfers.branchesAsk', 'Elige las dos sucursales'],
      hecho: (p) => p.conSucursales, ayuda: (p) => p.ponerSucursales(),
    },
    {
      id: 'productos', donde: 'tra-search', hasta: 'tra-items', espera: true, sin: creando,
      titulo: ['tour.transfers.itemsTitle', 'Qué vas a mandar'],
      texto: ['tour.transfers.itemsText', 'Búscalo o escanéalo y pon cuántos van.'],
      falta: ['tour.transfers.itemsAsk', 'Busca un producto y tócalo'],
      hecho: (p) => p.conProductos, ayuda: (p) => p.ponerProducto(),
    },
    {
      id: 'crear', donde: 'tra-create', sin: { cuando: (p) => p.conProductos, paso: 'productos' },
      titulo: ['tour.transfers.createTitle', 'Créala'],
      texto: ['tour.transfers.createText', 'Queda en borrador, sin mover nada todavía.'],
      falta: ['tour.transfers.createAsk', 'Toca «Crear transferencia»'],
      hecho: (p) => p.creado, ayuda: (p) => p.crearTraslado(),
    },
    {
      id: 'despachar', donde: 'tra-dispatch', sinAnterior: true, al: (p) => p.quitarFiltros(),
      titulo: ['tour.transfers.dispatchTitle', 'Despáchala cuando salga'],
      texto: ['tour.transfers.dispatchText', 'En ese momento se descuenta de la sucursal de origen.'],
      falta: ['tour.transfers.dispatchAsk', 'Toca «Despachar»'],
      hecho: (p) => p.despachado, ayuda: (p) => p.despachar(),
    },
    {
      id: 'recibir', donde: 'tra-receive', sinAnterior: true,
      titulo: ['tour.transfers.receiveTitle', 'Recíbela cuando llegue'],
      texto: ['tour.transfers.receiveText', 'Lo hace la sucursal de destino, y ahí entra a su inventario.'],
      falta: ['tour.transfers.receiveAsk', 'Toca «Recibir»'],
      hecho: (p) => p.recibido, ayuda: (p) => p.recibir(),
    },
    {
      id: 'lista', donde: 'tra-list', aire: 0, sinAnterior: true,
      titulo: ['tour.transfers.listTitle', 'Todo queda aquí'],
      texto: ['tour.transfers.listText', 'Toca una para ver qué llevaba y quién la llevó.'],
    },
  ],
};
