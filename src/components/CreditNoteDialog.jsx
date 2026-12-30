// Stackline — Nueva nota de crédito
//
// Se elige la venta y de ella sale lo demás: cliente, sucursal, precios e IVA.
// Antes se escribía todo a mano —producto, cantidad y precio incluidos— y se
// podía devolver más de lo vendido, o a otro precio.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import SlideIndicator from './SlideIndicator.jsx';
import { createCreditNote } from '../api/wave2.js';
import { useReturnableSale } from '../hooks/useReturns.js';
import { SALDO, calcularNota, errorCantidad, importeLinea, mediosPara, turnoPorDefecto } from '../lib/creditNotes.js';
import { fechaCorta } from '../lib/billing.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { esPieza, nombreDeUnidad } from '../lib/unidades.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cant = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

export const etiquetaDevolucion = (medio, t) => (medio === SALDO
  ? t('returns.toBalance', 'A la cuenta del cliente')
  : etiquetaMetodoPago(medio, t));

export default function CreditNoteDialog({ pushToast, onClose, onCreated }) {
  const { t } = useTranslation();
  const { sale, loading, error, options, setQuery, choose, chosenId } = useReturnableSale();
  const [tipo, setTipo] = useState('devolucion');
  const [cantidades, setCantidades] = useState({});
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [medioElegido, setMedio] = useState(null);
  const [turnoElegido, setTurno] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const medios = useMemo(() => mediosPara(sale), [sale]);
  const medio = medios.includes(medioElegido) ? medioElegido : medios[0] || null;
  const turno = turnoElegido ?? turnoPorDefecto(sale);
  const nota = useMemo(() => calcularNota(sale, { tipo, cantidades, monto }), [sale, tipo, cantidades, monto]);

  // «1 Quintal, 15 Libra»: sumadas darían 16 de nada.
  const regresan = (sale?.lines ?? []).filter((l) => l.productId).map((l) => ({ ...l, n: nota.items.find((i) => i.saleItemId === l.saleItemId)?.quantity }))
    .filter((l) => l.n > 0);
  const conUnidad = regresan.some((l) => !esPieza(l.unit))
    ? regresan.map((l) => `${cant(l.n)} ${nombreDeUnidad(l.unit || 'Unidad', t)}`).join(', ') : null;

  const agotada = sale && Number(sale.remaining) <= 0;
  const enEfectivo = medio === 'efectivo';
  const montoDeMas = tipo === 'descuento' && sale && Number(monto) > Number(sale.remaining);
  // De una venta al crédito solo se devuelve en dinero lo que ya se pagó.
  const pasaDeLoPagado = sale?.credit && medio !== SALDO && nota.total > Number(sale.moneyLimit);
  // La gaveta puede tener más de lo que el sistema cree (un cobro sin registrar): se avisa, no se impide.
  const caja = enEfectivo ? sale?.shifts.find((s) => String(s.id) === String(turno)) : null;
  const faltaEnCaja = caja ? nota.total - Number(caja.expectedCash) : 0;
  const conMotivo = motivo.trim().length >= 5;
  const valida = Boolean(sale) && !agotada && nota.total > 0 && conMotivo
    && Boolean(medio) && !pasaDeLoPagado && (!enEfectivo || turno != null);

  const elegirVenta = (id) => {
    choose(id);
    setCantidades({}); setMonto(''); setMedio(null); setTurno(null);
  };

  const emitir = async (e) => {
    e?.preventDefault();
    if (!valida || enviando) return;
    setEnviando(true);
    try {
      const hecha = await createCreditNote({
        saleId: sale.saleId,
        noteType: tipo,
        reason: motivo.trim(),
        refundMethod: medio,
        cashRegisterId: enEfectivo ? turno : null,
        items: tipo === 'devolucion' ? nota.items : null,
        amount: tipo === 'descuento' ? nota.total : null,
      });
      pushToast(t('returns.issued', 'Nota de crédito {{doc}} emitida por {{total}}', { doc: hecha.docNumber, total: Q(hecha.total) }), 'success');
      onCreated?.(hecha);
    } catch (err) {
      pushToast(t('returns.noSePudoEmitirLaNota', 'No se pudo emitir la nota de crédito:') + ' ' + err.message, 'danger');
      setEnviando(false);
    }
  };

  // Para el recorrido guiado de Devoluciones (tours/returns.js).
  useTourScreen({
    conVenta: Boolean(sale) && !agotada,
    conMonto: nota.total > 0,
    conMotivo,
    elegirPrimera: () => { if (options[0]) elegirVenta(options[0].saleId); },
    devolverUno: () => {
      if (tipo === 'descuento') { setMonto('10'); return; }
      const linea = sale?.lines.find((l) => Number(l.available) > 0);
      if (linea) setCantidades({ [linea.saleItemId]: '1' });
    },
    escribirMotivo: () => setMotivo(t('tour.returns.sampleReason', 'El producto llegó dañado')),
    emitirNota: emitir,
  });

  const tipos = [
    ['devolucion', t('returns.typeDevolucion', 'Devolución')],
    ['anulacion', t('returns.typeAnulacion', 'Anulación total')],
    ['descuento', t('returns.typeDescuentoShort', 'Descuento')],
  ];

  return (
    <div className="modal-overlay" onClick={() => !enviando && onClose()}>
      <form className="modal modal-md" role="dialog" aria-modal="true" onSubmit={emitir}
        aria-label={t('returns.newCreditNote', 'Nueva nota de crédito')} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('returns.newCreditNote', 'Nueva nota de crédito')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="close" /></button>
        </div>

        <div className="modal-body modal-stack">
          <div className="field-group" data-tour="returns-sale">
            <label className="field-label">{t('returns.saleToCredit', 'Venta que se devuelve')} *</label>
            <Autocomplete value={chosenId ?? ''} onChange={elegirVenta} onQueryChange={setQuery}
              options={options.map((o) => ({
                id: o.saleId,
                name: [o.docNumber, o.clientName || t('returns.finalConsumer', 'Consumidor final'), Q(o.total)].join(' · '),
              }))}
              placeholder={t('returns.searchSale', 'Buscar por número, cliente o NIT…')}
              emptyText={t('returns.noSales', 'Sin ventas que coincidan')}
              aria-label={t('returns.saleToCredit', 'Venta que se devuelve')} />
          </div>

          {error && <div className="cfg-note warn nc-note"><Icon name="alert" size={16} />{error}</div>}
          {loading && <div className="muted">{t('common.loading', 'Cargando…')}</div>}

          {sale && (
            <>
              <div className="nc-sale">
                <div><span className="detail-label">{t('common.client', 'Cliente')}</span><span>{sale.clientName || t('returns.finalConsumer', 'Consumidor final')}</span></div>
                <div><span className="detail-label">{t('common.date', 'Fecha')}</span><span>{fechaCorta(sale.saleDate).slice(0, 10)}</span></div>
                <div><span className="detail-label">{t('returns.soldFor', 'Vendido por')}</span><span className="num">{Q(sale.total)}</span></div>
                <div><span className="detail-label">{t('returns.leftToCredit', 'Queda por acreditar')}</span><span className="num nm">{Q(sale.remaining)}</span></div>
              </div>

              {agotada ? (
                <div className="cfg-note info nc-note"><Icon name="info" size={16} />
                  {t('returns.fullyCredited', 'Esta venta ya se acreditó por completo.')}
                </div>
              ) : (
                <>
                  <div className="field-group" data-tour="returns-type">
                    <span className="field-label">{t('returns.ncType', 'Tipo de nota de crédito')}</span>
                    <div className="slide-seg nc-type" role="radiogroup" aria-label={t('returns.ncType', 'Tipo de nota de crédito')}>
                      {tipos.map(([id, label]) => (
                        <button key={id} type="button" role="radio" aria-checked={tipo === id}
                          className={`chip ${tipo === id ? 'active' : ''}`} onClick={() => setTipo(id)}>{label}</button>
                      ))}
                      <SlideIndicator />
                    </div>
                  </div>

                  {tipo === 'descuento' ? (
                    <div className="field-group" data-tour="returns-amount">
                      <label className="field-label" htmlFor="nc-monto">{t('returns.discountAmount', 'Monto del descuento (Q)')} *</label>
                      <input id="nc-monto" type="number" inputMode="decimal" className="field-input mono" min="0.01" step="0.01"
                        max={sale.remaining} value={monto} onChange={(e) => setMonto(e.target.value)} />
                      <div className={`cfg-hint ${montoDeMas ? 'nc-bad' : ''}`}>
                        {t('returns.discountMax', 'Hasta {{max}}. No regresa nada a bodega.', { max: Q(sale.remaining) })}
                      </div>
                    </div>
                  ) : (
                    <table className="mtable tbl-stack nc-lines" data-tour="returns-amount">
                      <thead><tr>
                        <th>{t('common.product', 'Producto')}</th>
                        <th className="r">{t('returns.sold', 'Vendido')}</th>
                        <th className="r">{t('returns.available', 'Queda')}</th>
                        <th className="r">{t('returns.toReturn', 'Devolver')}</th>
                        <th className="r">{t('common.amount', 'Monto')}</th>
                      </tr></thead>
                      <tbody>
                        {sale.lines.map((l) => {
                          const queda = Number(l.available);
                          const texto = cantidades[l.saleItemId] ?? '';
                          const falla = errorCantidad(l, texto);
                          const n = tipo === 'anulacion' ? queda : falla ? 0 : Number(texto || 0);
                          return (
                            <tr key={l.saleItemId} className={queda <= 0 ? 'nc-done' : ''}>
                              <td className="stack-title">{l.name}{!esPieza(l.unit) && <span className="muted"> · {nombreDeUnidad(l.unit, t)}</span>}</td>
                              <td className="r num" data-label={t('returns.sold', 'Vendido')}>{cant(l.quantity)}</td>
                              <td className="r num" data-label={t('returns.available', 'Queda')}>{cant(queda)}</td>
                              <td className="r num" data-label={t('returns.toReturn', 'Devolver')}>
                                {tipo === 'anulacion' || queda <= 0 ? cant(tipo === 'anulacion' ? queda : 0) : (
                                  <input className="field-input mono nc-qty" type="number" inputMode="decimal" min="0" step="any" max={queda}
                                    value={texto} placeholder="0" aria-invalid={Boolean(falla)}
                                    aria-label={[t('returns.toReturn', 'Devolver'), l.name, !esPieza(l.unit) && nombreDeUnidad(l.unit, t)].filter(Boolean).join(' ')}
                                    onChange={(e) => setCantidades((c) => ({ ...c, [l.saleItemId]: e.target.value }))} />
                                )}
                                {falla && <div className="cfg-hint nc-bad">
                                  {falla === 'excede'
                                    ? t('returns.onlyLeft', 'Solo quedan {{n}}', { n: cant(queda) })
                                    : t('returns.badQty', 'Cantidad no válida')}
                                </div>}
                              </td>
                              <td className="r num" data-label={t('common.amount', 'Monto')}>{Q(importeLinea(l, n) / 100)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}

                  <div className="field-group" data-tour="returns-reason">
                    <label className="field-label" htmlFor="nc-motivo">{t('returns.returnReason', 'Motivo de la devolución')} *</label>
                    <input id="nc-motivo" className="field-input" maxLength={200} value={motivo}
                      placeholder={t('returns.reasonPlaceholder', 'Describa el motivo…')} onChange={(e) => setMotivo(e.target.value)} />
                    <div className="cfg-hint">{t('returns.reasonHint', 'Al menos 5 caracteres.')}</div>
                  </div>

                  <div className="form-grid" data-tour="returns-method">
                    <div className="field-group">
                      <span className="field-label">{t('returns.refundMethod', 'Cómo se devuelve')} *</span>
                      <Autocomplete value={medio || ''} onChange={(id) => setMedio(id || null)} allowClear={false}
                        options={medios.map((m) => ({ id: m, name: etiquetaDevolucion(m, t) }))}
                        aria-label={t('returns.refundMethod', 'Cómo se devuelve')} />
                    </div>
                    {enEfectivo && sale.shifts.length > 0 && (
                      <div className="field-group">
                        <span className="field-label">{t('returns.fromShift', 'De qué caja sale')} *</span>
                        <Autocomplete value={turno ?? ''} onChange={(id) => setTurno(id === '' ? null : Number(id))} allowClear={false}
                          options={sale.shifts.map((s) => ({
                            id: s.id,
                            name: [s.name, s.own ? t('returns.ownShift', 'tu turno') : s.cashier, Q(s.expectedCash)].filter(Boolean).join(' · '),
                          }))}
                          placeholder={t('common.selectDots', 'Seleccionar…')}
                          aria-label={t('returns.fromShift', 'De qué caja sale')} />
                      </div>
                    )}
                  </div>

                  {enEfectivo && sale.shifts.length === 0 && (
                    <div className="cfg-note warn nc-note"><Icon name="alert" size={16} />
                      {t('returns.noShift', 'No hay un turno de caja abierto hoy. Abre una caja o elige otra forma de devolver.')}
                    </div>
                  )}
                  {caja && nota.total > 0 && faltaEnCaja > 0 && (
                    <div className="cfg-note warn nc-note"><Icon name="alert" size={16} />
                      {t('returns.shortCash', 'Según el sistema, {{caja}} tiene {{hay}}: no alcanza para devolver {{total}}. Revisa la gaveta antes de emitir.', { caja: caja.name, hay: Q(Math.max(Number(caja.expectedCash), 0)), total: Q(nota.total) })}
                    </div>
                  )}
                  {pasaDeLoPagado && (
                    <div className="cfg-note warn nc-note"><Icon name="alert" size={16} />
                      {t('returns.overPaid', 'De esta venta al crédito solo hay {{max}} pagados por devolver en dinero. El resto va a la cuenta del cliente.', { max: Q(sale.moneyLimit) })}
                    </div>
                  )}

                  {nota.total > 0 && (
                    <div className="nc-total" role="status">
                      <div className="nc-total-main">
                        <span>{t('returns.creditNoteLower', 'Nota de crédito')}</span><span className="num">−{Q(nota.total)}</span>
                      </div>
                      <div className="body-small">
                        {t('returns.includesVat', 'Incluye IVA de {{iva}}', { iva: Q(nota.iva) })}
                        {nota.unidades > 0 && <> · {conUnidad
                          ? t('returns.backToStockUnits', 'Regresa a bodega: {{lista}}', { lista: conUnidad })
                          : t('returns.backToStock', '{{n}} u. regresan a bodega', { n: cant(nota.unidades) })}</>}
                      </div>
                      {nota.ajuste > 0 && (
                        <div className="body-small">
                          {t('returns.adjusted', 'Se restan {{monto}} que ya se habían descontado de esta venta.', { monto: Q(nota.ajuste) })}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose} disabled={enviando}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" data-tour="returns-issue" icon="check" variant="accent" disabled={!valida || enviando}>
            {enviando ? t('returns.issuing', 'Emitiendo…') : t('returns.submitFel', 'Emitir y enviar a FEL')}
          </Button>
        </div>
      </form>
    </div>
  );
}
