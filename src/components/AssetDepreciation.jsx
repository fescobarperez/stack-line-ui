// La depreciación de un mes: lo que baja cada activo, la partida que se va a
// registrar (con las cuentas de la plantilla de la empresa) y el botón que la
// registra. Los montos los calcula el ERP: aquí solo se enseñan.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assetDepreciation, registerAssetDepreciation } from '../api/wave3.js';
import { nombreMes } from '../i18n/meses.js';
import { ultimosMeses } from '../lib/activos.js';
import { Q } from '../lib/caja.js';
import { mesEscrito } from '../lib/encabezado.js';
import { hoyISO } from '../lib/fechas.js';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import ExportMenu from './ExportMenu.jsx';
import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';

const nombreDe = (mes) => `${nombreMes(Number(mes.slice(5)) - 1)} ${mes.slice(0, 4)}`;

/**
 * @param assets       los activos de la pantalla, con su `apiId` y su `depr`
 * @param categorias   { id: { name, icon } }
 * @param onRegistered se llama al quedar registrada, para volver a leer los activos
 */
export default function AssetDepreciation({ assets, categorias, onRegistered, pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const meses = useMemo(() => ultimosMeses(hoyISO()), []);
  const [periodo, setPeriodo] = useState(meses[0]);
  const [mes, setMes] = useState(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setMes(null);
    setFallo(false);
    assetDepreciation(periodo).then((m) => { if (vigente) setMes(m); }).catch(() => { if (vigente) setFallo(true); });
    return () => { vigente = false; };
  }, [periodo, intento]);

  const renglones = useMemo(() => {
    const porId = new Map(assets.map((a) => [a.apiId, a]));
    return (mes?.assets ?? []).map((l) => ({ ...l, activo: porId.get(l.assetId), cat: categorias[l.category] ?? categorias.otros }));
  }, [mes, assets, categorias]);
  const suma = (valor) => renglones.reduce((s, r) => s + Number(valor(r) || 0), 0);
  const partida = mes?.entry ?? [];

  const registrar = async () => {
    const nombre = nombreDe(periodo);
    const ok = await confirm({
      title: t('fixedassets.registerTitle', '¿Registrar la depreciación de {{mes}}?', { mes: nombre }),
      message: t('fixedassets.registerHint', 'Entra a Contabilidad una partida por {{monto}} y cada activo baja lo que le toca. Cada mes se registra una sola vez.', { monto: Q(mes.pending) }),
      confirmLabel: t('fixedassets.registerEntry', 'Registrar partida'),
    });
    if (!ok) return;
    setGuardando(true);
    try {
      const monto = mes.pending;
      setMes(await registerAssetDepreciation(periodo));
      pushToast?.(t('fixedassets.entryRegistered', 'Depreciación de {{mes}} registrada: {{monto}}', { mes: nombre, monto: Q(monto) }), 'success');
      onRegistered?.();
    } catch (err) {
      pushToast?.(`${t('fixedassets.entryNotRegistered', 'No se pudo registrar la depreciación:')} ${err.message}`, 'danger');
      setIntento((n) => n + 1);
    } finally { setGuardando(false); }
  };

  const estado = (l) => (l.registered ? t('fixedassets.registered', 'Registrada') : t('fixedassets.toRegister', 'Por registrar'));
  const metodo = t('fixedassets.straightLineMethod', 'Línea recta · Método aceptado SAT Decreto 26-92');
  const bloques = () => [{
    titulo: t('fixedassets.tabs.depreciation', 'Depreciación del período'), moneda: [3, 5, 6, 7],
    cabeceras: [t('common.code', 'Código'), t('fixedassets.asset', 'Activo'), t('common.category', 'Categoría'), t('fixedassets.historicalCostShort', 'Costo histórico'),
      `${t('fixedassets.annualRate', 'Tasa anual')} %`, t('fixedassets.monthDepr', 'Dep. del mes'),
      t('fixedassets.accDeprShort', 'Dep. acumulada'), t('fixedassets.bookValue', 'Valor en libros'), t('common.status', 'Estado')],
    filas: renglones.map((r) => [r.assetCode, r.name, r.cat?.name ?? r.category, r.activo?.purchase, r.activo ? Math.round(r.activo.depr.rate * 10000) / 100 : null,
      r.amount, r.activo?.depr.deprAcum, r.activo?.depr.valorLibros, estado(r)]),
    totales: ['', t('fixedassets.totals', 'TOTALES'), '', suma((r) => r.activo?.purchase), null, suma((r) => r.amount),
      suma((r) => r.activo?.depr.deprAcum), suma((r) => r.activo?.depr.valorLibros), ''],
  }, ...(partida.length ? [{
    titulo: t('fixedassets.suggestedEntry', 'Partida contable'), moneda: [2, 3],
    cabeceras: [t('fixedassets.account', 'Cuenta'), t('common.description', 'Descripción'), t('fixedassets.debit', 'Débito'), t('fixedassets.credit', 'Crédito')],
    filas: partida.map((l) => [`${l.accountCode} · ${l.accountName}`, l.description, l.debit, l.credit]),
  }] : [])];

  return (
    <>
      <div className="card fa-depr" data-tour="fa-depr">
        <div className="card-head fa-depr-head">
          <div>
            <h3>{t('fixedassets.deprOf', 'Depreciación de {{mes}}', { mes: nombreDe(periodo) })}</h3>
            <div className="meta">{metodo}</div>
          </div>
          <div className="fa-depr-actions">
            <Autocomplete value={periodo} onChange={(id) => id && setPeriodo(String(id))} allowClear={false}
              options={(meses.includes(periodo) ? meses : [...meses, periodo]).map((m) => ({ id: m, name: nombreDe(m) }))}
              emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('fixedassets.month', 'Mes')} />
            <Button icon="receipt" variant="accent" disabled={guardando || !partida.length} onClick={registrar}>{t('fixedassets.registerEntry', 'Registrar partida')}</Button>
            <ExportMenu nombre={`depreciacion-${periodo}`} titulo={t('exportar.depreciacion', 'Depreciación de activos fijos')}
              filtros={[[t('ledger.period', 'Período'), mesEscrito(periodo)]]} nota={metodo} bloques={bloques} pushToast={pushToast} />
          </div>
        </div>
        {mes?.earlierPending?.length > 0 && (
          <div className="cfg-note warn fa-earlier">
            <Icon name="alert" size={18} />
            <span>{t('fixedassets.earlierPending', 'Meses anteriores sin registrar:')}</span>
            <span className="fa-earlier-months">
              {mes.earlierPending.map((m) => (
                <button type="button" className="chip" key={m} onClick={() => setPeriodo(m)}>{nombreDe(m)}</button>
              ))}
            </span>
          </div>
        )}
        {!renglones.length ? (
          <div className="empty" role={fallo ? 'alert' : undefined}>
            {fallo ? (
              <>
                <p>{t('fixedassets.monthNotLoaded', 'No se pudo leer la depreciación de este mes.')}</p>
                <Button size="sm" onClick={() => setIntento((n) => n + 1)}>{t('common.retry', 'Reintentar')}</Button>
              </>
            ) : mes ? (mes.problem ?? t('fixedassets.nothingThisMonth', 'Ningún activo pierde valor este mes.')) : t('common.loading', 'Cargando...')}
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="mtable tbl-stack">
              <thead>
                <tr>
                  <th className="fa-wide">{t('common.code', 'Código')}</th>
                  <th>{t('fixedassets.asset', 'Activo')}</th>
                  <th className="fa-wide">{t('common.category', 'Categoría')}</th>
                  <th className="num">{t('fixedassets.historicalCostShort', 'Costo histórico')}</th>
                  <th className="num fa-wide">{t('fixedassets.annualRate', 'Tasa anual')}</th>
                  <th className="num">{t('fixedassets.monthDepr', 'Dep. del mes')}</th>
                  <th className="num">{t('fixedassets.accDeprShort', 'Dep. acumulada')}</th>
                  <th className="num">{t('fixedassets.bookValue', 'Valor en libros')}</th>
                  <th>{t('common.status', 'Estado')}</th>
                </tr>
              </thead>
              <tbody>
                {renglones.map((r) => (
                  <tr key={r.assetId}>
                    <td className="mono fa-wide">{r.assetCode}</td>
                    <td className="fa-name">{r.name}</td>
                    <td className="fa-wide">{r.cat?.icon} {r.cat?.name}</td>
                    <td className="num">{Q(r.activo?.purchase)}</td>
                    <td className="num fa-wide">{((r.activo?.depr.rate ?? 0) * 100).toFixed(2)}%</td>
                    <td className="num fa-month-amount">{Q(r.amount)}</td>
                    <td className="num">{Q(r.activo?.depr.deprAcum)}</td>
                    <td className="num">{Q(r.activo?.depr.valorLibros)}</td>
                    <td><StatusBadge tone={r.registered ? 'success' : 'warning'}>{estado(r)}</StatusBadge></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t('fixedassets.totals', 'TOTALES')}</td>
                  <td className="fa-wide" colSpan={2} />
                  <td className="num">{Q(suma((r) => r.activo?.purchase))}</td>
                  <td className="fa-wide" />
                  <td className="num fa-month-amount">{Q(suma((r) => r.amount))}</td>
                  <td className="num">{Q(suma((r) => r.activo?.depr.deprAcum))}</td>
                  <td className="num">{Q(suma((r) => r.activo?.depr.valorLibros))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {renglones.length > 0 && (
        <div className="card fa-entry">
          <div className="card-head"><h3>{t('fixedassets.suggestedEntry', 'Partida contable')}</h3><span className="meta mono">DEP-{periodo}</span></div>
          <div className="card-body">
            {partida.length > 0 ? (
              <table className="mtable tbl-stack">
                <thead>
                  <tr>
                    <th>{t('fixedassets.account', 'Cuenta')}</th><th>{t('common.description', 'Descripción')}</th>
                    <th className="num">{t('fixedassets.debit', 'Débito')}</th><th className="num">{t('fixedassets.credit', 'Crédito')}</th>
                  </tr>
                </thead>
                <tbody>
                  {partida.map((l, i) => (
                    <tr key={i}>
                      <td>{l.accountCode} · {l.accountName}</td>
                      <td>{l.description}</td>
                      <td className="num">{Number(l.debit) ? Q(l.debit) : '—'}</td>
                      <td className="num">{Number(l.credit) ? Q(l.credit) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className={`cfg-note ${mes.problem ? 'warn' : 'info'}`}>
                <Icon name={mes.problem ? 'alert' : 'check'} size={18} />
                <span>{mes.problem ?? t('fixedassets.alreadyRegistered', 'La de este mes ya está registrada. La encuentras en Contabilidad con la referencia DEP-{{periodo}}.', { periodo })}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
