// Stackline — Cómo se certifica, en la barra superior
//
// Muestra lo que dice el ERP (`felMode` de GET /api/nav/counters), nunca un
// estado supuesto: mientras los documentos no se envíen a la SAT, lo avisa. Sin
// ese dato, o si el plan no incluye FEL, no dice nada.
import React from 'react';
import { useTranslation } from 'react-i18next';
import StatusBadge from './StatusBadge.jsx';

export default function FelModeBadge({ mode, className = '' }) {
  const { t } = useTranslation();
  if (mode !== 'simulado') return null;
  return (
    <StatusBadge tone="warning" className={className}
      title={t('shell.felSimulatedHint', 'Los documentos todavía no se envían a la SAT: la autorización la genera el sistema.')}>
      {t('shell.felSimulated', 'FEL simulado')}
    </StatusBadge>
  );
}
