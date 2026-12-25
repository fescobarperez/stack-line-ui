// Stackline — Detalle de una solicitud de autorización
//
// De arriba abajo: qué se decidió y por qué (si ya se resolvió), los datos
// generales de la solicitud y, aparte, lo que se autoriza. Aprobar y rechazar
// pasan aquí mismo, con el detalle a la vista: nadie decide sobre una línea de
// la tabla. `decision` abre el panel ya en el paso de confirmar.
import React, { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import StatusBadge from './StatusBadge.jsx';
import { usePendingAuthorizations } from '../hooks/useOperations.js';
import { resolveAuthorization } from '../api/authorizations.js';
import { cuerpoDeSolicitud, decisionDe, fechaHora, porQueRequiere, usoDe } from '../lib/autorizaciones.js';
import { useTranslation } from 'react-i18next';

const ESTADO = {
  pending:   { clase: 'warning', clave: 'authz.statusPending',   texto: 'Pendiente' },
  approved:  { clase: 'success', clave: 'authz.statusApproved',  texto: 'Aprobada' },
  rejected:  { clase: 'error',   clave: 'authz.statusRejected',  texto: 'Rechazada' },
  cancelled: { clase: 'neutral', clave: 'authz.statusCancelled', texto: 'Retirada' },
};

function Estado({ status }) {
  const { t } = useTranslation();
  const e = ESTADO[status] || ESTADO.pending;
  return <StatusBadge tone={e.clase}>{t(e.clave, e.texto)}</StatusBadge>;
}

/** Quién decidió, cuándo y el motivo que dejó. */
function Decision({ decision }) {
  const { t } = useTranslation();
  const { aprobada, quien, cuando, motivo, enSitio } = decision;
  const name = quien || '—';
  return (
    <section className={`authz-decision ${aprobada ? 'ok' : 'no'}`}
      aria-label={aprobada ? t('authz.approvalReason', 'Motivo de la aprobación') : t('authz.reasonHint', 'Motivo del rechazo')}>
      <Icon name={aprobada ? 'check' : 'x'} size={20} />
      <div>
        <div className="title-small">
          {aprobada ? t('authz.approvedBy', 'Aprobada por {{name}}', { name }) : t('authz.rejectedBy', 'Rechazada por {{name}}', { name })}
        </div>
        <div className="body-small">
          {fechaHora(cuando)}{enSitio && ` · ${t('authz.inPlace', 'En sitio, con su credencial')}`}
        </div>
        <p className={`body-medium authz-reason ${motivo ? '' : 'sin-motivo'}`}>
          {motivo || t('authz.noReason', 'No dejó comentario.')}
        </p>
      </div>
    </section>
  );
}

/** Los datos de la solicitud, iguales para todos los tipos. */
function General({ request, cuerpo }) {
  const { t } = useTranslation();
  const origen = cuerpo.deTino
    ? (cuerpo.conversacion != null
      ? t('authz.originTino', 'Conversación #{{id}} con TINO', { id: cuerpo.conversacion })
      : t('authz.viaTino', 'Vía TINO'))
    : t('authz.originScreen', 'En pantalla');
  const datos = [
    [t('authz.requester', 'Solicitante'), request.requestedByName || '—'],
    [t('authz.requested', 'Solicitada'), fechaHora(request.createdAt)],
    [t('common.branch', 'Sucursal'), request.branchName],
    [t('authz.origin', 'Origen'), origen],
    [t('authz.level', 'Nivel requerido'), request.levelName || '—'],
    [t('authz.why', 'Por qué la requiere'), porQueRequiere(request, t)],
    [t('authz.reference', 'Referencia'), request.reference],
    [t('authz.usedFor', 'Usada en'), usoDe(request, t)],
  ].filter(([, v]) => v);
  return (
    <section>
      <h4 className="authz-section-title">{t('authz.general', 'Información general')}</h4>
      <dl className="authz-general">
        {datos.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );
}

/** Lo que se registra o modifica si se aprueba. */
function Cuerpo({ cuerpo }) {
  const { t } = useTranslation();
  const vacio = !cuerpo.monto && !cuerpo.campos.length && !cuerpo.lineas.length;
  return (
    <section>
      <h4 className="authz-section-title">{t('authz.body', 'Lo que se autoriza')}</h4>
      <div className="authz-body">
        {cuerpo.monto && (
          <div className="authz-amount">
            <span className="body-medium">{cuerpo.montoLabel}</span>
            <span className="headline-small">{cuerpo.monto}</span>
          </div>
        )}
        {cuerpo.campos.length > 0 && (
          <dl className="authz-fields">
            {cuerpo.campos.map((f, i) => <div key={i}><dt>{f.label}</dt><dd>{String(f.value)}</dd></div>)}
          </dl>
        )}
        {cuerpo.lineas.length > 0 && (
          <div className="authz-lines">
            <div className="label-medium">{t('authz.products', 'Productos')} ({cuerpo.lineas.length})</div>
            <ul>
              {cuerpo.lineas.map((l, i) => (
                <li key={i}>
                  <span className="authz-line-name">{l.nombre}</span>
                  <span className="authz-line-qty">× {l.cantidad}</span>
                  {l.importe && <span className="authz-line-amount">{l.importe}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {vacio && <p className="body-medium muted">{t('authz.noDetail', 'La solicitud no trae más detalle.')}</p>}
      </div>
    </section>
  );
}

/** Confirmar la decisión. Rechazar exige motivo: es lo que verá quien la pidió. */
function Resolver({ request, cuerpo, decision, onVolver, onDone, pushToast }) {
  const { t } = useTranslation();
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const aprueba = decision === 'approved';
  const texto = comentario.trim();

  const enviar = async (e) => {
    e.preventDefault();
    if (!aprueba && !texto) return;
    setEnviando(true);
    try {
      await resolveAuthorization(request.id, { decision, comment: texto || null });
      pushToast?.(aprueba
        ? t('authz.approved', 'Autorización aprobada')
        : t('authz.rejected', 'Autorización rechazada'), aprueba ? 'success' : '');
      // Refresca todas las instancias, incluido el contador del escudo en la barra superior.
      usePendingAuthorizations.refresh();
      onDone();
    } catch (err) {
      // Nivel insuficiente, sin alcance sobre la sucursal, o es tu propia solicitud.
      pushToast?.(err.message, 'danger');
      setEnviando(false);
    }
  };

  return (
    <form className="drawer-foot authz-resolve" onSubmit={enviar}>
      {aprueba && cuerpo.deTino && (
        <p className="body-small muted">
          {t('authz.tinoApproveHint', 'Aprobar no la registra: la registra {{name}} desde su conversación con TINO.',
            { name: request.requestedByName || t('authz.theRequester', 'quien la pidió') })}
        </p>
      )}
      <div className="field">
        <label className="field-label" htmlFor="authz-comment">
          {aprueba ? t('authz.commentOptional', 'Motivo o comentario (opcional)') : `${t('authz.reasonHint', 'Motivo del rechazo')} *`}
        </label>
        <textarea id="authz-comment" className="field-input" rows={3} autoFocus required={!aprueba}
          value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </div>
      <div className="drawer-foot-actions">
        <Button type="button" onClick={onVolver} disabled={enviando}>{t('common.back', 'Regresar')}</Button>
        <Button type="submit" icon={aprueba ? 'check' : 'x'} variant={aprueba ? 'accent' : 'error'}
          disabled={enviando || (!aprueba && !texto)}>
          {aprueba ? t('authz.confirmApprove', 'Confirmar aprobación') : t('authz.confirmReject', 'Confirmar rechazo')}
        </Button>
      </div>
    </form>
  );
}

export default function AuthorizationDrawer({ request, decision: inicial = null, puedeDecidir = true, onClose, onDone, pushToast }) {
  const { t } = useTranslation();
  const [decidiendo, setDecidiendo] = useState(inicial);
  const cuerpo = cuerpoDeSolicitud(request, t);
  const decision = decisionDe(request);

  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onClose]);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <div className="drawer authz-drawer" role="dialog" aria-modal="true" aria-label={`${cuerpo.titulo} #${request.id}`}>
        <div className="drawer-head">
          <div>
            <div className="body-small muted">
              {t('authz.requestNo', 'Solicitud #{{id}}', { id: request.id })}
              {cuerpo.titulo !== request.typeName && request.typeName && ` · ${request.typeName}`}
            </div>
            <h3 className="drawer-title">{cuerpo.titulo}</h3>
            <div className="authz-flags"><Estado status={request.status} /></div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="drawer-body authz-detail">
          {decision && <Decision decision={decision} />}
          <General request={request} cuerpo={cuerpo} />
          <Cuerpo cuerpo={cuerpo} />
        </div>
        {puedeDecidir && request.status === 'pending' && (decidiendo ? (
          <Resolver key={decidiendo} request={request} cuerpo={cuerpo} decision={decidiendo} pushToast={pushToast}
            onVolver={() => setDecidiendo(null)} onDone={onDone} />
        ) : (
          <div className="drawer-foot">
            <div className="drawer-foot-actions">
              <Button icon="x" variant="danger" onClick={() => setDecidiendo('rejected')}>{t('authz.reject', 'Rechazar')}</Button>
              <Button icon="check" variant="accent" onClick={() => setDecidiendo('approved')}>{t('authz.approve', 'Aprobar')}</Button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
