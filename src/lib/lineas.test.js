import { describe, expect, it } from 'vitest';
import { agregarLinea } from './lineas.js';

const vacia = { name: '', qty: 1 };
const agregar = (lineas, id) => agregarLinea(lineas, { id }, 'qty', (l) => ({ ...(l ?? vacia), productId: id }));

describe('líneas de una compra o un traslado', () => {
  it('llena la vacía, agrega otra y al repetir suma uno', () => {
    let l = agregar([vacia], 7);
    expect(l).toEqual([{ name: '', qty: 1, productId: 7 }]);
    l = agregar(agregar(l, 8), 7);
    expect(l.map((x) => [x.productId, x.qty])).toEqual([[7, 2], [8, 1]]);
  });

  it('no toca lo que pide una solicitud', () => {
    const pedida = { ...vacia, pedido: 'Puerta de pino', productId: 7, qty: 3 };
    expect(agregar([pedida], 7)).toEqual([pedida, { ...vacia, productId: 7 }]);
    const porElegir = { ...vacia, pedido: 'Bisagra' };
    expect(agregar([porElegir], 7)[0]).toBe(porElegir);
  });
});
