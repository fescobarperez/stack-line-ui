// Stackline — Asistente: un elemento de la conversación.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import TinoMark from './TinoMark.jsx';
import TinoCharacter from './TinoCharacter.jsx';
import WriteConfirmCard from './WriteConfirmCard.jsx';

/**
 * Avatar de 24 px. Muestra la expresión que le toca pero NO se anima: el gesto
 * vive en la cabecera, y nunca hay más de un gesto a la vez.
 */
function Avatar({ estado = 'idle' }) {
  return <TinoMark state={estado} size={24} container animated={false} className="assistant-mini-avatar" />;
}

/**
 * Mensaje del usuario, del asistente, confirmación de una acción u operación
 * propuesta por TINO (con sus botones; `onAccion` los envía como acción).
 */
export default function MessageBubble({ mensaje, estadoAvatar, onAccion, deshabilitado }) {
  const { t } = useTranslation();

  if (mensaje.role === 'confirm') {
    const id = mensaje.data?.id;
    return (
      <WriteConfirmCard
        tarjeta={mensaje.data}
        deshabilitado={deshabilitado || !onAccion}
        onConfirmar={() => onAccion?.('escritura_confirmar', { id })}
        onCancelar={() => onAccion?.('escritura_cancelar', { id })}
        onSolicitar={() => onAccion?.('escritura_solicitar', { id })}
      />
    );
  }

  if (mensaje.role === 'user') {
    const imagenes = mensaje.images ?? [];
    return (
      <div className="assistant-msg user">
        <div className="assistant-bubble body-medium">
          {imagenes.length > 0 && (
            <div className="assistant-msg-images">
              {imagenes.map((im, i) => {
                if (im.pdf) {
                  return (
                    <span key={i} className="assistant-msg-file">
                      <Icon name="picture_as_pdf" size={20} />
                      <span className="assistant-msg-file-name">{im.nombre || t('assistant.attachedPdf', 'PDF adjunto')}</span>
                    </span>
                  );
                }
                return im.miniatura
                  ? <img key={i} src={im.miniatura} alt={im.nombre || t('assistant.attachedImage', 'Imagen adjunta')} />
                  : <span key={i} className="assistant-code">{t('assistant.attachedImage', 'Imagen adjunta')}</span>;
              })}
            </div>
          )}
          {mensaje.text}
        </div>
      </div>
    );
  }

  if (mensaje.role === 'notice') {
    const d = mensaje.data ?? {};
    return (
      <div className="assistant-msg assistant-notice body-medium">
        {t('assistant.sentNotice', 'Cotización {{number}} enviada por {{channels}}. Estado', { number: d.number, channels: d.channels })}{' '}
        <strong>{d.status}</strong>{' '}
        {t('assistant.sentNoticeModule', 'en el módulo Cotizaciones.')}
      </div>
    );
  }

  return (
    <div className="assistant-msg bot">
      <Avatar estado={estadoAvatar} />
      <div className="assistant-bubble body-medium">{mensaje.text}</div>
    </div>
  );
}

export function TypingBubble() {
  const { t } = useTranslation();
  return (
    <div className="assistant-msg bot">
      <Avatar estado="thinking" />
      <div className="assistant-typing" role="status" aria-label={t('assistant.typing', 'El asistente está escribiendo')}>
        <span /><span /><span />
      </div>
    </div>
  );
}

/** Error del turno: red o tiempo agotado (con reintento) o sin permiso (sin él). */
export function ErrorBubble({ tipo, onReintentar }) {
  const { t } = useTranslation();
  if (tipo === 'forbidden') {
    return (
      <div className="assistant-msg assistant-notice error body-medium" role="alert">
        {t('assistant.forbidden', 'No tiene permiso para esta acción.')}
      </div>
    );
  }
  return (
    <div className="assistant-msg assistant-notice error con-tino body-medium" role="alert">
      <TinoCharacter pose="confused" size={52} />
      <div className="assistant-notice-body">
        <span>{t('assistant.error', 'No pude completar la consulta. Intente de nuevo.')}</span>
        <div>
          <Button size="sm" icon="refresh" onClick={onReintentar}>{t('assistant.retry', 'Reintentar')}</Button>
        </div>
      </div>
    </div>
  );
}
