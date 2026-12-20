// Stackline — Asistente: tarjeta para confirmar una operación que propuso TINO.
//
// TINO no ejecuta escrituras (cobros, pagos, ajustes, traslados): las propone
// con esta tarjeta y solo el botón Confirmar las registra. El botón viaja como
// acción (escritura_confirmar / escritura_cancelar) con el id de la tarjeta y
// el agente la resuelve sin pasar por el modelo. El estado lo pone el agente:
// pending, done, cancelled, failed o expired.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';

export default function WriteConfirmCard({ tarjeta, deshabilitado, onConfirmar, onCancelar }) {
  const { t } = useTranslation();
  const { title, fields = [], lines = [], total, note, status, message, reference } = tarjeta ?? {};

  const estado = {
    done: ['success', t('assistant.write.done', 'Registrado')],
    cancelled: ['neutral', t('assistant.write.cancelled', 'Cancelado')],
    failed: ['danger', t('assistant.write.failed', 'No se registró')],
    expired: ['neutral', t('assistant.write.expired', 'Ya no vigente')],
  }[status] ?? ['warning', t('assistant.write.pending', 'Por confirmar')];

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
