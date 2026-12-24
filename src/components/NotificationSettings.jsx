// Stackline — Configuración → Notificaciones: qué avisa la campana y con
// cuántos días. Se guarda en los ajustes de la empresa (notifications.*) y lo
// aplica el ERP; aquí solo se editan los valores.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Switch from './Switch.jsx';
import { AVISOS_DEFAULTS, avisoActivo, avisosPorPantalla, cambiarAviso } from '../lib/notifications.js';

/** Un interruptor por aviso, agrupados por pantalla. `value`: los apagados, separados por comas. */
export function AvisosActivos({ value, onChange, enPlan }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="cfg-hint span-2">
        {t('notifications.cfg.whatHint', 'Cada persona recibe solo lo de las pantallas que puede ver. Lo que apagues aquí deja de salirles a todos.')}
      </p>
      <div className="span-2 cfg-avisos">
      {avisosPorPantalla(enPlan).map((g) => {
        const nombre = g.screen === 'authorizations' ? t('authz.title', 'Autorizaciones') : t(`nav.${g.screen}`);
        return (
          <div className="field" key={g.screen} role="group" aria-label={nombre}>
            <span className="field-label">{nombre}</span>
            {g.items.map((a) => (
              <Switch key={a.id} className="sm" checked={avisoActivo(value, a.id)}
                onChange={(on) => onChange(cambiarAviso(value, a.id, on))}>
                {t(...a.label)}
              </Switch>
            ))}
          </div>
        );
      })}
      </div>
    </>
  );
}

const PLAZOS = [
  { campo: 'notifPayableDays', pantalla: 'cxp', def: AVISOS_DEFAULTS.payableDays,
    label: ['notifications.cfg.payableDays', 'Factura de proveedor por vencer (días)'],
    hint: ['notifications.cfg.payableDaysHint', 'Con cuántos días de anticipación avisa. 0 = solo el mismo día.'] },
  { campo: 'notifQuoteDays', pantalla: 'quotes', def: AVISOS_DEFAULTS.quoteDays,
    label: ['notifications.cfg.quoteDays', 'Cotización por vencer (días)'],
    hint: ['notifications.cfg.quoteDaysHint', 'Solo las que ya se enviaron al cliente y siguen sin respuesta.'] },
  { campo: 'notifPackageDays', pantalla: 'salud_billing', def: AVISOS_DEFAULTS.packageDays,
    label: ['notifications.cfg.packageDays', 'Paquete de sesiones por vencer (días)'],
    hint: ['notifications.cfg.packageDaysHint', 'Solo los que todavía tienen sesiones sin usar.'] },
  { campo: 'notifProjectPct', pantalla: 'projects', def: AVISOS_DEFAULTS.projectPct,
    label: ['notifications.cfg.projectPct', 'Costo del proyecto (% de lo contratado)'],
    hint: ['notifications.cfg.projectPctHint', 'Avisa desde este porcentaje, y otra vez al llegar al 100 %.'] },
  { campo: 'notifBudgetPct', pantalla: 'presupuestos', def: AVISOS_DEFAULTS.budgetPct,
    label: ['notifications.cfg.budgetPct', 'Gasto del año (% del presupuesto)'],
    hint: ['notifications.cfg.budgetPctHint', 'Por departamento. Avisa desde este porcentaje, y otra vez al llegar al 100 %.'] },
  { campo: 'notifReconcileDay', pantalla: 'bankrec', def: AVISOS_DEFAULTS.reconcileDay,
    label: ['notifications.cfg.reconcileDay', 'Mes sin conciliar (día del mes)'],
    hint: ['notifications.cfg.reconcileDayHint', 'Desde qué día avisa que falta conciliar el mes anterior. Del 1 al 28.'] },
  { campo: 'notifRecentDays', def: AVISOS_DEFAULTS.recentDays,
    label: ['notifications.cfg.recentDays', 'Mostrar lo que ya pasó (días)'],
    hint: ['notifications.cfg.recentDaysHint', 'Cuánto tiempo siguen saliendo las decisiones del cliente, las autorizaciones resueltas, y los cierres y conteos con diferencias.'] },
  { campo: 'notifCashMin', pantalla: 'cash', def: AVISOS_DEFAULTS.cashMin, decimales: true,
    label: ['notifications.cfg.cashMin', 'Diferencia mínima de caja (Q)'],
    hint: ['notifications.cfg.cashMinHint', 'Las diferencias menores no avisan. 0 = avisar de cualquiera.'] },
];

/** Los días de anticipación y la diferencia mínima de caja. */
export function AvisosPlazos({ config, set, enPlan }) {
  const { t } = useTranslation();
  return PLAZOS.filter((p) => !p.pantalla || enPlan(p.pantalla)).map((p) => (
    <div className="field" key={p.campo}>
      <label className="field-label" htmlFor={p.campo}>{t(...p.label)}</label>
      <input id={p.campo} className="field-input mono" inputMode={p.decimales ? 'decimal' : 'numeric'} maxLength={p.decimales ? 12 : 3}
        value={config[p.campo] ?? ''} placeholder={p.def}
        onChange={(e) => set(p.campo, e.target.value.replace(p.decimales ? /[^\d.]/g : /\D/g, ''))} />
      <div className="cfg-hint">{t(...p.hint)}</div>
    </div>
  ));
}
