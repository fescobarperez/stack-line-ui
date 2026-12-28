// Planilla se practica con los empleados de una empresa de ejemplo: ni un sueldo
// ni un empleado de verdad se tocan. Los id van en negativo.
import { ApiError } from '../api/client.js';
import { nombreMes } from '../i18n/meses.js';
import { calcPayroll } from '../lib/planilla.js';
import { centavos } from './practice.js';

export function practicaPayroll({ t, logra }) {
  let empleados = [
    [t('tour.payroll.sampleRegister', 'Empleado de caja'), 'Operaciones', 'Cajero', 4200],
    [t('tour.payroll.sampleWarehouse', 'Empleado de bodega'), 'Bodega', 'Bodeguero', 4000],
    [t('tour.payroll.sampleSales', 'Empleado de ventas'), 'Ventas', 'Supervisor de ventas', 9500],
  ].map(([name, department, position, salary], i) => ({ id: -1 - i, employeeCode: `EJ-00${i + 1}`, name, department, position, salary, status: 'active', hiredDate: '2025-02-03', dpi: null, nit: null, bankName: null, bankAccount: null }));

  const renglones = () => empleados.filter((e) => e.status === 'active').map((e) => {
    const c = calcPayroll({ salary: Number(e.salary) });
    return { e, base: c.base, laboral: centavos(c.igssE), patronal: centavos(c.igssP), isr: centavos(c.isrM), isrAnual: centavos(c.isrAnual), gravable: centavos(c.rentaGraba), neto: centavos(c.neto) };
  });
  const suma = (filas, k) => centavos(filas.reduce((s, f) => s + f[k], 0));

  // Los dos meses anteriores ya están cerrados.
  const periodo = (atras, estado, filas = renglones()) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - atras);
    const [month, year] = [d.getMonth() + 1, d.getFullYear()];
    return { id: -1 - atras, periodCode: `EJ-PL-${year}-${String(month).padStart(2, '0')}`, name: `${nombreMes(month - 1)} ${year}`, month, year, status: estado, total: suma(filas, 'neto'), employeeCount: filas.length, filas };
  };
  let periodos = [periodo(1, 'closed'), periodo(2, 'closed')];
  const sinFilas = ({ filas: _, ...p }) => p;

  const REPORTES = {
    igss: ({ id, name, filas }) => ({
      periodId: id, periodName: name, employeeCount: filas.length,
      totalBase: suma(filas, 'base'), totalLaboral: suma(filas, 'laboral'), totalPatronal: suma(filas, 'patronal'), totalIgss: centavos(suma(filas, 'laboral') + suma(filas, 'patronal')),
      lines: filas.map((f) => ({ employeeCode: f.e.employeeCode, name: f.e.name, dpi: f.e.dpi, nit: f.e.nit, baseSalary: f.base, igssLaboral: f.laboral, igssPatronal: f.patronal })),
    }),
    isr: ({ id, name, filas }) => ({
      periodId: id, periodName: name, employeeCount: filas.length, totalIsrMonthly: suma(filas, 'isr'), totalIsrAnnual: suma(filas, 'isrAnual'),
      lines: filas.map((f) => ({ employeeCode: f.e.employeeCode, name: f.e.name, nit: f.e.nit, annualSalary: f.base * 12, taxableIncome: f.gravable, isrAnnual: f.isrAnual, isrMonthly: f.isr })),
    }),
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (ruta === '/api/employees') {
      if (method === 'GET') return empleados;
      if (method !== 'POST') return undefined;
      const ya = empleados.find((e) => e.employeeCode === body.employeeCode);
      // El mismo otra vez es un segundo toque; otra persona con ese código, no.
      if (ya && ya.name !== body.name) throw new ApiError(409, t('tour.payroll.codeTaken', 'Ya hay un empleado con el código {{code}}.', { code: body.employeeCode }));
      if (!ya) empleados = [...empleados, { ...body, id: -1 - empleados.length }];
      logra('empleadoCreado');
      return ya ?? empleados.at(-1);
    }
    const [, deQuien] = ruta.match(/^\/api\/employees\/(-\d+)$/) ?? [];
    if (deQuien && method === 'PUT') {
      empleados = empleados.map((e) => (e.id === Number(deQuien) ? { ...e, ...body } : e));
      return empleados.find((e) => e.id === Number(deQuien));
    }
    if (ruta === '/api/settings' && method === 'GET') return [];
    if (ruta === '/api/payroll-periods' && method === 'GET') return periodos.map(sinFilas);
    if (ruta === '/api/payroll-periods/generate' && method === 'POST') {
      const actual = periodos.find((p) => p.id === -1);
      if (actual?.status === 'closed') throw new ApiError(409, t('tour.payroll.alreadyClosed', 'La planilla de este mes ya está cerrada.'));
      periodos = [periodo(0, 'processed'), ...periodos.filter((p) => p !== actual)];
      return sinFilas(periodos[0]);
    }
    const [, id, que] = ruta.match(/^\/api\/payroll-periods\/(-\d+)\/(close|igss|isr)$/) ?? [];
    const uno = id && periodos.find((p) => p.id === Number(id));
    if (!uno) return undefined;
    if (method === 'GET') return REPORTES[que]?.(uno);
    if (method !== 'POST' || que !== 'close') return undefined;
    if (uno.status === 'closed') throw new ApiError(409, t('tour.payroll.alreadyClosed', 'La planilla de este mes ya está cerrada.'));
    periodos = periodos.map((p) => (p === uno ? { ...p, status: 'closed' } : p));
    logra('planillaCerrada');
    return sinFilas(periodos.find((p) => p.id === uno.id));
  };
}
