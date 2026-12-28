// Stackline — Línea de presupuesto: una nueva o la corrección de una que ya existe.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { estaSuspendida } from '../lib/accountTree.js';
import { DEPT_OPTIONS, cuentasPara, nombreDept } from '../lib/presupuestos.js';
import { useTourScreen } from '../tours/TourContext.js';

/**
 * `linea`: { departamento, esIngreso, cuenta, nombre, ppto } si se corrige; null si es nueva.
 * `onSave` recibe lo que se manda al ERP y se espera a que termine.
 */
export default function BudgetLineDialog({ linea, cuentas, onSave, onClose }) {
  const { t } = useTranslation();
  // Con montos distintos por mes el campo empieza vacío: solo se tocan si se escribe uno.
  const varia = !!linea && linea.ppto.some((v) => v !== linea.ppto[0]);
  const [dept, setDept] = useState(linea?.departamento ?? DEPT_OPTIONS[0].nombre);
  const [cuenta, setCuenta] = useState(linea?.cuenta ?? '');
  const [nombre, setNombre] = useState(linea?.nombre ?? '');
  const [monto, setMonto] = useState(linea && !varia ? String(linea.ppto[0]) : '');
  const [guardando, setGuardando] = useState(false);

  // Un departamento que no es de la lista se conserva como opción.
  const deptos = !linea || DEPT_OPTIONS.some((d) => d.nombre === linea.departamento)
    ? DEPT_OPTIONS : [...DEPT_OPTIONS, { nombre: linea.departamento, esIngreso: linea.esIngreso }];
  const { esIngreso } = deptos.find((d) => d.nombre === dept);

  const nombreDeCuenta = (codigo) => cuentas.find((c) => c.code === codigo)?.name ?? '';
  const opciones = cuentasPara(cuentas.filter((c) => !estaSuspendida(c)), esIngreso).map((c) => ({ id: c.code,
    name: `${c.code} · ${c.name}${c.allowsEntries === false ? ` (${t('presupuestos.conSubcuentas', 'con sus subcuentas')})` : ''}` }));
  // La que ya trae la línea siempre se ve, aunque no esté en el plan.
  if (cuenta && !opciones.some((o) => o.id === cuenta)) {
    const detalle = nombreDeCuenta(cuenta) || (cuentas.length ? t('presupuestos.fueraDelPlan', 'no está en el plan') : '');
    opciones.unshift({ id: cuenta, name: detalle ? `${cuenta} · ${detalle}` : cuenta });
  }

  // El nombre sigue a la cuenta mientras nadie lo haya escrito a mano.
  const elegirCuenta = (id) => {
    const codigo = id == null ? '' : String(id);
    if (!nombre || nombre === nombreDeCuenta(cuenta)) setNombre(nombreDeCuenta(codigo));
    setCuenta(codigo);
  };
  const elegirDept = (id) => {
    if (deptos.find((d) => d.nombre === String(id)).esIngreso !== esIngreso) elegirCuenta('');
    setDept(String(id));
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      await onSave({
        accountCode: cuenta || null, name: nombre.trim(), department: dept, isIncome: esIngreso,
        budgetedAmount: monto === '' ? null : Number(monto),
      });
    } finally { setGuardando(false); }
  };

  useTourScreen({
    conCuenta: Boolean(cuenta && nombre.trim()),
    conMonto: Number(monto) > 0,
    // Respeta la cuenta que ya se eligió, y el departamento si es de gasto.
    ponerCuenta: (depto, codigo) => {
      const elegida = cuenta || codigo;
      if (!cuenta && esIngreso) setDept(depto);
      setCuenta(elegida);
      if (!nombre.trim()) setNombre(nombreDeCuenta(elegida));
    },
    ponerMonto: (valor) => setMonto((v) => (Number(v) > 0 ? v : String(valor))),
    guardarLinea: guardar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{linea ? t('presupuestos.editBudgetLine', 'Editar línea presupuestaria') : t('presupuestos.newBudgetLine', 'Nueva línea presupuestaria')}</h3>
          <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field" data-tour="bud-dept">
            <label>{t('presupuestos.department', 'Departamento')}</label>
            <Autocomplete value={dept} onChange={elegirDept}
              options={deptos.map((d) => ({ id: d.nombre, name: nombreDept(d.nombre, t) }))}
              allowClear={false} emptyText={t('presupuestos.sinDepartamentos', 'Sin departamentos')}
              aria-label={t('presupuestos.department', 'Departamento')} />
          </div>
          <div className="field" data-tour="bud-account">
            <label>{t('presupuestos.cuentaContable', 'Cuenta contable')}</label>
            <Autocomplete value={cuenta} onChange={elegirCuenta} options={opciones}
              placeholder={t('common.selectDots', 'Seleccionar…')}
              emptyText={t('accounting.noAccounts', 'Sin cuentas')}
              aria-label={t('presupuestos.cuentaContable', 'Cuenta contable')} />
            <div className="cfg-hint">{t('presupuestos.cuentaHint', 'El real sale de las pólizas de esta cuenta.')}</div>
          </div>
          <div className="field">
            <label htmlFor="linea-nombre">{t('common.name', 'Nombre')}</label>
            <input id="linea-nombre" type="text" placeholder={t('common.description', 'Descripción')}
              value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
          <div className="field" data-tour="bud-amount">
            <label htmlFor="linea-monto">{t('presupuestos.monthlyAmount', 'Monto mensual (Q) — igual para los 12 meses')}</label>
            <input id="linea-monto" type="number" style={{ fontFamily: 'var(--font-mono)' }}
              placeholder={varia ? t('presupuestos.montoVaria', 'Distinto cada mes') : '0.00'}
              value={monto} onChange={(e) => setMonto(e.target.value)} />
            {varia && <div className="cfg-hint">{t('presupuestos.montoVariaHint', 'Déjalo vacío para conservar el monto de cada mes.')}</div>}
          </div>
        </div>
        <div className="modal-foot">
          <Button onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={guardando || !nombre.trim() || (!monto && !varia)} onClick={guardar} data-tour="bud-save">
            {t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}
