// Stackline — La factura electrónica de una venta (detalle de Facturación)
//
// Una venta se guarda aunque la SAT no conteste, así que su factura puede ir
// por detrás: en proceso (el ERP la reenvía solo), rechazada por un dato (se
// corrige aquí y se reenvía) o certificada.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import FelFlag from './FelFlag.jsx';
import Icon from './Icon.jsx';
import { NitHint, useConsultaNit } from './NitLookup.jsx';
import { certifyFel, getFelAnnulmentXml, getFelPdf, getFelXml, retryFel } from '../api/fel.js';
import { avisoFel } from '../lib/billing.js';
import { esConsumidorFinal, identificacionValida } from '../lib/nit.js';
import { descargarBlob } from '../lib/saleTicket.js';

const fechaLarga = (iso) => (iso ? new Date(iso).toLocaleString('es-GT') : '—');

/** A quién se factura: lo único que se corrige sin tocar la venta. */
function CorregirReceptor({ fel, busy, onCancel, onSend }) {
  const { t } = useTranslation();
  const [nit, setNit] = useState(fel.receptorNit || 'CF');
  const [nombre, setNombre] = useState(fel.receptorName || '');
  const { resultado, consultar } = useConsultaNit();
  const valido = identificacionValida(nit) && (esConsumidorFinal(nit) || nombre.trim() !== '');
  return (
    <form className="fel-fix" onSubmit={(e) => { e.preventDefault(); if (valido && !busy) onSend({ receptorNit: nit.trim(), receptorName: nombre.trim() || null }); }}>
      <div className="field-group">
        <label className="field-label" htmlFor="fel-fix-nit">{t('billing.fel.fixNit', 'NIT, DPI o CF')}</label>
        <input id="fel-fix-nit" className="field-input" value={nit} maxLength={20} autoFocus
          onChange={(e) => setNit(e.target.value)} onBlur={() => consultar(nit)} />
        <NitHint resultado={resultado} nombreActual={nombre} onUsar={setNombre} />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="fel-fix-name">{t('billing.fel.fixName', 'Nombre en la factura')}</label>
        <input id="fel-fix-name" className="field-input" value={nombre} maxLength={200} onChange={(e) => setNombre(e.target.value)} />
        <div className="cfg-hint">{t('billing.fel.fixHint', 'Cambia solo esta factura. Los datos del cliente se corrigen en Clientes.')}</div>
      </div>
      <div className="fel-actions">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>{t('common.cancel', 'Cancelar')}</Button>
        <Button type="submit" size="sm" variant="accent" icon="shield" disabled={!valido || busy}>
          {busy ? t('billing.fel.sending', 'Enviando…') : t('billing.fel.resend', 'Reenviar')}
        </Button>
      </div>
    </form>
  );
}

export default function SaleFelCard({ row, pushToast, onChanged }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const { fel, felState } = row;
  const porCertificar = felState === 'pending' || felState === 'rejected';
  // Una nota lleva el cliente de su factura: no hay a quién cambiarle.
  const corregible = felState === 'rejected' && !['NCRE', 'NDEB'].includes(row.docType);
  // Una simulación no tiene documento en la SAT que descargar.
  const descargable = Boolean(fel?.uuid) && Boolean(fel.mode) && fel.mode !== 'simulado';

  const enviar = async (llamada) => {
    setBusy(true);
    let salio = false;
    try {
      const { texto, tono, listo } = avisoFel(await llamada(), t);
      pushToast?.(texto, tono);
      salio = listo;
    } catch (err) {
      pushToast?.(err.message, 'danger');
    }
    // Primero lo nuevo en pantalla: si no, los botones de antes reaparecen un instante.
    try {
      await onChanged?.();
    } finally {
      setBusy(false);
      if (salio) setCorrigiendo(false);
    }
  };
  const bajar = async (pedir, fin) => {
    try {
      descargarBlob(await pedir(fel.id), `${row.id}-${fel.uuid}${fin}`);
    } catch (err) {
      pushToast?.(err.message, 'danger');
    }
  };

  return (
    <div className="card" data-tour="billing-fel">
      <div className="card-head"><h3>{t('billing.satInfo', 'FEL · SAT')}</h3><FelFlag row={row} /></div>
      {!fel ? (
        <div className="card-body billing-nodte">
          <div className="muted">{t('billing.noDte', 'Esta venta no tiene DTE certificado ante la SAT.')}</div>
          {!row.cancelled && (
            <Button size="sm" icon="shield" variant="tonal" disabled={busy}
              onClick={() => enviar(() => certifyFel({ saleId: row.saleId, dteType: row.docType, series: row.series }))}>
              {busy ? t('billing.fel.certifying', 'Certificando…') : t('billing.fel.certify', 'Certificar ante la SAT')}
            </Button>
          )}
        </div>
      ) : porCertificar ? (
        <div className="card-body billing-nodte">
          {felState === 'rejected' ? (
            <div className="cfg-note warn fel-reason" role="alert"><Icon name="alert" size={16} />
              <span><strong>{t('billing.fel.rejectedTitle', 'La SAT no la aceptó:')}</strong> {fel.lastError || '—'}</span>
            </div>
          ) : (
            <>
              <div>{t('billing.fel.pendingText', 'La venta ya está guardada. Su factura se envía sola y se reintenta hasta que la SAT conteste.')}</div>
              {fel.lastError && <div className="muted">{t('billing.fel.lastTry', 'Último intento')}: {fel.lastError}</div>}
            </>
          )}
          {corrigiendo ? (
            <CorregirReceptor fel={fel} busy={busy} onCancel={() => setCorrigiendo(false)}
              onSend={(datos) => enviar(() => retryFel(fel.id, datos))} />
          ) : !row.cancelled && (
            <div className="fel-actions">
              {corregible && (
                <Button size="sm" icon="edit" variant="tonal" disabled={busy} onClick={() => setCorrigiendo(true)}>
                  {t('billing.fel.fix', 'Corregir y reenviar')}
                </Button>
              )}
              <Button size="sm" icon="shield" variant={corregible ? 'ghost' : 'tonal'} disabled={busy}
                onClick={() => enviar(() => retryFel(fel.id))}>
                {busy ? t('billing.fel.sending', 'Enviando…')
                  : corregible ? t('billing.fel.resendAsIs', 'Reenviar igual')
                    : felState === 'rejected' ? t('billing.fel.resend', 'Reenviar') : t('billing.fel.sendNow', 'Enviar ahora')}
              </Button>
            </div>
          )}
        </div>
      ) : felState === 'discarded' ? (
        <div className="card-body muted">{t('billing.fel.discardedText', 'La venta se anuló antes de certificarla: no hubo factura.')}</div>
      ) : (
        <>
          <div className="card-body kv-grid billing-kv">
            <div className="muted">{t('billing.uuid', 'UUID')}</div><div className="code">{fel.uuid || '—'}</div>
            <div className="muted">{t('billing.serie', 'Serie')}</div><div className="code">{fel.series}-{fel.number}</div>
            <div className="muted">{t('billing.authNo', 'No. autorización')}</div><div className="code">{fel.authorizationNumber || '—'}</div>
            <div className="muted">{t('billing.certDate', 'Certificado')}</div><div>{fechaLarga(fel.certifiedAt)}</div>
            <div className="muted">{t('billing.receptor', 'Receptor')}</div><div>{fel.receptorName} · {fel.receptorNit}</div>
            {fel.mode === 'pruebas' && (
              <>
                <div className="muted">{t('billing.certifier.environment', 'Ambiente')}</div>
                <div>{t('billing.fel.testMode', 'Pruebas: sin validez fiscal')}</div>
              </>
            )}
            {fel.annulledAt && (
              <>
                <div className="muted">{t('billing.fel.annulledAt', 'DTE anulado')}</div><div>{fechaLarga(fel.annulledAt)}</div>
              </>
            )}
          </div>
          {descargable && (
            <div className="card-body fel-actions">
              <Button size="sm" icon="download" onClick={() => bajar(getFelPdf, '.pdf')}>{t('billing.fel.pdf', 'Factura en PDF')}</Button>
              <Button size="sm" icon="download" variant="ghost" onClick={() => bajar(getFelXml, '.xml')}>XML</Button>
              {fel.annulmentXml && (
                <Button size="sm" icon="download" variant="ghost" onClick={() => bajar(getFelAnnulmentXml, '-anulacion.xml')}>
                  {t('billing.fel.annulmentXml', 'XML de la anulación')}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
