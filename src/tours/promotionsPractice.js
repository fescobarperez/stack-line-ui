// Unas promociones de ejemplo ya usadas, para que haya qué comparar, y una que
// se crea y se pausa. En la caja no cambia nada: no se guarda ninguna.
import { fechaISO } from '../lib/fechas.js';
import { ejemplos, pagina } from './practice.js';

const enDias = (n) => fechaISO(new Date(Date.now() + n * 86400000));

export function practicaPromotions({ t, logra }) {
  const n = ejemplos(t);
  const promo = (id, name, promoType, value, mas) => ({
    id, name, promoType, value, status: 'active', category: null, product: null, clientType: 'Todos', branches: 'Todas', days: '0,1,2,3,4,5,6',
    horaInicio: null, horaFin: null, minCompra: null, nxmN: null, nxmM: null, dateStart: enDias(-20), dateEnd: enDias(25), description: '',
    uses: 0, savings: 0, tickets: 0, usesMonth: 0, usesPrevMonth: 0, ...mas,
  });
  let promos = [
    promo(-2, t('tour.promotions.sampleBasket', 'Q 50 menos desde Q 500'), 'min_compra', 50, { minCompra: 500, uses: 41, savings: 2050, tickets: 41, usesMonth: 26, usesPrevMonth: 15 }),
    promo(-1, t('tour.promotions.sampleGroceries', '10 % en abarrotes'), 'pct_desc', 10, { category: n.abarrotes, uses: 164, savings: 1377.6, tickets: 158, usesMonth: 88, usesPrevMonth: 76 }),
  ];

  /** Como el ERP: la que todavía no empieza está programada. */
  const alDia = (p) => Object.assign(p, { status: p.status === 'active' && p.dateStart > enDias(0) ? 'scheduled' : p.status });

  return ({ path, method, body }) => {
    const [ruta, consulta] = path.split('?');
    if (method === 'GET') {
      return {
        '/api/promotions': promos,
        '/api/branches': [{ id: -1, name: n.sucursal, status: 'active' }, { id: -2, name: n.sucursal2, status: 'active' }],
        '/api/categories': [{ id: -1, name: n.abarrotes, parentId: null }, { id: -2, name: n.bebidas, parentId: null }],
        '/api/products': pagina([n.cafe, n.agua, n.jugo, n.arroz, n.frijol, n.aceite]
          .map((name, i) => ({ id: -1 - i, name, sku: `EJ-0${i + 1}`, itemType: 'sellable' }))
          .filter((p) => p.name.toLowerCase().includes((new URLSearchParams(consulta).get('search') ?? '').toLowerCase()))),
      }[ruta];
    }
    if (method === 'POST' && ruta === '/api/promotions') {
      const ya = promos.find((p) => p.name === body.name);
      const nueva = ya ?? alDia(promo(-1 - promos.length, body.name, body.promoType, body.value, body));
      if (!ya) promos = [nueva, ...promos];
      logra('promoCreada');
      return nueva;
    }
    const una = method === 'PUT' && promos.find((p) => ruta === `/api/promotions/${p.id}`);
    if (!una) return undefined;
    alDia(Object.assign(una, body));
    if (una.status === 'paused') logra('promoPausada');
    return { ...una };
  };
}
