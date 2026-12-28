// Mantenimientos → Impuestos & SAT: lo que la empresa tiene guardado en
// Configuración, para consultarlo. Se cambia allá: aquí no se escribe nada.
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import { listSettings } from '../api/wave2.js';
import { getCompany } from '../api/org.js';
import { nombreDelRegimen } from '../lib/regimen.js';

export default function TaxSummary() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(false);

  const cargar = useCallback(async () => {
    setError(false);
    try {
      const [ajustes, empresa] = await Promise.all([listSettings(), getCompany().catch(() => null)]);
      const de = Object.fromEntries((ajustes || []).map((s) => [s.settingKey, String(s.settingValue ?? '').trim()]));
      setDatos({
        razon: de['company.legal_name'] || empresa?.name || '',
        nit: de['company.nit'] || empresa?.nit || '',
        regimen: nombreDelRegimen(de['tax.regime']),
        categoria: de['fel.sat_category'] || '',
        // Sin guardar, el ERP cobra el 12 % (TaxService).
        iva: de['tax.iva_rate'] || '12',
      });
    } catch { setError(true); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  if (error) return (
    <div className="cfg-note" role="alert">
      <span>{t('maintenance.taxesLoadFailed', 'No se pudieron leer los datos fiscales.')}</span>
      <Button size="sm" onClick={cargar}>{t('common.retry', 'Reintentar')}</Button>
    </div>
  );
  if (!datos) return <div className="empty">{t('common.loading', 'Cargando...')}</div>;

  const dato = (rotulo, valor) => (
    <><dt>{rotulo}</dt><dd>{valor || <span className="muted">{t('maintenance.notSet', 'Sin configurar')}</span>}</dd></>
  );
  return (
    <div className="card tax-summary">
      <div className="card-head">
        <h3>{t('maintenance.taxpayerData', 'Datos fiscales del contribuyente')}</h3>
        <Button size="sm" icon="settings" onClick={() => navigate('/config')}>{t('maintenance.changeInConfig', 'Cambiar en Configuración')}</Button>
      </div>
      <dl className="card-body">
        {dato(t('maintenance.legalName', 'Razón social'), datos.razon)}
        {dato('NIT', datos.nit)}
        {dato(t('maintenance.regime', 'Régimen'), datos.regimen)}
        {dato(t('maintenance.satCategory', 'Categoría SAT'), datos.categoria)}
        {dato(t('maintenance.ivaRate', 'IVA de las ventas'), `${datos.iva} %`)}
      </dl>
    </div>
  );
}
