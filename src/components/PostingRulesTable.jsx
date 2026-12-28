// Stackline — Asociación de plantillas con casos de uso (Contabilidad → Partidas automáticas)
//
// Una fila por caso de uso del sistema (venta POS, cobro, consumo de proyecto…)
// con la plantilla que se ejecuta sola en ese punto. Sin plantilla asociada y
// activa, la operación se bloquea: por eso los casos sin plantilla se marcan.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Switch from './Switch.jsx';
import DataTable from './DataTable.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import StatusBadge from './StatusBadge.jsx';
import { putPostingRule } from '../api/accounting.js';
import { useTourScreen } from '../tours/TourContext.js';

export default function PostingRulesTable({ rules, templates, pushToast, onChanged, onRefresh }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [guardando, setGuardando] = useState(null);

  const guardar = async (rule, patch) => {
    const body = {
      templateId: patch.templateId ?? rule.templateId,
      active: patch.active ?? (rule.active ?? true),
    };
    if (body.templateId == null) return;
    if (body.active === false) {
      const ok = await confirm({
        title: t('postingRules.deactivateTitle', '¿Desactivar la asociación?'),
        message: t('postingRules.deactivateMessage',
          'Sin una plantilla activa, «{{useCase}}» se bloquea: no se podrá registrar hasta volver a activarla.',
          { useCase: rule.useCaseName }),
        confirmLabel: t('postingRules.deactivate', 'Desactivar'),
        danger: true,
      });
      if (!ok) return;
    }
    setGuardando(rule.useCase);
    try {
      await putPostingRule(rule.useCase, body);
      pushToast?.(t('postingRules.saved', 'Asociación guardada'), 'success');
      await onChanged?.();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setGuardando(null);
    }
  };

  useTourScreen({
    /** Pone en su operación una plantilla que todavía no se usa. */
    asociarPlantilla: () => {
      const libre = templates.find((p) => rules.some((r) => r.useCase === p.useCase && r.templateId !== p.id));
      if (libre) guardar(rules.find((r) => r.useCase === libre.useCase), { templateId: libre.id, active: true });
    },
  });

  const columns = [
    {
      key: 'useCaseName', header: t('postingRules.useCase', 'Caso de uso'), card: 'title',
      render: (r) => (
        <div className="cell-stack">
          <span className="nm">{r.useCaseName}</span>
          <span className="sku">{r.group}</span>
        </div>
      ),
    },
    {
      key: 'templateId', header: t('postingRules.template', 'Plantilla'), card: 'subtitle',
      render: (r) => {
        const opciones = templates
          .filter((tpl) => tpl.useCase === r.useCase && (tpl.active || tpl.id === r.templateId))
          .map((tpl) => ({ id: tpl.id, name: tpl.name }));
        if (opciones.length === 0) {
          return <span className="muted">{t('postingRules.noTemplates', 'Crea una plantilla para este caso')}</span>;
        }
        return (
          <div className="pt-rule-template">
            <Autocomplete
              value={r.templateId ?? ''}
              onChange={(id) => id != null && id !== '' && Number(id) !== r.templateId
                && guardar(r, { templateId: Number(id) })}
              options={opciones}
              allowClear={false}
              disabled={guardando === r.useCase}
              placeholder={t('postingRules.choose', 'Elegir plantilla…')}
              emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('postingRules.templateFor', 'Plantilla para {{useCase}}', { useCase: r.useCaseName })}
            />
          </div>
        );
      },
    },
    {
      key: 'active', header: t('postingRules.status', 'Estado'), card: 'badge',
      render: (r) => {
        if (r.templateId == null) {
          return <StatusBadge tone="danger">{t('postingRules.missing', 'Sin plantilla · se bloquea')}</StatusBadge>;
        }
        if (r.active === false) {
          return <StatusBadge tone="danger">{t('postingRules.inactive', 'Desactivada · se bloquea')}</StatusBadge>;
        }
        return <StatusBadge tone="success">{t('postingRules.activeBadge', 'Activa')}</StatusBadge>;
      },
    },
    {
      key: 'toggle', header: t('postingRules.activeColumn', 'Activa'), align: 'center',
      render: (r) => (
        <Switch className="sm"
          checked={r.templateId != null && r.active !== false}
          disabled={r.templateId == null || guardando === r.useCase}
          aria-label={t('postingRules.toggle', 'Activar la asociación de {{useCase}}', { useCase: r.useCaseName })}
          onChange={(v) => guardar(r, { active: v })}
        />
      ),
    },
  ];

  return (
    <DataTable
      rowKey={(r) => r.useCase}
      columns={columns}
      rows={rules}
      density="compact"
      pageSize={50}
      onRefresh={onRefresh}
      emptyIcon="receipt"
      empty={t('postingRules.empty', 'Sin casos de uso')}
    />
  );
}
