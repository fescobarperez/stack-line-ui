// LoyaltyMemberDialog — inscribir a un cliente en el programa de puntos.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { listClients } from '../api/partners.js';
import { createLoyaltyAccount } from '../api/wave3.js';
import { useTourScreen } from '../tours/TourContext.js';

const nombreDe = (c) => `${c.name} · NIT ${c.nit || 'CF'}`;

/** @param inscritos Set con los clientId que ya son miembros: no se ofrecen. */
export default function LoyaltyMemberDialog({ inscritos, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const [consulta, setConsulta] = useState('');
  const [encontrados, setEncontrados] = useState([]);
  const [cliente, setCliente] = useState(null);
  const [tarjeta, setTarjeta] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    const h = setTimeout(() => {
      listClients({ search: consulta.trim(), size: 20 })
        .then((r) => { if (vigente) setEncontrados(r?.content ?? r ?? []); })
        .catch(() => { if (vigente) setEncontrados([]); });
    }, 250);
    return () => { vigente = false; clearTimeout(h); };
  }, [consulta]);

  const sinInscribir = (lista) => lista.filter((c) => !inscritos.has(c.id));
  const opciones = sinInscribir(encontrados);
  // El elegido sigue en la lista aunque la búsqueda ya sea otra: si no, el campo se ve vacío.
  if (cliente && !opciones.some((c) => c.id === cliente.id)) opciones.unshift(cliente);

  const guardar = async (e) => {
    e?.preventDefault();
    if (!cliente) { pushToast?.(t('loyalty.pickClient', 'Elige el cliente a inscribir'), 'danger'); return; }
    setGuardando(true);
    try {
      const cuenta = await createLoyaltyAccount({ clientId: cliente.id, memberCode: tarjeta.trim() || null });
      pushToast?.(t('loyalty.enrolled', '{{name}} inscrito como {{code}}', { name: cuenta.name, code: cuenta.memberCode }), 'success');
      onDone();
    } catch (err) {
      pushToast?.(t('loyalty.enrollFailed', 'No se pudo inscribir: ') + err.message, 'danger');
      setGuardando(false);
    }
  };

  useTourScreen({
    conCliente: Boolean(cliente),
    // Recién abierto, la búsqueda todavía no ha contestado.
    elegirCliente: async () => {
      const [primero] = opciones.length ? opciones : sinInscribir((await listClients({ size: 20 }))?.content ?? []);
      setCliente(primero ?? null);
    },
    inscribir: guardar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="modal-head">
          <h3>{t('loyalty.newMember', 'Nuevo miembro')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field" data-tour="loy-client">
            <label className="field-label">{t('common.client', 'Cliente')}</label>
            <Autocomplete value={cliente?.id ?? ''} onQueryChange={setConsulta}
              onChange={(id) => setCliente(encontrados.find((c) => String(c.id) === String(id)) ?? null)}
              options={opciones.map((c) => ({ id: c.id, name: nombreDe(c) }))}
              placeholder={t('clients.searchPlaceholder', 'Buscar por nombre o NIT…')}
              emptyText={t('loyalty.noClients', 'Ningún cliente sin inscribir con ese nombre o NIT')}
              aria-label={t('common.client', 'Cliente')} />
            <span className="muted body-small">{t('loyalty.memberHint', '¿No está? Regístralo primero en Clientes.')}</span>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ly-tarjeta">{t('loyalty.memberCode', 'Número de tarjeta (opcional)')}</label>
            <input id="ly-tarjeta" className="field-input mono" maxLength={20} value={tarjeta} onChange={(e) => setTarjeta(e.target.value)}
              placeholder={t('loyalty.memberCodeAuto', 'Vacío: se asigna solo')} />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" type="submit" disabled={guardando} data-tour="loy-enroll">{t('loyalty.enroll', 'Inscribir')}</Button>
        </div>
      </form>
    </div>
  );
}
