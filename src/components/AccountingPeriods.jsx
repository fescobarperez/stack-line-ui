// Stackline — Períodos contables: verlos, abrirlos, cerrarlos y reabrirlos
//
// Se cierra el abierto más antiguo y se reabre el último cerrado; por eso cada
// fila ofrece como mucho una acción, y la decide el ERP (canClose, canReopen).
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import ClosePeriodDialog from './ClosePeriodDialog.jsx';
import DatePicker from './DatePicker.jsx';
import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';
import { createPeriod, reopenPeriod } from '../api/accounting.js';
import { fechaISO } from '../lib/fechas.js';
import { fechaDia, siguientePeriodo } from '../lib/periods.js';
import { useTourScreen } from '../tours/TourContext.js';

const TONO = { open: 'success', closed: 'neutral' };

export default function AccountingPeriods({ periods, accounts, creating, onCreateEnd, onChanged, pushToast }) {
  const { t } = useTranslation();
  const [cerrando, setCerrando] = useState(null);
  const [reabriendo, setReabriendo] = useState(null);

  /** Quién y cuándo lo cerró o reabrió por última vez. */
  const rastro = (p) => {
    const datos = (cuando, quien) => ({ date: fechaDia(fechaISO(cuando)), user: quien || t('periods.unknownUser', 'usuario desconocido') });
    if (p.status !== 'open') return p.closedAt ? t('periods.closedBy', 'El {{date}} por {{user}}', datos(p.closedAt, p.closedBy)) : null;
    return p.reopenedAt
      ? `${t('periods.reopenedBy', 'Reabierto el {{date}} por {{user}}', datos(p.reopenedAt, p.reopenedBy))}: ${p.reopenReason}` : null;
  };

  // Para el recorrido guiado (tours/accounting.js).
  useTourScreen({
    cerrandoPeriodo: Boolean(cerrando),
    reabriendoPeriodo: Boolean(reabriendo),
    cerrarPeriodo: () => setCerrando(periods.find((p) => p.canClose) ?? null),
    soltarPeriodo: () => setCerrando(null),
  });

  return (
    <>
      <div className="table-wrap" data-tour="acc-periods">
        <table className="data-table tbl-stack">
          <thead>
            <tr>
              <th>{t('accounting.periodCol', 'Período')}</th>
              <th>{t('common.status', 'Estado')}</th>
              <th className="right">{t('accounting.vouchersTitle', 'Comprobantes')}</th>
              <th aria-label={t('common.actions', 'Acciones')} />
            </tr>
          </thead>
          <tbody>
            {periods.length === 0 && (
              <tr><td colSpan={4}><div className="empty">{t('periods.empty', 'Todavía no hay períodos. El del mes se abre solo con el primer movimiento, o ábrelo tú.')}</div></td></tr>
            )}
            {periods.map((p) => (
              <tr key={p.id}>
                <td data-label={t('accounting.periodCol', 'Período')}>
                  <div className="period-cell">
                    <span>{p.name}</span>
                    <span className="body-small">{fechaDia(p.startDate)} – {fechaDia(p.endDate)}</span>
                  </div>
                </td>
                <td data-label={t('common.status', 'Estado')}>
                  <div className="period-cell">
                    <StatusBadge tone={TONO[p.status] ?? 'neutral'}>
                      {p.status === 'open' ? t('accounting.open', 'Abierto') : t('accounting.closed', 'Cerrado')}
                    </StatusBadge>
                    {rastro(p) && <span className="body-small">{rastro(p)}</span>}
                  </div>
                </td>
                <td data-label={t('accounting.vouchersTitle', 'Comprobantes')} className="right num">{p.entries ?? 0}</td>
                <td className="right">
                  {p.canClose && (
                    <Button size="sm" icon="lock" onClick={() => setCerrando(p)}>{t('periods.close', 'Cerrar período')}</Button>
                  )}
                  {p.canReopen && (
                    <Button size="sm" variant="ghost" icon="lock_open" onClick={() => setReabriendo(p)}>{t('periods.reopen', 'Reabrir')}</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating && <NewPeriodDialog periods={periods} onDone={onChanged} onClose={onCreateEnd} pushToast={pushToast} />}
      {cerrando && (
        <ClosePeriodDialog period={cerrando} accounts={accounts} pushToast={pushToast}
          onDone={onChanged} onClose={() => setCerrando(null)} />
      )}
      {reabriendo && (
        <ReopenPeriodDialog period={reabriendo} pushToast={pushToast}
          onDone={onChanged} onClose={() => setReabriendo(null)} />
      )}
    </>
  );
}

// ── Abrir ─────────────────────────────────────────────────────────────────────
// Propone el mes que sigue al último período.
function NewPeriodDialog({ periods, onDone, onClose, pushToast }) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(() => siguientePeriodo(periods, i18n.language));
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const valido = form.name.trim() && form.startDate && form.endDate && form.startDate <= form.endDate;
  const titulo = t('periods.newTitle', 'Abrir período contable');

  const guardar = async (e) => {
    e.preventDefault();
    if (!valido) return;
    setGuardando(true);
    try {
      const p = await createPeriod({ ...form, name: form.name.trim() });
      pushToast?.(t('periods.created', '{{name}} quedó abierto', { name: p.name }), 'success');
      await onDone?.();
      onClose();
    } catch (err) {
      pushToast?.(t('periods.createFailed', 'No se pudo abrir el período: ') + err.message, 'danger');
      setGuardando(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !guardando && onClose()}>
      <form className="modal modal-sm" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={guardar} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{titulo}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>
        <div className="modal-body modal-stack">
          <div className="field-group">
            <label className="field-label" htmlFor="periodo-nombre">{t('common.name', 'Nombre')} *</label>
            <input id="periodo-nombre" className="field-input" value={form.name} onChange={(e) => set('name', e.target.value)} required />
          </div>
          <div className="form-grid">
            <div className="field-group">
              <label className="field-label">{t('accounting.startDate', 'Inicio')} *</label>
              <DatePicker value={form.startDate} onChange={(v) => set('startDate', v)} allowClear={false} aria-label={t('accounting.startDate', 'Inicio')} />
            </div>
            <div className="field-group">
              <label className="field-label">{t('accounting.endDate', 'Fin')} *</label>
              <DatePicker value={form.endDate} min={form.startDate} onChange={(v) => set('endDate', v)} allowClear={false} aria-label={t('accounting.endDate', 'Fin')} />
            </div>
          </div>
          <div className="body-small">
            {t('periods.newHelp', 'El mes en curso se abre solo con su primer movimiento. Abre uno aquí para registrar partidas de un mes que aún no empieza.')}
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose} disabled={guardando}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" icon="check" variant="accent" disabled={!valido || guardando}>{t('periods.create', 'Abrir período')}</Button>
        </div>
      </form>
    </div>
  );
}

// ── Reabrir ───────────────────────────────────────────────────────────────────
function ReopenPeriodDialog({ period, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const valido = motivo.trim().length >= 5;
  const titulo = t('periods.reopenTitle', '¿Reabrir {{name}}?', { name: period.name });

  const reabrir = async (e) => {
    e.preventDefault();
    if (!valido) return;
    setGuardando(true);
    try {
      await reopenPeriod(period.id, motivo.trim());
      pushToast?.(t('periods.reopened', '{{name}} quedó abierto otra vez', { name: period.name }), 'success');
      await onDone?.();
      onClose();
    } catch (err) {
      pushToast?.(t('periods.reopenFailed', 'No se pudo reabrir el período: ') + err.message, 'danger');
      setGuardando(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !guardando && onClose()}>
      <form className="modal modal-sm" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={reabrir} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{titulo}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>
        <div className="modal-body modal-stack">
          <div className="cfg-note warn"><Icon name="alert" size={16} />
            {period.closesYear
              ? t('periods.reopenYearWarning', 'Volverá a admitir movimientos y se deshará la partida del cierre del ejercicio. Si ya presentaste estos números, dejarán de coincidir.')
              : t('periods.reopenWarning', 'Volverá a admitir movimientos con fecha de este período. Si ya presentaste estos números, dejarán de coincidir.')}
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="periodo-motivo">{t('periods.reason', 'Motivo')} *</label>
            <textarea id="periodo-motivo" className="field-input" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)}
              placeholder={t('periods.reasonPlaceholder', 'Por qué se reabre. Queda en la bitácora.')} required />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose} disabled={guardando}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" icon="lock_open" variant="accent" disabled={!valido || guardando}>{t('periods.reopen', 'Reabrir')}</Button>
        </div>
      </form>
    </div>
  );
}
