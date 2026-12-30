// Stackline — Cómo se certifica, en la barra superior
//
// Muestra lo que dice el ERP (`felMode` de GET /api/nav/counters), nunca un
// estado supuesto: mientras las facturas no valgan ante la SAT, lo avisa. Sin ese
// dato, si ya valen o si el plan no incluye FEL, no dice nada.
import React from 'react';
import { useTranslation } from 'react-i18next';
import StatusBadge from './StatusBadge.jsx';

export default function FelModeBadge({ mode, className = '' }) {
  const { t } = useTranslation();
  if (mode === 'pruebas') {
    return (
      <StatusBadge tone="warning" className={className}
        title={t('shell.felTestHint', 'Las facturas se certifican en el ambiente de pruebas: no tienen validez fiscal.')}>
        {t('shell.felTest', 'FEL de pruebas')}
      </StatusBadge>
    );
  }
  if (mode !== 'simulado') return null;
  return (
    <StatusBadge tone="warning" className={className}
      title={t('shell.felSimulatedHint', 'Los documentos todavía no se envían a la SAT: la autorización la genera el sistema.')}>
      {t('shell.felSimulated', 'FEL simulado')}
    </StatusBadge>
  );
}
