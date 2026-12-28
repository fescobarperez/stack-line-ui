// Un programa de puntos de ejemplo con dos miembros. Se inscribe a otro cliente
// y se corrige un saldo: las reglas y los puntos de la empresa no cambian.
import { ApiError } from '../api/client.js';
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { nivelDe } from '../lib/loyalty.js';
import { carteraDePractica, haceDias } from './carteraPractice.js';
import { pagina } from './practice.js';

export function practicaLoyalty({ t, logra }) {
  const cartera = carteraDePractica({ t, logra });
  let programa = {
    pointsPerQ10: 1, pointValue: 0.1, expiryMonths: 12, earnOnCredit: false,
    tiers: [
      { code: 'basico', name: t('tour.loyalty.sampleTier1', 'Básico'), minPoints: 0, multiplier: 1 },
      { code: 'plata', name: t('tour.loyalty.sampleTier2', 'Plata'), minPoints: 500, multiplier: 1.25 },
      { code: 'oro', name: t('tour.loyalty.sampleTier3', 'Oro'), minPoints: 2000, multiplier: 1.5 },
    ],
    bonuses: { weekend: { active: false, multiplier: 2 }, birthday: { active: true, multiplier: 2 }, firstOfMonth: { active: false, multiplier: 1.5 } },
  };
  const cuentas = [{ id: -1, clientId: -1, joinDate: haceDias(240) }, { id: -2, clientId: -3, joinDate: haceDias(120) }]
    .map((c) => ({ ...c, memberCode: `EJ-MEM-${-c.id}` }));
  /** [cuenta, tipo, puntos, documento, quetzales, hace cuántos días], los más recientes primero. */
  let movimientos = [
    [-1, 'earned', 195, 'EJ-206', 1950, 6], [-2, 'earned', 70, 'EJ-202', 700, 21], [-1, 'redeemed', -200, 'EJ-199', 20, 40],
    [-1, 'earned', 125, 'EJ-199', 1250, 40], [-2, 'earned', 110, 'EJ-190', 1100, 64], [-1, 'earned', 320, 'EJ-186', 3200, 78],
  ].map(([accountId, movementType, points, reference, amount, dias], i) => ({ id: i - 6, accountId, movementType, points, saleId: null, reference, amount, movementDate: haceDias(dias) }));

  let ultimo = null;   // el ajuste que se acaba de hacer

  const suyos = (id) => movimientos.filter((m) => m.accountId === id);
  const sumar = (filas, k = 'points') => filas.reduce((s, m) => s + m[k], 0);
  const vence = (iso) => {
    const [a, m, d] = iso.split('-').map(Number);
    return fechaISO(new Date(a, m - 1 + programa.expiryMonths, d + 1));
  };
  const cuenta = (c) => {
    const { name, nit, phone, email } = cartera.cliente(c.clientId);
    const compras = suyos(c.id).filter((m) => m.movementType === 'earned');
    const canjes = suyos(c.id).filter((m) => m.movementType === 'redeemed');
    const pointsRedeemed = -sumar(canjes);
    const pointsBalance = sumar(suyos(c.id));
    // Como en el ERP: un ajuste también cuenta para el nivel.
    const pointsEarned = Math.max(0, pointsBalance + pointsRedeemed);
    return {
      ...c, name, nit, phone, email, pointsBalance, pointsEarned, pointsRedeemed, totalSpent: sumar(compras, 'amount'),
      tier: nivelDe(programa, pointsEarned).code, lastPurchaseDate: compras[0]?.movementDate ?? null,
      expiresOn: programa.expiryMonths > 0 && pointsBalance > 0 ? vence(suyos(c.id)[0].movementDate) : null,
    };
  };

  return (pedido) => {
    const { path, method, body } = pedido;
    const ruta = path.split('?')[0];
    const [, id, suMovimiento] = ruta.match(/^\/api\/loyalty\/accounts\/(-\d+)(\/movements)?$/) ?? [];
    const una = cuentas.find((c) => String(c.id) === id);
    if (method === 'GET') {
      if (ruta === '/api/loyalty/program') return programa;
      if (ruta === '/api/loyalty/accounts') return cuentas.map(cuenta);
      if (ruta === '/api/loyalty/movements') return pagina(movimientos);
      if (una) return suMovimiento ? suyos(una.id) : cuenta(una);
      return cartera.responde(pedido);
    }
    if (method === 'PUT' && ruta === '/api/loyalty/program') {
      programa = { ...body, tiers: body.tiers.map((x, i) => ({ ...x, code: x.code ?? `nivel-${i}` })) };
      return programa;
    }
    if (method !== 'POST') return undefined;
    if (ruta === '/api/loyalty/accounts' && cartera.cliente(body.clientId)) {
      let nueva = cuentas.find((c) => c.clientId === body.clientId);
      if (!nueva) {
        const nuevo = -1 - cuentas.length;
        nueva = { id: nuevo, clientId: body.clientId, joinDate: hoyISO(), memberCode: body.memberCode || `EJ-MEM-${-nuevo}` };
        cuentas.push(nueva);
      }
      logra('inscrito');
      return cuenta(nueva);
    }
    if (!una || !suMovimiento) return undefined;
    const points = Number(body.points);
    // Dos toques seguidos no ajustan dos veces.
    if (ultimo?.accountId === una.id && ultimo.points === points && ultimo.reference === body.reference) return ultimo;
    if (cuenta(una).pointsBalance + points < 0) throw new ApiError(409, t('loyalty.belowZero', 'no puede quedar bajo cero'));
    ultimo = { id: Math.min(...movimientos.map((m) => m.id)) - 1, accountId: una.id, movementType: body.movementType, points, saleId: null, reference: body.reference, amount: 0, movementDate: hoyISO() };
    movimientos = [ultimo, ...movimientos];
    logra('ajustado');
    return ultimo;
  };
}
