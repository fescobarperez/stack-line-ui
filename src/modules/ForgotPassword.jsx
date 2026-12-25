// ¿Olvidaste tu contraseña? El ERP manda un enlace de un solo uso con el correo
// de la empresa; el enlace abre /activar. La respuesta no dice si ese correo
// tiene cuenta, y si la empresa no tiene correo configurado lo explica: ahí el
// enlace lo genera un administrador en Usuarios.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import { CompanyCodeField, EmailField } from '../components/LoginFields.jsx';
import { requestPasswordReset } from '../api/auth.js';
import { emailError } from '../lib/loginRules.js';

export default function ForgotPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Lo que ya se había escrito en el login.
  const { state } = useLocation();
  const [form, setForm] = useState({ companyCode: state?.companyCode || '', email: state?.email || '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: '', form: '' }));
  };
  const toLogin = () => navigate('/login', { replace: true, state: form });

  const enviar = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.companyCode.trim()) errs.companyCode = t('login.errors.companyRequired', 'Ingresa el código de tu empresa');
    const email = emailError(form.email, t);
    if (email) errs.email = email;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      setResult(await requestPasswordReset(form));
    } catch (err) {
      setErrors(err.status === 404
        ? { companyCode: t('login.errors.companyNotFound', 'Código de empresa no encontrado') }
        : { form: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-root activate-root">
      <div className="login-form-panel">
        <div className="login-card">
          <div className="login-logo activate-logo">
            <Logo size={36} />
            <div className="login-logo-name">Stackline</div>
          </div>

          <div className="login-card-head">
            <h1 className="login-title">{result?.byEmail
              ? t('forgot.sentTitle', 'Revisa tu correo')
              : t('forgot.title', 'Recupera tu contraseña')}</h1>
            {!result && (
              <p className="login-desc">{t('forgot.desc', 'Te enviaremos un enlace para crear una contraseña nueva.')}</p>
            )}
          </div>

          {!result && (
            <form className="login-form" onSubmit={enviar} noValidate>
              <CompanyCodeField value={form.companyCode} onChange={(v) => set('companyCode', v)} error={errors.companyCode} autoFocus={!form.companyCode} />
              <EmailField value={form.email} onChange={(v) => set('email', v)} error={errors.email} />
              {errors.form && <div className="login-alert" role="alert">{errors.form}</div>}
              <button type="submit" className="login-submit" disabled={busy}>
                {busy
                  ? <><span className="login-spinner" />{t('forgot.sending', 'Enviando…')}</>
                  : t('forgot.submit', 'Enviar enlace')}
              </button>
            </form>
          )}

          {result?.byEmail && (
            <div className="login-result">
              <div className="login-notice" role="status">
                {t('forgot.sent', 'Si {{email}} tiene una cuenta, le enviamos un enlace. Vence en una hora y sirve una sola vez.', { email: form.email.trim() })}
              </div>
              <p className="login-desc">{t('forgot.notArrived', '¿No llega? Revisa el correo no deseado o pide a un administrador de tu empresa que te genere un enlace en Usuarios.')}</p>
            </div>
          )}

          {result && !result.byEmail && (
            <div className="login-result">
              <div className="login-warning" role="status">
                {t('forgot.noEmail', 'Tu empresa no tiene configurado el envío de correos. Pide a un administrador de tu empresa que te genere un enlace en Usuarios.')}
              </div>
            </div>
          )}

          <button type="button" className={result ? 'login-submit' : 'login-forgot login-back'} onClick={toLogin}>
            {t('forgot.back', 'Volver al inicio de sesión')}
          </button>
        </div>
      </div>
    </div>
  );
}
