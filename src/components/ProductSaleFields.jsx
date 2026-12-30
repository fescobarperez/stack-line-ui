// Los campos de la ficha del producto que usa la caja. Los comparten Inventario y
// Materias primas; lo que guardan está en lib/fichaVenta.js.
import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import {
  MAX_UNIDADES, MAX_VOLUMEN, avisoDeUnidad, ejemploDePaso, leerPaso, leerTrae, nuevaUnidad, nuevoVolumen, pasoDeUnidad, precioPorTrae, sumarCodigos, unidadDeCompraParaVender,
} from '../lib/fichaVenta.js';
import { mostrarCantidad } from '../lib/cantidades.js';
import { nombreDeUnidad, unidadesDeCompra } from '../lib/unidades.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function BrandField({ value, onChange }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="field" data-tour="product-brand">
      <label htmlFor={id}>{t('productSale.brand', 'Marca')}</label>
      <input id={id} maxLength={80} value={value} placeholder={t('productSale.brandPlaceholder', 'Ej. Truper')} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/**
 * Los códigos se escriben o se escanean: el lector manda Enter y el campo queda listo para otro.
 *
 * @param {string} hint  otra explicación, cuando el producto se vende en varias unidades
 */
export function BarcodesField({ value, onChange, hint }) {
  const { t } = useTranslation();
  const id = useId();
  const [texto, setTexto] = useState('');
  const [error, setError] = useState(null);
  const agregar = () => {
    if (!texto.trim()) return;
    const r = sumarCodigos(value, texto);
    setError(r.error);
    if (r.error) return;
    onChange(r.codigos);
    setTexto('');
  };
  return (
    <div className="field">
      <label htmlFor={id}>{t('productSale.barcodes', 'Códigos de barras')}</label>
      <input id={id} className="mono" value={texto} autoComplete="off" aria-invalid={error ? true : undefined}
        placeholder={t('productSale.barcodesPlaceholder', 'Escribe o escanea…')}
        onChange={(e) => { setTexto(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); agregar(); } }}
        // Quien lo escribe y pasa al siguiente campo no tiene por qué saber del Enter.
        onBlur={agregar} />
      {value.length > 0 && (
        <ul className="promo-products">
          {value.map((c) => (
            <li key={c} className="badge-m3">
              <span className="mono">{c}</span>
              <button type="button" className="promo-product-remove" aria-label={t('productSale.removeBarcode', 'Quitar el código {{code}}', { code: c })}
                onClick={() => onChange(value.filter((x) => x !== c))}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      <span className="cfg-hint" role={error ? 'alert' : undefined}>
        {error === 'largo' ? t('productSale.barcodeLong', 'Un código admite hasta 64 caracteres.')
          : error === 'muchos' ? t('productSale.barcodeMany', 'Un producto admite hasta 20 códigos.')
            : hint ?? t('productSale.barcodesHint', 'Puede tener varios. Con cualquiera sale en la caja.')}
      </span>
    </div>
  );
}

/**
 * «Se vende de a».
 *
 * @param {string|null} value   lo escrito; nulo = el de la unidad de medida
 * @param {number} porDefecto   el de la unidad de medida
 * @param {string} hint         otra explicación, si no es la ficha de un producto
 */
export function SellStepField({ value, porDefecto = 1, onChange, hint }) {
  const { t } = useTranslation();
  const id = useId();
  const texto = value ?? String(porDefecto);
  const paso = leerPaso(texto);
  return (
    <div className="field" data-tour="sell-step">
      <label htmlFor={id}>{t('productSale.sellStep', 'Se vende de a')}</label>
      <input id={id} className="mono" inputMode="decimal" maxLength={12} value={texto} aria-invalid={paso == null ? true : undefined}
        onChange={(e) => onChange(e.target.value)} />
      <span className="cfg-hint" role={paso == null ? 'alert' : undefined}>
        {paso == null ? t('productSale.sellStepInvalid', 'Escribe un número mayor que cero, con hasta 3 decimales.')
          : paso === 1 ? t('productSale.sellStepWhole', 'Solo enteros: 1, 2, 3… Para vender medio metro, escribe 0.5.')
            : t('productSale.sellStepExample', 'Se puede vender {{ejemplo}}', { ejemplo: ejemploDePaso(paso) })}
        {hint ? <> {hint}</> : null}
      </span>
    </div>
  );
}

/** La explicación de los códigos del producto: si se vende en varias unidades, son los de la unidad de la existencia. */
export function hintDeCodigos(form, t) {
  return form.itemType === 'sellable' && form.saleUnits.length
    ? t('productSale.barcodesBaseHint', 'Con ellos entra 1 {{unit}} en la caja. Los de las demás unidades van en «Cómo se vende».', { unit: nombreDeUnidad(form.unit, t) })
    : undefined;
}

/**
 * «Precio por volumen» de una unidad: desde tal cantidad, a tal precio, para todos los clientes.
 *
 * @param {object[]} value  las filas, ver nuevoVolumen
 * @param {string} unit     en qué unidad se cuenta la cantidad
 */
function VolumePricesField({ value, unit, onChange }) {
  const { t } = useTranslation();
  const poner = (key, cambio) => onChange(value.map((v) => (v.key === key ? { ...v, ...cambio } : v)));
  return (
    <div className="volume-prices" role="group" aria-label={t('productSale.volumeOf', 'Precio por volumen de {{unit}}', { unit })}>
      {value.map((v) => (
        <div key={v.key} className="volume-price">
          <label>
            {t('productSale.volumeFrom', 'Desde')}
            <input className="field-input mono" inputMode="decimal" maxLength={12} value={v.min} placeholder="12" aria-label={t('productSale.volumeFromOf', 'Desde qué cantidad de {{unit}}', { unit })}
              aria-invalid={v.min !== '' && leerPaso(v.min) == null ? true : undefined} onChange={(e) => poner(v.key, { min: e.target.value })} />
          </label>
          <label>
            Q
            <input className="field-input mono" inputMode="decimal" maxLength={14} value={v.price} placeholder="0.00" aria-label={t('productSale.volumePriceOf', 'Precio de cada {{unit}} desde esa cantidad', { unit })}
              onChange={(e) => poner(v.key, { price: e.target.value })} />
          </label>
          <button type="button" className="icon-btn sm" aria-label={t('productSale.removeVolume', 'Quitar este precio por volumen')}
            onClick={() => onChange(value.filter((x) => x.key !== v.key))}><Icon name="x" size={16} /></button>
        </div>
      ))}
      {value.length < MAX_VOLUMEN && (
        <button type="button" className="pos-link" aria-label={t('productSale.addVolumeOf', 'Agregar precio por volumen de {{unit}}', { unit })}
          onClick={() => onChange([...value, nuevoVolumen()])}>
          <Icon name="plus" size={16} /> {value.length ? t('productSale.addVolumeMore', 'Otra cantidad') : t('productSale.addVolume', 'Precio por volumen')}
        </button>
      )}
    </div>
  );
}

/**
 * «Cómo se vende»: la unidad de la existencia y las demás en que también se vende.
 *
 * @param {object}   form      la ficha: { unit, price, purchaseUnit, purchaseFactor, saleUnits, saleUnitsOff, volumePrices }
 * @param {object[]} unidades  el catálogo de unidades de medida
 * @param {Function} onChange  recibe lo que cambia de la ficha
 */
export function SaleUnitsField({ form, unidades, onChange }) {
  const { t } = useTranslation();
  const id = useId();
  const { saleUnits, saleUnitsOff = [], volumePrices = [] } = form;
  const base = nombreDeUnidad(form.unit, t);
  const compra = unidadDeCompraParaVender(form);
  const lleno = saleUnits.length >= MAX_UNIDADES;
  const agregar = (u) => onChange({ saleUnits: [...saleUnits, u] });
  const poner = (key, cambio) => onChange({ saleUnits: saleUnits.map((u) => (u.key === key ? { ...u, ...cambio } : u)) });
  const proponer = (key) => onChange({ saleUnits: saleUnits.map((u) => ({ ...u, preferred: u.key === key })) });
  const reactivar = (u) => onChange({ saleUnits: [...saleUnits, u], saleUnitsOff: saleUnitsOff.filter((x) => x.key !== u.key) });
  const propuesta = (key, activa, nombre) => (
    <label className="sale-unit-pick">
      <input type="radio" name={`${id}-propone`} checked={activa} onChange={() => proponer(key)}
        aria-label={t('productSale.proposesOf', 'La caja propone {{unit}}', { unit: nombre })} />
      {t('productSale.proposes', 'La propone la caja')}
    </label>
  );

  return (
    <section className="sale-units" aria-labelledby={`${id}-t`} data-tour="sale-units">
      <div>
        <h4 id={`${id}-t`} className="sale-units-title">{t('productSale.howSold', 'Cómo se vende')}</h4>
        <p className="cfg-hint">
          {saleUnits.length === 0
            ? t('productSale.onlyBase', 'Solo por {{unit}}. Si también lo vendes por caja, quintal o rollo, agrégalo aquí.', { unit: base })
            : t('productSale.baseRule', 'La existencia se lleva en {{unit}}, que debe ser la unidad más pequeña que vendes. Las demás dicen cuántas de esas traen.', { unit: base })}
        </p>
      </div>

      {saleUnits.length > 0 && (
        <div className="sale-unit sale-unit-base">
          <span className="sale-unit-name">{base} <span className="badge-m3">{t('productSale.stockUnit', 'existencia')}</span></span>
          <span className="mono">{Q(form.price)}</span>
          {propuesta(null, !saleUnits.some((u) => u.preferred), base)}
        </div>
      )}

      <VolumePricesField value={volumePrices} unit={base} onChange={(v) => onChange({ volumePrices: v })} />

      {saleUnits.map((u, i) => {
        const nombre = u.name.trim() || t('productSale.unitN', 'Unidad {{n}}', { n: i + 2 });
        const trae = leerTrae(u.factor);
        const aviso = avisoDeUnidad(u);
        const campo = (k) => `${id}-${u.key}-${k}`;
        return (
          <div key={u.key} className="sale-unit" role="group" aria-label={nombre}>
            <div className="field">
              <label htmlFor={campo('n')}>{t('productSale.unit', 'Unidad')}</label>
              <input id={campo('n')} list={`${id}-l`} maxLength={40} value={u.name} placeholder={t('productSale.unitPlaceholder', 'Quintal, Caja…')}
                onChange={(e) => poner(u.key, {
                  name: e.target.value, ...(u.pasoPropio ? null : { sellStep: String(pasoDeUnidad(unidades, e.target.value)) }),
                })} />
            </div>
            <div className="field">
              <label htmlFor={campo('f')}>{t('productSale.brings', 'Trae ({{unit}})', { unit: base })}</label>
              <input id={campo('f')} className="mono" inputMode="decimal" maxLength={14} value={u.factor} placeholder="100"
                aria-invalid={u.factor !== '' && trae == null ? true : undefined} onChange={(e) => poner(u.key, { factor: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={campo('p')}>{t('productSale.price', 'Precio (Q)')}</label>
              <input id={campo('p')} className="mono" inputMode="decimal" maxLength={14} value={u.price}
                placeholder={trae ? precioPorTrae(form.price, u.factor).toFixed(2) : '0.00'} onChange={(e) => poner(u.key, { price: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={campo('s')}>{t('productSale.sellStep', 'Se vende de a')}</label>
              <input id={campo('s')} className="mono" inputMode="decimal" maxLength={12} value={u.sellStep}
                aria-invalid={leerPaso(u.sellStep) == null ? true : undefined}
                onChange={(e) => poner(u.key, { sellStep: e.target.value, pasoPropio: true })} />
            </div>
            <div className="sale-unit-codes">
              <BarcodesField value={u.barcodes} onChange={(v) => poner(u.key, { barcodes: v })}
                hint={t('productSale.unitBarcodesHint', 'Al escanearlo entra 1 {{unit}}.', { unit: nombre })} />
            </div>
            <VolumePricesField value={u.volumePrices} unit={nombre} onChange={(v) => poner(u.key, { volumePrices: v })} />
            <div className="sale-unit-foot">
              {propuesta(u.key, u.preferred, nombre)}
              <button type="button" className="pos-link danger" aria-label={t('productSale.removeUnit', 'Quitar {{unit}}', { unit: nombre })}
                onClick={() => onChange({ saleUnits: saleUnits.filter((x) => x.key !== u.key) })}>
                <Icon name="trash" size={16} /> {t('common.remove', 'Quitar')}
              </button>
            </div>
            {aviso && (
              <div className="cfg-note warn sale-unit-note" role="status"><Icon name="alert" size={16} />
                {aviso.key === 'redondea'
                  ? t('productSale.rounds', 'No cuadra: vender {{paso}} {{name}} saca {{sale}} {{unit}} y la existencia guarda 3 decimales, así que descuenta {{queda}}. Conviene llevar la existencia en una unidad más pequeña.', { paso: mostrarCantidad(leerPaso(u.sellStep)), name: nombre, sale: aviso.sale, queda: aviso.queda, unit: base })
                  : t('productSale.smaller', '{{name}} es más pequeña que {{unit}}. Conviene llevar la existencia en {{name}}.', { name: nombre, unit: base })}
              </div>
            )}
          </div>
        );
      })}

      <datalist id={`${id}-l`}>
        {unidadesDeCompra(unidades, { unit: form.unit }, t).map((u) => <option key={u.id} value={u.id} />)}
      </datalist>
      <div className="sale-units-add">
        <Button type="button" size="sm" icon="plus" disabled={lleno} onClick={() => agregar(nuevaUnidad())}>
          {t('productSale.addUnit', 'Agregar unidad de venta')}
        </Button>
        {compra && (
          <Button type="button" size="sm" variant="ghost" disabled={lleno}
            onClick={() => agregar(nuevaUnidad({ ...compra, sellStep: String(pasoDeUnidad(unidades, compra.name)) }))}>
            {t('productSale.copyPurchase', 'Vender también por {{name}} ({{n}} {{unit}})', { name: compra.name, n: mostrarCantidad(compra.factor), unit: base })}
          </Button>
        )}
        {saleUnitsOff.filter((u) => !saleUnits.some((x) => x.name.trim().toLowerCase() === u.name.toLowerCase())).map((u) => (
          <Button key={u.key} type="button" size="sm" variant="ghost" disabled={lleno} onClick={() => reactivar(u)}>
            {t('productSale.reactivate', 'Volver a vender por {{name}}', { name: u.name })}
          </Button>
        ))}
      </div>
    </section>
  );
}
