// Stackline — Flag FEL de una venta
//
// El mismo en Facturación y en los tickets recientes del Dashboard. `row` trae
// `felState` (ver estadoFel en src/lib/billing.js) y, si lo hay, su DTE en `fel`.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { textoFel } from '../lib/billing.js';

/** El flag FEL de una venta: certificada, en proceso, rechazada, anulada o sin DTE. */
export default function FelFlag({ row }) {
  const { t } = useTranslation();
  const texto = textoFel(row, t);
  if (row.simulada && ['certified', 'annulled'].includes(row.felState)) {
    return <span className="badge-m3 neutral" title={t('billing.fel.simulatedHint', 'Se emitió antes de activar la certificación: la SAT no la conoce.')}>
      <Icon name="shield" size={10} />{texto}
    </span>;
  }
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
  if (row.felState === 'pending') {
    return <span className="badge-m3 warning" title={t('billing.fel.pendingHint', 'La SAT todavía no contesta: se reintenta sola')}>
      <Icon name="clock" size={10} />{texto}
    </span>;
  }
  if (row.felState === 'rejected') {
    return <span className="badge-m3 danger" title={row.fel?.lastError || texto}><Icon name="alert" size={10} />{texto}</span>;
  }
  if (row.felState === 'discarded') {
    return <span className="badge-m3 neutral" title={t('billing.fel.discardedText', 'La venta se anuló antes de certificarla: no hubo factura.')}>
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
