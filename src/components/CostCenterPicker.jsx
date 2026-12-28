// Stackline — Elegir un centro de costo. Sin el módulo de Contabilidad, sin permiso
// para verlos o sin ninguno creado no se muestra nada: es un dato opcional.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import { useCostCenters } from '../hooks/useMasters.js';
import { moduleEnabled } from '../lib/modules.js';

function Selector({ value, onChange, hint, disabled }) {
  const { t } = useTranslation();
  const { items } = useCostCenters();
  // El que ya tiene siempre se ve, aunque lo hayan desactivado.
  const opciones = items.filter((c) => c.active || String(c.id) === String(value ?? ''));
  if (!opciones.length) return null;
  return (
    <div className="field cost-center">
      <label>{t('accounting.costCenter', 'Centro de costo')} ({t('common.optional', 'opcional')})</label>
      <Autocomplete value={value ?? ''} onChange={(id) => onChange(id ? Number(id) : null)} disabled={disabled}
        options={opciones.map((c) => ({ id: c.id, name: `${c.code} · ${c.name}` }))}
        placeholder={t('accounting.noCostCenter', 'Ninguno')} emptyText={t('common.noMatches', 'Sin coincidencias')}
        aria-label={t('accounting.costCenter', 'Centro de costo')} />
      {hint && <div className="cfg-hint">{hint}</div>}
    </div>
  );
}

/** `onChange` recibe el id, o null al quitarlo. */
export default function CostCenterPicker(props) {
  return moduleEnabled('accounting') ? <Selector {...props} /> : null;
}
