// Stackline — Eliminar o suspender una cuenta contable
//
// Primero pregunta al ERP dónde se usa la cuenta. Si algo lo impide, dice qué
// en vez de dejar intentarlo; si se puede, pide confirmar. Una cuenta con
// historia no se elimina: para esa se ofrece suspenderla.
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import { deleteAccount, getAccountUsage, suspendAccount } from '../api/accounting.js';
import { textoUso, usosDe, usosQueDependen } from '../lib/accountUsage.js';

export default function AccountStatusDialog({ account, action, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [accion, setAccion] = useState(action);      // 'delete' | 'suspend'
  const [uso, setUso] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const revisar = useCallback(async () => {
    setError(null);
    try {
      const u = await getAccountUsage(account.id);
      setUso({ ...u, items: usosDe(u) });
    } catch (err) { setError(err.message); }
  }, [account.id]);
  useEffect(() => { revisar(); }, [revisar]);
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onClose]);

  const eliminar = accion === 'delete';
  const nombre = { code: account.code, name: account.name };
  const puede = uso && (eliminar ? uso.canDelete : uso.canSuspend);
  // Para suspender solo estorba lo que usaría la cuenta en la siguiente partida.
  const motivos = !uso || puede ? [] : eliminar ? uso.items : usosQueDependen(uso.items);
  const ofreceSuspender = eliminar && uso && !uso.canDelete && uso.canSuspend && account.active !== false;

  const confirmar = async (cual) => {
    setGuardando(true);
    try {
      await (cual === 'delete' ? deleteAccount(account.id) : suspendAccount(account.id));
      pushToast?.(cual === 'delete'
        ? t('accounting.accountDeleted', 'Cuenta {{code}} eliminada', nombre)
        : t('accounting.accountSuspended', 'Cuenta {{code}} suspendida', nombre), 'success');
      await onDone?.();
      onClose();
    } catch (err) {
      pushToast?.((cual === 'delete'
        ? t('accounting.accountDeleteFailed', 'No se pudo eliminar la cuenta: ')
        : t('accounting.accountSuspendFailed', 'No se pudo suspender la cuenta: ')) + err.message, 'danger');
      setGuardando(false);
      revisar();   // Algo cambió desde que se abrió: se vuelve a mirar dónde se usa.
    }
  };

  let titulo;
  if (uso && !puede) {
    titulo = eliminar
      ? t('accounting.cannotDeleteTitle', 'No se puede eliminar {{code}} · {{name}}', nombre)
      : t('accounting.cannotSuspendTitle', 'No se puede suspender {{code}} · {{name}}', nombre);
  } else {
    titulo = eliminar
      ? t('accounting.deleteTitle', '¿Eliminar {{code}} · {{name}}?', nombre)
      : t('accounting.suspendTitle', '¿Suspender {{code}} · {{name}}?', nombre);
  }

  return (
    <div className="confirm-overlay" onClick={onClose}>
      <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="confirm-head">
          <div className={`confirm-icon${eliminar ? ' danger' : ''}`}><Icon name={eliminar ? 'trash' : 'pause_circle'} size={24} /></div>
          <h3 className="confirm-title">{titulo}</h3>
        </div>
        <div className="confirm-message">
          {error && <div role="alert">{t('accounting.usage.failed', 'No se pudo revisar dónde se usa la cuenta: ')}{error}</div>}
          {!error && !uso && t('accounting.usage.checking', 'Revisando dónde se usa…')}
          {uso && puede && (eliminar
            ? t('accounting.deleteMessage', 'Nada la usa. Se borra del plan de cuentas y no se puede deshacer.')
            : t('accounting.suspendMessage', 'Ya no se podrá usar en partidas nuevas. Conserva sus movimientos, sigue en los reportes y la puedes habilitar cuando quieras.'))}
          {motivos.length > 0 && (
            <>
              {eliminar
                ? t('accounting.inUse', 'Está en uso:')
                : t('accounting.wouldStop', 'Estas operaciones o cuentas todavía dependen de ella. Cámbialas primero:')}
              <ul className="confirm-list">{motivos.map((m) => <li key={m.kind}>{textoUso(t, m)}</li>)}</ul>
              {ofreceSuspender && t('accounting.suspendInstead', 'Puedes suspenderla: conserva su historia y deja de usarse en partidas nuevas.')}
            </>
          )}
        </div>
        <div className="confirm-actions">
          <Button variant="ghost" onClick={onClose} disabled={guardando}>
            {uso && !puede ? t('common.close', 'Cerrar') : t('common.cancel', 'Cancelar')}
          </Button>
          {error && <Button variant="accent" onClick={revisar}>{t('accounting.usage.retry', 'Reintentar')}</Button>}
          {ofreceSuspender && (
            <Button variant="accent" onClick={() => { setAccion('suspend'); confirmar('suspend'); }} disabled={guardando}>
              {t('accounting.suspend', 'Suspender')}
            </Button>
          )}
          {!error && (!uso || puede) && (
            <Button variant={eliminar ? 'error' : 'accent'} onClick={() => confirmar(accion)} disabled={!uso || guardando}>
              {eliminar ? t('common.delete', 'Eliminar') : t('accounting.suspend', 'Suspender')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
