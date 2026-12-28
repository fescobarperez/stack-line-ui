// La clínica que ya atendió ve sus reportes de verdad: aquí no se guarda nada.
// La que no, los vería vacíos: se le arman con citas de ejemplo, y cada cifra
// sale de esas mismas citas con las cuentas que hace el ERP.
import { addDays, todayGt } from '../lib/agenda.js';
import { catalogoDeEjemplo, controlesDeEjemplo, permisosDe } from './clinicaPractice.js';
import { centavos } from './practice.js';

const PAQUETE = { price: 1000, sesiones: 5 };
/** [producto, cantidad, costo, precio] de cada tipo de cita; el control no usa nada. */
const USADO = { [-1]: [[-1, 1, 1.8, 5], [-2, 1, 9.5, 25]], [-3]: [[-3, 1, 14, 35]] };
const sumar = (filas, k) => centavos(filas.reduce((s, f) => s + (f[k] ?? 0), 0));
const inasistencia = (atendidas, faltaron) => (atendidas + faltaron ? Math.round((faltaron * 1000) / (atendidas + faltaron)) / 10 : null);

/** Las citas del período, hasta hoy: de tres a cinco por día. */
export function citasDeEjemplo(from, to) {
  const hoy = todayGt();
  const citas = [];
  for (let dia = from; dia <= to && dia <= hoy; dia = addDays(dia, 1)) {
    const semilla = Math.round(Date.parse(dia) / 86400000);
    for (let i = 0; i < 3 + (semilla % 3); i += 1) {
      const k = semilla * 5 + i;
      const typeId = [-1, -2, -1, -3, -1][i];
      const status = k % 11 === 0 ? 'no_asistio' : k % 17 === 0 ? 'cancelada' : 'completada';
      citas.push({ dia, typeId, professionalId: typeId === -3 ? -2 : -1, status, metodo: typeId === -3 && semilla % 2 ? 'paquete' : 'venta' });
    }
  }
  return citas;
}

const agrupar = (filas, clave) => {
  const grupos = new Map();
  filas.forEach((f) => grupos.set(f[clave], [...(grupos.get(f[clave]) ?? []), f]));
  return [...grupos];
};
const cuenta = (citas) => {
  const de = (s) => citas.filter((c) => c.status === s).length;
  return { appointments: citas.length, completed: de('completada'), noShow: de('no_asistio'), cancelled: de('cancelada') };
};

export function practicaSaludReports({ t, session, conEjemplos }) {
  const { tipos, profesionales } = catalogoDeEjemplo(t);
  const nombres = { [-1]: t('tour.clinic.syringe', 'Jeringa'), [-2]: t('tour.salud_billing.sampleBandage', 'Vendaje'), [-3]: t('tour.salud_reports.sampleStrips', 'Tiras de glucosa') };
  const tipo = (id) => tipos.find((x) => x.id === id);
  const doctor = (id) => profesionales.find((x) => x.userId === id).name;

  const reporte = (from, to) => {
    const citas = citasDeEjemplo(from, to);
    const cobros = citas.filter((c) => c.status === 'completada').map((c) => {
      const conPaquete = c.metodo === 'paquete';
      const value = conPaquete ? PAQUETE.price / PAQUETE.sesiones : tipo(c.typeId).price;
      return { ...c, value, cash: conPaquete ? 0 : value };
    });
    const total = cuenta(citas);
    const chargesCash = sumar(cobros, 'cash');
    const packagesSold = PAQUETE.price * Math.ceil(cobros.filter((c) => c.metodo === 'paquete').length / PAQUETE.sesiones);
    const deposits = citas.length ? 150 : 0;
    return {
      from, to,
      totals: {
        ...total, noShowRate: inasistencia(total.completed, total.noShow), charges: cobros.length, serviceValue: sumar(cobros, 'value'),
        chargesCash, creditApplied: 0, packagesSold, deposits, cashIn: chargesCash + packagesSold + deposits,
      },
      byDay: agrupar(citas, 'dia').map(([date, suyas]) => ({ date, ...cuenta(suyas) })),
      byProfessional: agrupar(citas, 'professionalId').map(([professionalId, suyas]) => {
        const n = cuenta(suyas);
        return { professionalId, name: doctor(professionalId), ...n, noShowRate: inasistencia(n.completed, n.noShow) };
      }).sort((a, b) => b.appointments - a.appointments),
      byService: agrupar(cobros, 'typeId').map(([typeId, suyos]) => ({
        typeId, name: tipo(typeId).name, charges: suyos.length, packageSessions: suyos.filter((c) => c.metodo === 'paquete').length,
        courtesies: 0, serviceValue: sumar(suyos, 'value'), cash: sumar(suyos, 'cash'), credit: 0,
      })).sort((a, b) => b.serviceValue - a.serviceValue),
      overdueFollowUps: controlesDeEjemplo(t, permisosDe(session)).filter((c) => c.daysLeft < 0),
    };
  };

  const consumo = (from, to) => {
    const citas = citasDeEjemplo(from, to).filter((c) => c.status === 'completada').map((c) => {
      const items = USADO[c.typeId] ?? [];
      return { ...c, items, cost: centavos(items.reduce((s, [, q, costo]) => s + q * costo, 0)), saleValue: items.reduce((s, [, q, , precio]) => s + q * precio, 0) };
    });
    const resumen = (suyas) => ({
      appointments: suyas.length, withSupplies: suyas.filter((c) => c.items.length).length, cost: sumar(suyas, 'cost'),
      saleValue: sumar(suyas, 'saleValue'), avgCost: suyas.length ? centavos(sumar(suyas, 'cost') / suyas.length) : 0,
    });
    const por = (clave, nombre) => agrupar(citas, clave).map(([id, suyas]) => ({ id, name: nombre(id), ...resumen(suyas) })).sort((a, b) => b.cost - a.cost);
    const usados = citas.flatMap((c) => c.items.map(([productId, quantity, costo, precio]) => ({ productId, quantity, cost: quantity * costo, saleValue: quantity * precio })));
    return {
      from, to, totals: resumen(citas), byType: por('typeId', (id) => tipo(id).name), byProfessional: por('professionalId', doctor),
      byProduct: agrupar(usados, 'productId').map(([productId, suyos]) => ({
        productId, sku: `EJ-${-productId}`, name: nombres[productId], unit: 'u', quantity: sumar(suyos, 'quantity'), appointments: suyos.length,
        cost: sumar(suyos, 'cost'), saleValue: sumar(suyos, 'saleValue'),
      })).sort((a, b) => b.cost - a.cost),
    };
  };

  return ({ path, method }) => {
    if (method !== 'GET' || !conEjemplos) return undefined;
    const [ruta, consulta] = path.split('?');
    const q = new URLSearchParams(consulta);
    if (ruta === '/api/salud/reports') return reporte(q.get('from'), q.get('to'));
    if (ruta === '/api/salud/reports/supplies') return consumo(q.get('from'), q.get('to'));
    return undefined;
  };
}
