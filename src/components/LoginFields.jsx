// Los dos campos que comparten el login y la recuperación de contraseña.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useCompanyLookup } from '../hooks/useCompanyLookup.js';

/**
 * El código de empresa. Al escribirlo aparece la empresa: confirma que se tecleó
 * bien y en qué ambiente se está, antes de mandar nada.
 */
export function CompanyCodeField({ value, onChange, error, autoFocus = false }) {
  const { t } = useTranslation();
  const { company, notFound } = useCompanyLookup(value);
  return (
    <div className={`login-field ${error ? 'has-error' : ''}`}>
      <label htmlFor="companyCode" className="login-label">
        {t('login.companyCode')}
      </label>
      <div className="login-input-wrap">
        <span className="login-input-icon">
          <BuildingIcon />
        </span>
        <input
          autoFocus={autoFocus}
          id="companyCode"
          type="text"
          className="login-input mono-input"
          placeholder={t('login.companyCodePlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="organization"
          spellCheck={false}
        />
      </div>
      {error && (
        <span className="login-error">{error}</span>
      )}
      {company && !error && (
        <div className="login-company-preview" role="status">
          <span className="login-company-dot" />
          <span className="login-company-name">{company.name}</span>
          {/* En producción el servidor no manda ambiente y no se muestra nada. */}
          {company.environment && <span className="login-tier-badge">{company.environment}</span>}
        </div>
      )}
      {notFound && !error && (
        <span className="login-error" role="status">{t('login.errors.companyNotFound', 'Código de empresa no encontrado')}</span>
      )}
    </div>
  );
}

export function EmailField({ value, onChange, error }) {
  const { t } = useTranslation();
  return (
    <div className={`login-field ${error ? 'has-error' : ''}`}>
      <label htmlFor="email" className="login-label">
        {t('login.email')}
      </label>
      <div className="login-input-wrap">
        <span className="login-input-icon">
          <MailIcon />
        </span>
        <input
          id="email"
          type="email"
          className="login-input"
          placeholder={t('login.emailPlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="email"
        />
      </div>
      {error && (
        <span className="login-error">{error}</span>
      )}
    </div>
  );
}

function BuildingIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="3" width="12" height="12" rx="1"/>
      <path d="M6 15V9h4v6M1 7h14"/>
      <path d="M5 3V2M8 3V2M11 3V2"/>
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="1" y="3" width="14" height="10" rx="1.5"/>
      <path d="M1 4l7 5 7-5"/>
    </svg>
  );
}
