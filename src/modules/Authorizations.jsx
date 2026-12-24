// Stackline — Portal de autorizaciones
//
// La otra mitad del motor: lo que no se resuelve con credencial en sitio
// (POS) queda aquí para que un superior lo apruebe o rechace, y lo ya resuelto
// se consulta con su motivo, venga de la bandeja o del sitio. La tabla es
// genérica a propósito: qué significa cada solicitud lo sabe
// lib/autorizaciones.js, y el detalle vive en AuthorizationDrawer.
import React, { useCallback, useState } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import StatCard from '../components/StatCard.jsx';
import AuthorizationDrawer from '../components/AuthorizationDrawer.jsx';
import { sessionUser } from '../api/auth.js';
import { usePendingAuthorizations } from '../hooks/useOperations.js';
import { useAuthorizationHistory } from '../hooks/useAuthorizationHistory.js';
import { cuerpoDeSolicitud, decisionDe, fechaHora, valorDeSolicitud } from '../lib/autorizaciones.js';
import { useTranslation } from 'react-i18next';

/** Qué se autoriza: la operación, de dónde viene y el primer dato que la identifica. */
function Operacion({ request }) {
  const { t } = useTranslation();
  const c = cuerpoDeSolicitud(request, t);
  const pista = c.campos[0]?.value;
  return (
    <span className="authz-type">
      <span className="authz-type-name">
        {c.titulo}
        {c.deTino && <span className="badge-m3 info">{t('authz.viaTino', 'Vía TINO')}</span>}
      </span>
      {pista && <span className="body-small muted">{String(pista)}</span>}
    </span>
  );
}

export default function Authorizations({ pushToast }) {
  const { t } = useTranslation();
  const pendientes = usePendingAuthorizations();
  const aprobadas = useAuthorizationHistory('approved');
  const rechazadas = useAuthorizationHistory('rejected');
  // Sin nivel, el ERP no deja resolver ninguna y del historial solo da las propias.
  const autoriza = sessionUser()?.authLevelId != null;
  const [tab, setTab] = useState('pending');
  const [abierta, setAbierta] = useState(null);   // { request, decision }

  const cerrar = useCallback(() => setAbierta(null), []);
  const recargar = () => { pendientes.reload(); aprobadas.reload(); rechazadas.reload(); };
  const resuelta = () => { setAbierta(null); aprobadas.reload(); rechazadas.reload(); };

  const comunes = [
    { key: 'id', header: '#', mono: true, width: 70, sortable: true, card: 'hide', hideOnTablet: true },
    { key: 'typeName', header: t('authz.operation', 'Qué se autoriza'), sortable: true, card: 'title',
      sortValue: (r) => cuerpoDeSolicitud(r, t).titulo, render: (r) => <Operacion request={r} /> },
    { key: 'requestedByName', header: t('authz.requester', 'Solicitante'), sortable: true, card: 'subtitle',
      render: (r) => r.requestedByName || '—' },
    { key: 'value', header: t('authz.value', 'Valor'), align: 'right', card: 'amount', sortable: true,
      sortValue: (r) => Number(r.amount ?? r.percent ?? 0), render: (r) => <span className="num">{valorDeSolicitud(r)}</span> },
  ];
  const dePendientes = [
    ...comunes,
    { key: 'levelName', header: t('authz.level', 'Nivel requerido'), card: 'badge',
      render: (r) => <span className="badge-m3">{r.levelName || '—'}</span> },
    { key: 'createdAt', header: t('authz.requested', 'Solicitada'), sortable: true, hideOnTablet: true,
      render: (r) => fechaHora(r.createdAt) },
  ];
  const deResueltas = (quien) => [
    ...comunes,
    { key: 'approver', header: quien, render: (r) => decisionDe(r)?.quien || '—' },
    { key: 'reason', header: t('authz.reason', 'Motivo'), render: (r) => {
      const motivo = decisionDe(r)?.motivo;
      return motivo ? <span className="authz-reason-cell" title={motivo}>{motivo}</span> : <span className="muted">—</span>;
    } },
    { key: 'resolvedAt', header: t('common.date', 'Fecha'), sortable: true, hideOnTablet: true,
      render: (r) => fechaHora(r.resolvedAt) },
  ];

  const vistas = {
    pending: {
      label: t('authz.pending', 'Pendientes'), lista: pendientes, columnas: dePendientes, icono: 'check',
      vacia: t('authz.empty', 'No hay solicitudes pendientes'),
    },
    approved: {
      label: t('authz.approvedTab', 'Aprobadas'), lista: aprobadas, icono: 'shield',
      columnas: deResueltas(t('authz.approver', 'Aprobada por')),
      vacia: t('authz.emptyApproved', 'Todavía no se aprueba ninguna solicitud'),
    },
    rejected: {
      label: t('authz.rejectedTab', 'Rechazadas'), lista: rechazadas, icono: 'shield',
      columnas: deResueltas(t('authz.rejecter', 'Rechazada por')),
      vacia: t('authz.emptyRejected', 'Todavía no se rechaza ninguna solicitud'),
    },
  };
  const vista = vistas[tab];
  const { lista } = vista;

  const ver = (r) => (
    <button className="icon-btn" title={t('common.viewDetail', 'Ver detalle')} aria-label={`${t('common.viewDetail', 'Ver detalle')} #${r.id}`}
      onClick={() => setAbierta({ request: r })}><Icon name="eye" size={18} /></button>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('authz.title', 'Autorizaciones')}</h1>
          <div className="page-subtitle">
            {t('authz.subtitle', 'Lo que espera una decisión y lo que ya se resolvió')}
          </div>
        </div>
        <div className="page-head-actions">
          <Button icon="refresh" onClick={recargar}>{t('common.refresh', 'Refrescar')}</Button>
        </div>
      </div>

      <div className="stat-grid authz-stats">
        <StatCard icon="clock" label={vistas.pending.label} value={pendientes.items.length}
          foot={t('authz.pendingFoot', 'Esperando decisión')} />
        <StatCard icon="check" label={vistas.approved.label} value={aprobadas.total ?? '—'}
          foot={t('authz.totalFoot', 'En total')} />
        <StatCard icon="x" color="orange" label={vistas.rejected.label} value={rechazadas.total ?? '—'}
          foot={t('authz.totalFoot', 'En total')} />
      </div>

      <div className="tabs" role="tablist">
        {Object.entries(vistas).map(([id, v]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>{v.label}</button>
        ))}
        <SlideIndicator />
      </div>

      {!autoriza && (
        <div className="cfg-note info authz-error" role="note">
          <Icon name="shield" size={16} />
          {t('authz.noLevel', 'Tu usuario no tiene nivel para autorizar: no puede aprobar ni rechazar, y en Aprobadas y Rechazadas solo ve lo que pidió. El nivel se asigna en Usuarios.')}
        </div>
      )}

      {lista.error && (
        <div className="cfg-note warn authz-error" role="alert">
          <Icon name="alert" size={16} />
          {t('authz.loadFailed', 'No se pudieron cargar las autorizaciones: ')}{lista.error.message}
        </div>
      )}

      <DataTable
        key={tab}
        className="authz-table"
        cards="tablet"
        columns={vista.columnas}
        rows={lista.items}
        rowKey={(r) => r.id}
        loading={lista.loading && lista.items.length === 0}
        pageSize={12}
        empty={vista.vacia}
        emptyIcon={vista.icono}
        onRefresh={lista.reload}
        onRowClick={(r) => setAbierta({ request: r })}
        actions={(r) => (tab !== 'pending' || !autoriza ? ver(r) : (
          <>
            {ver(r)}
            <Button size="sm" icon="check" variant="accent"
              onClick={() => setAbierta({ request: r, decision: 'approved' })}>
              {t('authz.approve', 'Aprobar')}
            </Button>
            <Button size="sm" icon="x" variant="danger"
              onClick={() => setAbierta({ request: r, decision: 'rejected' })}>
              {t('authz.reject', 'Rechazar')}
            </Button>
          </>
        ))}
      />

      {lista.hayMas && (
        <div className="authz-more">
          <span className="body-small muted">
            {t('authz.showing', 'Se cargaron las {{n}} más recientes de {{total}}', { n: lista.items.length, total: lista.total })}
          </span>
          <Button size="sm" variant="ghost" disabled={lista.loading} onClick={lista.cargarMas}>
            {t('authz.loadMore', 'Cargar más')}
          </Button>
        </div>
      )}

      {abierta && (
        <AuthorizationDrawer key={`${abierta.request.id}-${abierta.decision ?? ''}`}
          request={abierta.request} decision={abierta.decision} puedeDecidir={autoriza} pushToast={pushToast}
          onClose={cerrar} onDone={resuelta} />
      )}
    </div>
  );
}
