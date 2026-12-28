// LoyaltyProgramForm — las reglas del programa de puntos.
//
// Los niveles estaban fijos en el código y las bonificaciones eran un dibujo:
// ninguna venta las aplicaba. Ahora todo se guarda y lo usa el ERP al vender.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import Switch from './Switch.jsx';
import { saveLoyaltyProgram } from '../api/wave3.js';
import { useTourScreen } from '../tours/TourContext.js';

const MAX_NIVELES = 10;
const BONOS = ['weekend', 'birthday', 'firstOfMonth'];

/** Los números van como texto mientras se escriben: si no, borrar el campo deja un 0. */
export const aFormulario = (p) => ({
  pointsPerQ10: String(p.pointsPerQ10), pointValue: String(p.pointValue), expiryMonths: String(p.expiryMonths),
  earnOnCredit: p.earnOnCredit,
  tiers: p.tiers.map((n) => ({ code: n.code, name: n.name, minPoints: String(n.minPoints), multiplier: String(n.multiplier) })),
  bonuses: Object.fromEntries(BONOS.map((b) => [b, { active: p.bonuses[b].active, multiplier: String(p.bonuses[b].multiplier) }])),
});

const num = (v) => Number(String(v).trim() || 0);

export const aPrograma = (f) => ({
  pointsPerQ10: num(f.pointsPerQ10), pointValue: num(f.pointValue), expiryMonths: Math.round(num(f.expiryMonths)),
  earnOnCredit: f.earnOnCredit,
  tiers: f.tiers.map((n) => ({ code: n.code || null, name: n.name.trim(), minPoints: Math.round(num(n.minPoints)), multiplier: num(n.multiplier) })),
  bonuses: Object.fromEntries(BONOS.map((b) => [b, { active: f.bonuses[b].active, multiplier: num(f.bonuses[b].multiplier) }])),
});

export default function LoyaltyProgramForm({ programa, onSaved, pushToast }) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => aFormulario(programa));
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setNivel = (i, k, v) => setF((x) => ({ ...x, tiers: x.tiers.map((n, j) => (j === i ? { ...n, [k]: v } : n)) }));
  const setBono = (b, k, v) => setF((x) => ({ ...x, bonuses: { ...x.bonuses, [b]: { ...x.bonuses[b], [k]: v } } }));

  useTourScreen({ reglasCambiadas: JSON.stringify(f) !== JSON.stringify(aFormulario(programa)) });

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    try {
      const guardado = await saveLoyaltyProgram(aPrograma(f));
      setF(aFormulario(guardado));
      pushToast?.(t('loyalty.configSaved', 'Configuración guardada'), 'success');
      onSaved?.(guardado);
    } catch (err) {
      pushToast?.(t('loyalty.configFailed', 'No se pudo guardar: ') + err.message, 'danger');
    } finally { setGuardando(false); }
  };

  const bonos = {
    weekend: [t('loyalty.bonusWeekend', 'Fin de semana'), t('loyalty.bonusWeekendDesc', 'Compras del sábado y el domingo.')],
    birthday: [t('loyalty.cumpleanosDelCliente', 'Cumpleaños del cliente'), t('loyalty.bonusBirthdayDesc', 'El día de su cumpleaños, según la fecha de nacimiento de su ficha.')],
    firstOfMonth: [t('loyalty.primeraCompraDelMes', 'Primera compra del mes'), t('loyalty.bonusFirstDesc', 'Solo la primera compra de cada mes.')],
  };

  return (
    <form className="loyalty-cfg" onSubmit={guardar}>
      <section className="card" data-tour="loy-rules">
        <h3 className="title-medium">{t('loyalty.reglasDeAcumulacion', 'Reglas de acumulación')}</h3>
        <div className="form-grid">
          <div className="field">
            <label className="field-label" htmlFor="ly-puntos">{t('loyalty.puntosPorCadaQ10Gastados', 'Puntos por cada Q10 gastados')}</label>
            <input id="ly-puntos" className="field-input mono" type="number" min="0" step="0.01" required value={f.pointsPerQ10} onChange={(e) => set('pointsPerQ10', e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ly-valor">{t('loyalty.valorDe1PuntoAlCanjear', 'Valor de 1 punto al canjear (Q)')}</label>
            <input id="ly-valor" className="field-input mono" type="number" min="0" step="0.001" required value={f.pointValue} onChange={(e) => set('pointValue', e.target.value)} />
          </div>
          <div className="field span-2">
            <label className="field-label" htmlFor="ly-meses">{t('loyalty.expiryMonths', 'Meses sin comprar para que venzan los puntos (0 = no vencen)')}</label>
            <input id="ly-meses" className="field-input mono" type="number" min="0" max="120" step="1" required value={f.expiryMonths} onChange={(e) => set('expiryMonths', e.target.value)} />
          </div>
          <div className="span-2">
            <Switch checked={f.earnOnCredit} onChange={(v) => set('earnOnCredit', v)}>
              {t('loyalty.earnOnCredit', 'Las ventas al crédito también dan puntos')}
            </Switch>
          </div>
        </div>
      </section>

      <section className="card">
        <h3 className="title-medium">{t('loyalty.bonificacionesEspeciales', 'Bonificaciones especiales')}</h3>
        <p className="muted body-small">{t('loyalty.bonusRule', 'Multiplican los puntos de la compra. Si se cumplen varias, cuenta solo la mayor.')}</p>
        {BONOS.map((b) => (
          <div key={b} className="loyalty-bonus">
            <div className="txt">
              <Switch checked={f.bonuses[b].active} onChange={(v) => setBono(b, 'active', v)}>{bonos[b][0]}</Switch>
              <div className="muted body-small">{bonos[b][1]}</div>
            </div>
            <input className="field-input mono" type="number" min="1" max="10" step="0.01" required value={f.bonuses[b].multiplier}
              aria-label={`${t('loyalty.multiplicador', 'Multiplicador')} · ${bonos[b][0]}`}
              disabled={!f.bonuses[b].active} onChange={(e) => setBono(b, 'multiplier', e.target.value)} />
            <span className="muted" aria-hidden="true">×</span>
          </div>
        ))}
      </section>

      <section className="card wide" data-tour="loy-tiers">
        <h3 className="title-medium">{t('loyalty.nivelesDeFidelizacion', 'Niveles de fidelización')}</h3>
        <p className="muted body-small">{t('loyalty.tiersRule', 'El nivel depende de los puntos que el cliente ha ganado en total: canjearlos no lo baja. El multiplicador se aplica a los puntos de cada compra.')}</p>
        <div className="loyalty-tier head label-medium muted" aria-hidden="true">
          <span>{t('loyalty.nivel', 'Nivel')}</span><span>{t('loyalty.tierFrom', 'Desde (puntos ganados)')}</span><span>{t('loyalty.multiplicador', 'Multiplicador')}</span><span />
        </div>
        {f.tiers.map((n, i) => (
          <div key={n.code || `nuevo-${i}`} className="loyalty-tier">
            <input className="field-input" required maxLength={40} value={n.name} aria-label={t('loyalty.nivel', 'Nivel')} onChange={(e) => setNivel(i, 'name', e.target.value)} />
            {/* El primero siempre arranca en 0: todo miembro tiene un nivel. */}
            <input className="field-input mono" type="number" min="0" step="1" required disabled={i === 0} value={n.minPoints}
              aria-label={t('loyalty.tierFrom', 'Desde (puntos ganados)')} onChange={(e) => setNivel(i, 'minPoints', e.target.value)} />
            <input className="field-input mono" type="number" min="0" max="10" step="0.01" required value={n.multiplier}
              aria-label={t('loyalty.multiplicador', 'Multiplicador')} onChange={(e) => setNivel(i, 'multiplier', e.target.value)} />
            <button type="button" className="icon-btn" disabled={i === 0} aria-label={t('loyalty.removeTier', 'Quitar nivel {{name}}', { name: n.name })}
              onClick={() => set('tiers', f.tiers.filter((_, j) => j !== i))}><Icon name="trash" size={16} /></button>
          </div>
        ))}
        {f.tiers.length < MAX_NIVELES && (
          <Button type="button" variant="ghost" size="sm" icon="plus"
            onClick={() => set('tiers', [...f.tiers, { code: null, name: '', minPoints: '', multiplier: '1' }])}>
            {t('loyalty.addTier', 'Agregar nivel')}
          </Button>
        )}
      </section>

      <div className="wide">
        <Button icon="check" variant="accent" type="submit" disabled={guardando}>{t('common.saveChanges', 'Guardar cambios')}</Button>
      </div>
    </form>
  );
}
