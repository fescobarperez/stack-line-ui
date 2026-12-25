// Stackline — Flag FEL de una venta
//
// El mismo en Facturación y en los tickets recientes del Dashboard. `row` trae
// `felState` (ver estadoFel en src/lib/billing.js) y, si lo hay, su DTE en `fel`.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { textoFel } from '../lib/billing.js';

/** El flag FEL de una venta: certificada, anulada o sin DTE. */
export default function FelFlag({ row }) {
  const { t } = useTranslation();
  const texto = textoFel(row, t);
  if (row.felState === 'certified') {
    return <span className="badge-m3 success" title={t('billing.fel.certifiedHint', 'Tiene DTE certificado')}>
      <Icon name="shield" size={10} />{texto}
    </span>;
  }
  if (row.felState === 'annulled') {
    return <span className="badge-m3 danger" title={t('billing.fel.annulledHint', 'DTE anulado')}>
      <Icon name="x" size={10} />{texto}
    </span>;
  }
  if (row.felState === 'other') {
    return <span className="badge-m3 danger" title={texto}><Icon name="alert" size={10} />{texto}</span>;
  }
  return <span className="badge-m3 neutral" title={t('billing.fel.noneHint', 'Sin DTE certificado ante la SAT')}>
    <Icon name="alert" size={10} />{texto}
  </span>;
}
