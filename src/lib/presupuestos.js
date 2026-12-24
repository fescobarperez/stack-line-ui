// Departamentos disponibles al crear una línea (define ingreso/gasto y agrupación).
export const DEPT_OPTIONS = [
  { nombre: 'Ingresos', clave: 'presupuestos.dept.revenue', esIngreso: true },
  { nombre: 'Costo de Ventas', clave: 'presupuestos.dept.cogs', esIngreso: false },
  { nombre: 'Gastos Administrativos', clave: 'presupuestos.dept.admin', esIngreso: false },
  { nombre: 'Gastos de Operación', clave: 'presupuestos.dept.operations', esIngreso: false },
  { nombre: 'Marketing y Ventas', clave: 'presupuestos.dept.marketing', esIngreso: false },
];

/** El departamento se guarda como texto; los de fábrica se muestran en el idioma activo. */
export function nombreDept(nombre, t) {
  if (nombre === 'Gastos') return t('presupuestos.dept.expenses', 'Gastos');
  const d = DEPT_OPTIONS.find((o) => o.nombre === nombre);
  return d ? t(d.clave, d.nombre) : nombre;
}

/** Las cuentas que tocan a un departamento: las de resultados (ni activo, ni pasivo, ni capital) de su naturaleza. */
export function cuentasPara(cuentas, esIngreso) {
  const naturaleza = esIngreso ? 'credit' : 'debit';
  const propias = cuentas.filter((c) => !/^[123]/.test(c.code) && c.normalBalance === naturaleza);
  // Un plan con otra numeración: mejor ofrecer todas que ninguna.
  return propias.length ? propias : cuentas;
}
