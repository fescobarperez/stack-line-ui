// Stackline — Revertir una partida hecha a mano: el ERP registra la contraria con
// fecha de hoy y deja anulada la original. Ninguna se borra.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Icon from './Icon.jsx';

/** `onConfirm` recibe el motivo, o null, y se espera a que termine. */
export default function ReverseEntryDialog({ entry, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);

  const revertir = async (e) => {
    e.preventDefault();
    setGuardando(true);
    try { await onConfirm(motivo.trim() || null); } finally { setGuardando(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 440 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('accounting.reverseTitle', '¿Revertir el comprobante #{{id}}?', { id: entry.id })}</h3>
          <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={revertir}>
          <div className="modal-body">
            <p className="body-medium period-intro">{t('accounting.reverseText', 'Se registra la misma partida al revés, con fecha de hoy, y «{{concepto}}» queda anulada. Las dos siguen en tus libros y no se puede deshacer.', { concepto: entry.description })}</p>
            <div className="field">
              <label htmlFor="revertir-motivo">{t('accounting.reverseReason', 'Motivo')} ({t('common.optional', 'opcional')})</label>
              <input id="revertir-motivo" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button variant="error" type="submit" disabled={guardando}>{t('accounting.reverse', 'Revertir')}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
