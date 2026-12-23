// Stackline — Asistente: tarjeta para confirmar una operación que propuso TINO.
//
// TINO no ejecuta escrituras (cobros, pagos, ajustes, traslados): las propone
// con esta tarjeta y solo el botón Confirmar las registra. El botón viaja como
// acción (escritura_confirmar / escritura_cancelar / escritura_solicitar) con
// el id de la tarjeta y el agente la resuelve sin pasar por el modelo. El
// estado lo pone el agente: pending, done, cancelled, failed o expired.
//
// Si el monto pasa el tope de TINO llega como needs_auth: en vez de Confirmar
// ofrece Pedir autorización. Pedida (awaiting_auth), la tarjeta sigue la
// solicitud en el ERP y habilita Registrar cuando un superior la aprueba.
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';
import { usePendingAuthorizations } from '../hooks/useOperations.js';
import { useSolicitud } from './useSolicitud.js';

export default function WriteConfirmCard({ tarjeta, deshabilitado, onConfirmar, onCancelar, onSolicitar }) {
  const { t } = useTranslation();
  const { title, fields = [], lines = [], total, note, status, message, reference, authorization } = tarjeta ?? {};

  const enEspera = status === 'awaiting_auth';
  const { solicitud, error } = useSolicitud(enEspera ? authorization?.id ?? null : null);
  const decision = solicitud?.status ?? authorization?.status ?? 'pending';

  // Pedirla, retirarla o registrarla cambia la bandeja: sube o baja el
  // contador del escudo sin esperar a que alguien abra Autorizaciones.
  const esperaba = useRef(enEspera);
  useEffect(() => {
    if (esperaba.current !== enEspera) usePendingAuthorizations.refresh();
    esperaba.current = enEspera;
  }, [enEspera]);

  const estado = (enEspera ? {
    approved: ['success', t('assistant.write.authApproved', 'Autorizada')],
    rejected: ['danger', t('assistant.write.authRejected', 'Rechazada')],
    cancelled: ['neutral', t('assistant.write.authCancelled', 'Solicitud cancelada')],
  }[decision] ?? ['info', t('assistant.write.awaitingAuth', 'Esperando autorización')] : {
    needs_auth: ['warning', t('assistant.write.needsAuth', 'Necesita autorización')],
    done: ['success', t('assistant.write.done', 'Registrado')],
    cancelled: ['neutral', t('assistant.write.cancelled', 'Cancelado')],
    failed: ['danger', t('assistant.write.failed', 'No se registró')],
    expired: ['neutral', t('assistant.write.expired', 'Ya no vigente')],
  }[status]) ?? ['warning', t('assistant.write.pending', 'Por confirmar')];

  return (
    <div className="assistant-msg assistant-write">
      <section className="assistant-card assistant-write-card" aria-label={title}>
        <header className="assistant-row center">
          <div className="title-small assistant-grow">{title}</div>
          <span className={`badge-m3 ${estado[0]}`}>{estado[1]}</span>
        </header>

        <dl className="assistant-write-fields body-medium">
          {fields.map((f) => (
            <div key={f.label} className="assistant-row">
              <dt className="assistant-write-label">{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>

        {lines.length > 0 && (
          <ul className="assistant-write-lines body-medium" aria-label={t('assistant.write.products', 'Productos')}>
            {lines.map((l, i) => (
              <li key={i} className="assistant-row">
                <span className="assistant-grow">{l.label}</span>
                <span className="assistant-amount">{l.value}</span>
              </li>
            ))}
          </ul>
        )}

        {total && (
          <div className="assistant-row assistant-write-total">
            <span className="title-small">{t('assistant.write.total', 'Total')}</span>
            <span className="title-small">{total}</span>
          </div>
        )}

        {note && <p className="body-small assistant-write-note">{note}</p>}

        {status === 'pending' && (
          <div className="assistant-write-actions">
            <Button size="sm" variant="ghost" disabled={deshabilitado} onClick={onCancelar}>
              {t('assistant.write.cancel', 'Cancelar')}
            </Button>
            <Button size="sm" variant="accent" icon="check" disabled={deshabilitado} onClick={onConfirmar}>
              {t('assistant.write.confirm', 'Confirmar')}
            </Button>
          </div>
        )}
        {status === 'needs_auth' && (
          <>
            <p className="body-small assistant-write-note">
              {t('assistant.write.needsAuthHint', 'TINO no puede registrarla solo. Nivel que la autoriza: {{level}}.', { level: authorization?.level ?? '—' })}
              {authorization?.limit && ` ${t('assistant.write.limitHint', 'Tope de TINO: {{limit}}.', { limit: authorization.limit })}`}
            </p>
            <div className="assistant-write-actions">
              <Button size="sm" variant="ghost" disabled={deshabilitado} onClick={onCancelar}>
                {t('assistant.write.cancel', 'Cancelar')}
              </Button>
              <Button size="sm" variant="accent" icon="shield" disabled={deshabilitado} onClick={onSolicitar}>
                {t('assistant.write.requestAuth', 'Pedir autorización')}
              </Button>
            </div>
          </>
        )}
        {enEspera && (
          <Espera
            numero={authorization?.id} nivel={authorization?.level} decision={decision} pasos={solicitud?.steps}
            sinRespuesta={error} deshabilitado={deshabilitado} onRegistrar={onConfirmar} onRetirar={onCancelar}
          />
        )}
        {status === 'done' && reference && (
          <p className="body-small assistant-write-note">
            {t('assistant.write.reference', 'Documento')}: <strong>{reference}</strong>
          </p>
        )}
        {status === 'failed' && message && <p className="body-small assistant-write-error" role="alert">{message}</p>}
      </section>
    </div>
  );
}

/** El pie de una tarjeta que ya pidió autorización: en qué va y qué se puede hacer. */
function Espera({ numero, nivel, decision, pasos, sinRespuesta, deshabilitado, onRegistrar, onRetirar }) {
  const { t } = useTranslation();
  const paso = pasos?.at(-1);
  const quien = paso?.approverName;

  if (decision === 'rejected' || decision === 'cancelled') {
    const texto = decision === 'cancelled'
      ? t('assistant.write.authCancelledHint', 'La solicitud #{{id}} se canceló. No se registró nada.', { id: numero })
      : quien
        ? t('assistant.write.authRejectedBy', '{{name}} rechazó la solicitud #{{id}}. No se registró nada.', { name: quien, id: numero })
        : t('assistant.write.authRejectedHint', 'La solicitud #{{id}} fue rechazada. No se registró nada.', { id: numero });
    return (
      <>
        <p className={`body-small ${decision === 'rejected' ? 'assistant-write-error' : 'assistant-write-note'}`}>{texto}</p>
        {decision === 'rejected' && paso?.comment && (
          <p className="body-small assistant-write-note">{t('assistant.write.authReason', 'Motivo')}: {paso.comment}</p>
        )}
        <div className="assistant-write-actions">
          {/* La misma acción que Registrar: el agente lee la decisión en el ERP, no registra nada y cierra la tarjeta. */}
          <Button size="sm" variant="ghost" disabled={deshabilitado} onClick={onRegistrar}>
            {t('assistant.write.authClose', 'Entendido')}
          </Button>
        </div>
      </>
    );
  }

  const aprobada = decision === 'approved';
  const texto = aprobada
    ? quien
      ? t('assistant.write.authApprovedBy', '{{name}} autorizó la solicitud #{{id}}. Falta registrarla.', { name: quien, id: numero })
      : t('assistant.write.authApprovedHint', 'La solicitud #{{id}} está autorizada. Falta registrarla.', { id: numero })
    : sinRespuesta
      ? t('assistant.write.authUnknown', 'No se pudo consultar la solicitud #{{id}}. Se intentará de nuevo.', { id: numero })
      : t('assistant.write.awaitingHint', 'Solicitud #{{id}} en Autorizaciones. Nivel que la autoriza: {{level}}.', { id: numero, level: nivel ?? '—' });
  return (
    <>
      <p className="body-small assistant-write-note">{texto}</p>
      <div className="assistant-write-actions">
        <Button size="sm" variant="ghost" disabled={deshabilitado} onClick={onRetirar}>
          {aprobada ? t('assistant.write.cancel', 'Cancelar') : t('assistant.write.withdraw', 'Cancelar solicitud')}
        </Button>
        <Button size="sm" variant="accent" icon="check" disabled={deshabilitado || (!aprobada && !sinRespuesta)} onClick={onRegistrar}>
          {t('assistant.write.register', 'Registrar')}
        </Button>
      </div>
    </>
  );
}
