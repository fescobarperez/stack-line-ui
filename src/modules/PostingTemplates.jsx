// Stackline — Partidas automáticas (Contabilidad)
//
// Qué cuentas mueve cada operación que contabiliza sola (venta POS, cobro,
// consumo de proyecto…) y qué plantilla se ejecuta en cada una. Es
// configuración central de la contabilidad, por eso vive en el menú principal
// y no en Mantenimientos. Ver docs/partidas-automaticas/SPEC.md.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import JournalTemplateEditor from '../components/JournalTemplateEditor.jsx';
import PostingRulesTable from '../components/PostingRulesTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { usePostingTemplates } from '../hooks/usePostingTemplates.js';
import { useTourScreen } from '../tours/TourContext.js';

export default function PostingTemplates({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('plantillas');
  // Editor abierto: { template } (null = plantilla nueva).
  const [editor, setEditor] = useState(null);
  const datos = usePostingTemplates(true);

  const asociadas = datos.rules.filter((r) => r.templateId != null && r.active !== false).length;

  const columns = [
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, card: 'title', render: (p) => (
      <div className="cell-stack">
        <span className="nm">{p.name}</span>
        {p.description && <span className="sku">{p.description}</span>}
      </div>
    ) },
    { key: 'useCaseName', header: t('postingTemplates.useCase', 'Caso de uso'), sortable: true, card: 'subtitle' },
    { key: 'lines', header: t('postingTemplates.linesCount', 'Líneas'), align: 'right', hideOnTablet: true,
      sortValue: (p) => p.lines.length, render: (p) => <span className="num">{p.lines.length}</span> },
    { key: 'associatedTo', header: t('postingTemplates.association', 'Asociación'), hideOnTablet: true,
      render: (p) => (p.associatedTo
        ? <span className="badge-m3 info">{t('postingTemplates.associated', 'Asociada')}</span>
        : <span className="muted">—</span>) },
    { key: 'active', header: t('common.status', 'Estado'), card: 'badge', render: (p) => (p.active
      ? <StatusBadge tone="success">{t('postingTemplates.activeBadge', 'Activa')}</StatusBadge>
      : <StatusBadge>{t('postingTemplates.inactiveBadge', 'Inactiva')}</StatusBadge>) },
  ];

  // Para el recorrido guiado (tours/postingtemplates.js).
  useTourScreen({
    busy: Boolean(editor),
    armandoPlantilla: Boolean(editor),
    verPestana: setTab,
    nuevaPlantilla: () => setEditor({ template: null }),
    cerrarPlantilla: () => setEditor(null),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('postingTemplates.title', 'Partidas automáticas')}</h1>
          <div className="page-subtitle">
            {t('postingTemplates.subtitle', 'Qué cuentas mueve cada operación que contabiliza sola y qué plantilla se ejecuta en cada una')}
          </div>
        </div>
        {tab === 'plantillas' && (
          <div className="page-head-actions">
            <Button icon="plus" variant="accent" disabled={datos.useCases.length === 0}
              onClick={() => setEditor({ template: null })} data-tour="pt-new">
              {t('postingTemplates.new', 'Nueva plantilla')}
            </Button>
          </div>
        )}
      </div>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'plantillas'}
          className={`tab ${tab === 'plantillas' ? 'active' : ''}`} onClick={() => setTab('plantillas')}>
          {t('postingTemplates.tabTemplates', 'Plantillas de partidas')} <span className="count">{datos.templates.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'asociacion'}
          className={`tab ${tab === 'asociacion' ? 'active' : ''}`} onClick={() => setTab('asociacion')}>
          {t('postingTemplates.tabRules', 'Asociación con casos de uso')}
          {datos.rules.length > 0 && <span className="count">{asociadas}/{datos.rules.length}</span>}
        </button>
        <SlideIndicator />
      </div>

      {datos.error && <div className="cfg-note warn" style={{ marginBottom: 12 }}>{datos.error}</div>}

      {tab === 'plantillas' && (
        <>
          <div data-tour="pt-list">
            <DataTable
              rowKey={(p) => p.id}
              columns={columns}
              rows={datos.templates}
              loading={datos.loading && datos.templates.length === 0}
              density="compact"
              pageSize={12}
              onEdit={(p) => setEditor({ template: p })}
              onRefresh={datos.reload}
              emptyIcon="receipt"
              empty={t('postingTemplates.empty', 'Sin plantillas de partidas')}
            />
          </div>
          <div className="cfg-hint" style={{ marginTop: 12 }}>
            {t('postingTemplates.maintHint', 'Una plantilla dice qué cuentas mueve una partida automática, en qué lado y con qué monto de la operación (total, base, IVA…). Se ejecuta sola en el caso de uso donde la asocies. Una plantilla asociada no se borra; una que ya generó partidas se desactiva en vez de borrarse.')}
          </div>
        </>
      )}

      {tab === 'asociacion' && (
        <>
          <div data-tour="pt-rules">
            <PostingRulesTable
              rules={datos.rules}
              templates={datos.templates}
              pushToast={pushToast}
              onChanged={datos.reload}
              onRefresh={datos.reload}
            />
          </div>
          <div className="cfg-hint" style={{ marginTop: 12 }}>
            {t('postingRules.maintHint', 'Cada operación del sistema que contabiliza sola usa la plantilla que le asocies aquí. Si un caso de uso no tiene plantilla activa, la operación se bloquea con un aviso, para que ninguna venta quede sin su partida.')}
          </div>
        </>
      )}

      {editor && (
        <JournalTemplateEditor
          template={editor.template}
          useCases={datos.useCases}
          accounts={datos.accounts}
          pushToast={pushToast}
          onClose={() => setEditor(null)}
          onSaved={() => { setEditor(null); datos.reload(); }}
          onDeleted={() => { setEditor(null); datos.reload(); }}
        />
      )}
    </div>
  );
}
