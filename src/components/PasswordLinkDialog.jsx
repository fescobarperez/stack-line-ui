// Restablecer la contraseña de un usuario: genera un enlace de un solo uso para
// que él mismo escriba la nueva. Nadie más la conoce, y sirve aunque la empresa
// no tenga configurado el correo. El enlace se muestra una sola vez.
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import { createPasswordLink } from '../api/security.js';

export default function PasswordLinkDialog({ user, onClose, pushToast }) {
  const { t } = useTranslation();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = useRef(null);

  const generar = async () => {
    setBusy(true);
    try {
      setLink(await createPasswordLink(user.id));
    } catch (err) {
      pushToast(t('users.passwordLink.error', 'No se pudo generar el enlace:') + ' ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      pushToast(t('users.passwordLink.copied', 'Enlace copiado'), 'success');
    } catch {
      // Sin permiso para el portapapeles: queda seleccionado para copiarlo a mano.
      field.current?.select();
      pushToast(t('users.passwordLink.copyManually', 'No se pudo copiar solo. El enlace quedó seleccionado: cópialo a mano.'), 'danger');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 460 }} role="dialog" aria-modal="true"
        aria-label={t('users.resetPassword', 'Restablecer contraseña')} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('users.resetPassword', 'Restablecer contraseña')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!link ? (
            <>
              <div>{t('users.passwordLink.what', 'Se genera un enlace para que {{name}} escriba una contraseña nueva. Tú se lo entregas.', { name: user.name })}</div>
              <div className="muted body-small">{t('users.passwordLink.rules', 'Vence en 24 horas y sirve una sola vez. La contraseña actual sigue funcionando hasta que la cambie.')}</div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="enlace-clave">{t('users.passwordLink.link', 'Enlace para {{name}}', { name: user.name })}</label>
                <input id="enlace-clave" ref={field} readOnly value={link.url} onFocus={(e) => e.target.select()} />
              </div>
              <div className="muted body-small">{t('users.passwordLink.once', 'Cópialo ahora: no se vuelve a mostrar. Entrégalo solo a esa persona, porque quien lo abra podrá cambiar la contraseña.')}</div>
            </>
          )}
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{link ? t('common.close', 'Cerrar') : t('common.cancel', 'Cancelar')}</Button>
          {link
            ? <Button type="button" icon="copy" variant="accent" onClick={copiar}>{t('users.passwordLink.copy', 'Copiar enlace')}</Button>
            : <Button type="button" icon="lock" variant="accent" onClick={generar} disabled={busy}>{t('users.passwordLink.generate', 'Generar enlace')}</Button>}
        </div>
      </div>
    </div>
  );
}
