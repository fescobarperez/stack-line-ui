// Todo lo que el paciente ha contado de cómo sigue, de lo primero a lo
// último: qué día, por dónde lo dijo y con qué palabras. Es dato clínico: el
// backend solo lo manda a quien puede ver el expediente.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FEELINGS } from '../../lib/caja.js';
import { gtParts } from '../../lib/agenda.js';

const cuando = (iso) => {
  const { date, time } = gtParts(iso);
  return `${date.split('-').reverse().join('/')} ${time}`;
};

export default function FollowUpAnswers({ answers }) {
  const { t } = useTranslation();
  if (!answers?.length) return null;
  return (
    <ul className="fu-answers" aria-label={t('followups.answers', 'Lo que ha contado')}>
      {answers.map((a, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <li key={i}>
          <span className={`badge-m3 ${FEELINGS[a.feeling]?.badge || 'neutral'}`}>{t(`caja.feeling.${a.feeling}`, FEELINGS[a.feeling]?.label || a.feeling)}</span>
          <span className="fu-answer">
            {a.note && <span>{a.note}</span>}
            <span className="muted">
              {cuando(a.at)} · {a.source === 'tino' ? t('followups.byWhatsapp', 'Contestó por WhatsApp') : t('followups.byClinic', 'Lo anotó la clínica')}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
