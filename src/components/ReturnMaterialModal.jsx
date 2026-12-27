// Devolver a bodega el material que un proyecto no usó: todo lo del gasto o una
// parte. Lo que se descuenta lo calcula el ERP; aquí solo se anticipa.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import { returnMaterial } from '../api/projects.js';

const Q = (n) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

export default function ReturnMaterialModal({ project, cost, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const queda = Number(cost.quantity);
  const [cantidad, setCantidad] = useState(String(queda));
  const [enviando, setEnviando] = useState(false);
  const titulo = t('projects.returnMaterial', 'Devolver a bodega');
  const valida = Number(cantidad) > 0 && Number(cantidad) <= queda;

  const devolver = async (e) => {
    e.preventDefault();
    setEnviando(true);
    try {
      await returnMaterial(project.id, cost.id, Number(cantidad));
      pushToast?.(t('projects.materialReturned', 'Material devuelto a bodega'), 'success');
      onDone();
    } catch (err) {
      pushToast?.(err.message, 'danger');
      setEnviando(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !enviando && onClose()}>
      <form className="modal modal-sm" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={devolver} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{titulo}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>
        <div className="modal-body modal-stack">
          <strong>{cost.description}</strong>
          <div className="field-group">
            <label className="field-label" htmlFor="devolver-cantidad">{t('projects.returnQty', 'Cantidad a devolver')} *</label>
            <input id="devolver-cantidad" className="field-input mono" type="number" inputMode="decimal" min="0.001" step="0.001" max={queda}
              value={cantidad} onChange={(e) => setCantidad(e.target.value)} required autoFocus />
          </div>
          <div className="detail-grid">
            <div className="detail-row">
              <span className="detail-label">{t('projects.leftInProject', 'Queda en el proyecto')}</span>
              <span className="mono">{num(queda)} {cost.unit}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">{t('projects.returnsTo', 'Regresa a')}</span>
              <span>{cost.branchName}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">{t('projects.returnDiscount', 'Se descuenta del proyecto')}</span>
              <span className="mono">{valida ? Q((Number(cost.amount) * Number(cantidad)) / queda) : '—'}</span>
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose} disabled={enviando}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" icon="return" variant="accent" disabled={enviando}>{t('projects.returnSubmit', 'Devolver')}</Button>
        </div>
      </form>
    </div>
  );
}
