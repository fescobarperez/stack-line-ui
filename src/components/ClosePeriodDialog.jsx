// Stackline — Cerrar un período contable
//
// Antes de cerrar enseña qué revisó el ERP: lo que no deja cerrar, lo que queda
// pendiente y se puede aceptar, y el resultado. En el último mes del año
// también dice a qué cuenta de capital se va la utilidad o la pérdida.
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { closePeriod, getPeriodClosing, setResultAccount } from '../api/accounting.js';
import { textoRevision } from '../lib/periods.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `${Number(v) < 0 ? '−' : ''}Q ${Math.abs(Number(v || 0)).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ICONO = { ok: 'check_circle', warning: 'alert', blocking: 'block' };
const ORDEN = { blocking: 0, warning: 1, ok: 2 };

export default function ClosePeriodDialog({ period, accounts = [], onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [revision, setRevision] = useState(null);
  const [error, setError] = useState(null);
  const [acepta, setAcepta] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const revisar = useCallback(async () => {
    setError(null);
    try { setRevision(await getPeriodClosing(period.id)); }
    catch (err) { setError(err.message); }
  }, [period.id]);
  useEffect(() => { revisar(); }, [revisar]);
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onClose]);

  const cerrar = async () => {
    setGuardando(true);
    try {
      await closePeriod(period.id, acepta);
      pushToast?.(t('periods.closed', '{{name}} quedó cerrado', { name: period.name }), 'success');
      await onDone?.();
      onClose();
    } catch (err) {
      pushToast?.(t('periods.closeFailed', 'No se pudo cerrar el período: ') + err.message, 'danger');
      setGuardando(false);
      revisar();   // Algo cambió desde que se abrió: se vuelve a revisar.
    }
  };

  const elegirCuenta = async (id) => {
    if (!id) return;
    try {
      await setResultAccount(Number(id));
      await revisar();
    } catch (err) {
      pushToast?.(t('periods.accountFailed', 'No se pudo guardar la cuenta: ') + err.message, 'danger');
    }
  };

  const titulo = t('periods.closeTitle', 'Cerrar {{name}}', { name: period.name });
  const revisiones = [...(revision?.checks ?? [])].sort((a, b) => ORDEN[a.level] - ORDEN[b.level]);
  const anio = revision?.yearClose;
  const cuentas = accounts.filter((a) => a.code?.startsWith('3') && a.allowsEntries && a.active !== false);
  const listo = revision && !revision.blocked && (!revision.needsConfirmation || acepta);

  useTourScreen({ confirmarCierre: () => { if (listo && !guardando) cerrar(); } });

  return (
    <div className="modal-overlay" onClick={() => !guardando && onClose()}>
      <div className="modal modal-md" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{titulo}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>

        <div className="modal-body modal-stack">
          {error && <div className="cfg-note warn" role="alert"><Icon name="alert" size={16} />{t('periods.reviewFailed', 'No se pudo revisar el período: ')}{error}</div>}
          {!error && !revision && <div className="empty">{t('periods.reviewing', 'Revisando el período…')}</div>}

          {revision && (
            <>
              <p className="body-medium period-intro">
                {t('periods.closeIntro', 'Al cerrarlo, nadie podrá registrar movimientos con fecha de este período ni de uno anterior. Si hace falta, se puede reabrir.')}
              </p>

              <ul className="period-checks" data-tour="per-review">
                {revisiones.map((c) => {
                  const texto = textoRevision(t, c);
                  return (
                    <li key={c.code} className={`period-check ${c.level}`}>
                      <Icon name={ICONO[c.level]} size={20} />
                      <div>
                        <div>{c.level === 'ok' ? texto.ok : texto.falta}</div>
                        {c.level !== 'ok' && texto.ayuda && <div className="body-small">{texto.ayuda}</div>}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <dl className="period-result" data-tour="per-result">
                <div><dt>{t('periods.income', 'Ingresos')}</dt><dd className="num">{Q(revision.income)}</dd></div>
                <div><dt>{t('periods.expenses', 'Costos y gastos')}</dt><dd className="num">{Q(revision.expenses)}</dd></div>
                <div className="total">
                  <dt>{Number(revision.result) < 0 ? t('periods.loss', 'Pérdida del período') : t('periods.profit', 'Utilidad del período')}</dt>
                  <dd className="num">{Q(revision.result)}</dd>
                </div>
              </dl>

              {anio && (
                <section className="period-year" aria-label={t('periods.yearClose', 'Cierre del ejercicio {{year}}', { year: anio.year })}>
                  <h4>{t('periods.yearClose', 'Cierre del ejercicio {{year}}', { year: anio.year })}</h4>
                  <p className="body-medium">
                    {Number(anio.result) < 0
                      ? t('periods.yearLoss', 'Es el último período del año. Una partida dejará en cero los ingresos, costos y gastos, y cargará la pérdida de {{amount}} a la cuenta de capital.', { amount: Q(-anio.result) })
                      : t('periods.yearProfit', 'Es el último período del año. Una partida dejará en cero los ingresos, costos y gastos, y llevará la utilidad de {{amount}} a la cuenta de capital.', { amount: Q(anio.result) })}
                  </p>
                  <div className="field-group">
                    <label className="field-label">{t('periods.resultAccount', 'Cuenta que recibe el resultado')}</label>
                    <Autocomplete value={anio.accountId ?? ''} onChange={elegirCuenta} allowClear={false}
                      options={cuentas.map((a) => ({ id: a.id, name: `${a.code} · ${a.name}` }))}
                      placeholder={t('accounting.selectAccount', '— Seleccionar cuenta —')}
                      emptyText={t('periods.noEquityAccounts', 'No hay cuentas de capital de detalle: créala en Plan de cuentas (clase 3)')}
                      aria-label={t('periods.resultAccount', 'Cuenta que recibe el resultado')} />
                  </div>
                </section>
              )}

              {revision.needsConfirmation && !revision.blocked && (
                <label className="period-accept">
                  <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
                  {t('periods.acceptPending', 'Ya revisé los pendientes y quiero cerrar así. Quedará anotado en la bitácora.')}
                </label>
              )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose} disabled={guardando}>
            {revision?.blocked ? t('common.back', 'Regresar') : t('common.cancel', 'Cancelar')}
          </Button>
          {error
            ? <Button variant="accent" onClick={revisar}>{t('accounting.usage.retry', 'Reintentar')}</Button>
            : !revision?.blocked && (
              <Button icon="lock" variant="accent" onClick={cerrar} disabled={!listo || guardando} data-tour="per-close">
                {guardando ? t('periods.closing', 'Cerrando…') : t('periods.close', 'Cerrar período')}
              </Button>
            )}
        </div>
      </div>
    </div>
  );
}
