// Stackline — Cuadre de inventario
//
// Compara lo que dice la contabilidad con lo que vale la bodega. Si no coinciden,
// enseña la partida que los iguala y la registra: la arma el ERP con la plantilla
// de Partidas automáticas, y aquí solo se elige contra qué cuenta va.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { getInventoryCheck, postInventoryCheck } from '../api/accounting.js';
import { aceptaPartidas } from '../lib/accountTree.js';
import { fechaDia } from '../lib/periods.js';

const Q = (v) => `${Number(v) < 0 ? '−' : ''}Q ${Math.abs(Number(v || 0)).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nombre = (a) => `${a.code} · ${a.name}`;

export default function InventoryCheck({ accounts = [], onPosted, pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [cuadre, setCuadre] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  // Solo vale la última respuesta: cambiar de cuenta dos veces seguidas no debe dejar la primera.
  const pedido = useRef(0);

  const revisar = useCallback(async (contrapartida) => {
    const este = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const r = await getInventoryCheck(contrapartida);
      if (este === pedido.current) setCuadre(r);
    } catch (err) {
      if (este === pedido.current) setError(err.message);
    } finally {
      if (este === pedido.current) setCargando(false);
    }
  }, []);
  useEffect(() => { revisar(); return () => { pedido.current++; }; }, [revisar]);

  if (error) {
    return (
      <div className="cfg-note warn" role="alert">
        <Icon name="alert" size={16} />
        <span>{t('inventoryCheck.loadFailed', 'No se pudieron comparar los inventarios: ')}{error}</span>
        <Button size="sm" onClick={() => revisar(cuadre?.counterpartId)}>{t('accounting.usage.retry', 'Reintentar')}</Button>
      </div>
    );
  }
  if (!cuadre) return <div className="empty">{t('inventoryCheck.loading', 'Comparando los dos inventarios…')}</div>;

  const diferencia = Number(cuadre.difference);
  const comparadas = new Set(cuadre.accounts.map((a) => a.id));
  const opciones = accounts.filter((a) => aceptaPartidas(a) && !comparadas.has(a.id)).map((a) => ({ id: a.id, name: nombre(a) }));
  const listo = diferencia !== 0 && !cuadre.problem && !cargando && !guardando;

  const registrar = async () => {
    const ok = await confirm({
      title: t('inventoryCheck.confirmTitle', '¿Registrar el cuadre?'),
      message: t('inventoryCheck.confirmText', 'Quedará una partida de {{amount}} con fecha de hoy y los dos inventarios coincidirán.', { amount: Q(Math.abs(diferencia)) }),
      confirmLabel: t('inventoryCheck.post', 'Registrar cuadre'),
    });
    if (!ok) return;
    setGuardando(true);
    try {
      const r = await postInventoryCheck({ difference: cuadre.difference, counterpartId: cuadre.counterpartId ?? null });
      pushToast?.(t('inventoryCheck.posted', 'Partida #{{id}} registrada: los dos inventarios ya coinciden', { id: r.entryId }), 'success');
      onPosted?.();
    } catch (err) {
      pushToast?.(t('inventoryCheck.postFailed', 'No se pudo registrar el cuadre: ') + err.message, 'danger');
    }
    // También si falló: pudo cambiar la diferencia mientras se revisaba.
    await revisar(cuadre.counterpartId);
    setGuardando(false);
  };

  return (
    <div className="inv-check" data-tour="acc-inventory">
      <section className="card" aria-labelledby="cuadre-titulo">
        <div className="card-head">
          <h3 id="cuadre-titulo">{t('inventoryCheck.compare', 'Contabilidad contra bodega')}</h3>
          <Button variant="icon" icon="refresh" title={t('inventoryCheck.refresh', 'Volver a comparar')}
            onClick={() => revisar(cuadre.counterpartId)} disabled={cargando || guardando} />
        </div>
        <div className="card-body">
          <dl className="period-result">
            <div>
              <dt>
                {t('inventoryCheck.ledger', 'En contabilidad')}
                <span className="body-small">{cuadre.accounts.map(nombre).join(', ') || t('inventoryCheck.noAccounts', 'Ninguna plantilla usa una cuenta de inventario')}</span>
              </dt>
              <dd className="num">{Q(cuadre.ledger)}</dd>
            </div>
            <div>
              <dt>
                {t('inventoryCheck.warehouse', 'En bodega')}
                <span className="body-small">{t('inventoryCheck.warehouseHelp', 'Existencias de todas las sucursales, a costo promedio')}</span>
              </dt>
              <dd className="num">{Q(cuadre.warehouse)}</dd>
            </div>
            {Number(cuadre.inTransit) !== 0 && (
              <div>
                <dt>{t('inventoryCheck.inTransit', 'En camino entre sucursales')}</dt>
                <dd className="num">{Q(cuadre.inTransit)}</dd>
              </div>
            )}
            <div className="total">
              <dt>{t('inventoryCheck.difference', 'Diferencia')}</dt>
              <dd className="num">{Q(diferencia)}</dd>
            </div>
          </dl>
          <div className={`period-check ${diferencia === 0 ? 'ok' : 'warning'}`} role="status">
            <Icon name={diferencia === 0 ? 'check_circle' : 'alert'} size={20} />
            <div>
              {diferencia === 0 && t('inventoryCheck.balanced', 'Los dos inventarios coinciden.')}
              {diferencia < 0 && t('inventoryCheck.ledgerOver', 'La contabilidad tiene {{amount}} más que la bodega.', { amount: Q(-diferencia) })}
              {diferencia > 0 && t('inventoryCheck.ledgerShort', 'A la contabilidad le faltan {{amount}} para igualar a la bodega.', { amount: Q(diferencia) })}
            </div>
          </div>
          {cuadre.withoutCost > 0 && (
            <div className="body-small muted">
              {t('inventoryCheck.withoutCost', 'Productos con existencia pero sin costo: {{n}}. Cuentan como cero en la bodega.', { n: cuadre.withoutCost })}
            </div>
          )}
          {cuadre.last && (
            <div className="body-small muted">
              {t('inventoryCheck.last', 'Último cuadre: {{date}}, partida #{{id}} de {{amount}}.', { date: fechaDia(cuadre.last.date), id: cuadre.last.entryId, amount: Q(Math.abs(cuadre.last.amount)) })}
            </div>
          )}
        </div>
      </section>

      {diferencia !== 0 && (
        <section className="card" aria-labelledby="cuadre-partida" aria-busy={cargando}>
          <div className="card-head"><h3 id="cuadre-partida">{t('inventoryCheck.entry', 'Partida que los iguala')}</h3></div>
          <div className="card-body">
            {cuadre.choosable && (
              <div className="field-group">
                <label className="field-label">{t('inventoryCheck.counterpart', 'Contra la cuenta')}</label>
                <Autocomplete value={cuadre.counterpartId ?? ''} onChange={(id) => id && revisar(Number(id))} allowClear={false}
                  options={opciones} placeholder={t('accounting.selectAccount', '— Seleccionar cuenta —')}
                  emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('inventoryCheck.counterpart', 'Contra la cuenta')} />
                <div className="body-small muted">
                  {diferencia < 0
                    ? t('inventoryCheck.counterpartOver', 'Costo de ventas, si son ventas anteriores que no registraron su costo. Mermas, si es producto que se perdió. Si tienes duda, consúltalo con tu contador.')
                    : t('inventoryCheck.counterpartShort', 'Utilidades acumuladas, si es mercadería que ya tenías al empezar. Si tienes duda, consúltalo con tu contador.')}
                </div>
              </div>
            )}
            {cuadre.problem && <div className="cfg-note warn" role="alert"><Icon name="alert" size={16} />{cuadre.problem}</div>}
            {cuadre.lines.length > 0 && (
              <div className="table-wrap">
                <table className="data-table tbl-stack">
                  <thead>
                    <tr>
                      <th>{t('accounting.account', 'Cuenta')}</th>
                      <th className="right">{t('accounting.debitCol', 'Débito')}</th>
                      <th className="right">{t('accounting.creditCol', 'Crédito')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cuadre.lines.map((l, i) => (
                      <tr key={i}>
                        <td data-label={t('accounting.account', 'Cuenta')}>{nombre(l)}</td>
                        <td data-label={t('accounting.debitCol', 'Débito')} className="right num">{Number(l.debit) ? Q(l.debit) : '—'}</td>
                        <td data-label={t('accounting.creditCol', 'Crédito')} className="right num">{Number(l.credit) ? Q(l.credit) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="inv-check-foot">
              <Button icon="check" variant="accent" onClick={registrar} disabled={!listo}>{t('inventoryCheck.post', 'Registrar cuadre')}</Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
