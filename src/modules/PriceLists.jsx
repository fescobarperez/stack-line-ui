// Stackline — Listas de precios
// Una lista («Mayorista») es un porcentaje bajo el precio público, y puede tener
// precio propio en algunos productos. Se asigna en la ficha del cliente; qué se
// cobra lo decide el ERP (PriceService): de los que le tocan, el más bajo.
import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from '../components/Autocomplete.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import Icon from '../components/Icon.jsx';
import ProductPicker from '../components/ProductPicker.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Switch from '../components/Switch.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { listProducts } from '../api/catalog.js';
import { createPriceList, deleteOwnPrice, deletePriceList, setOwnPrice, updatePriceList } from '../api/priceLists.js';
import { useOwnPrices, usePriceLists } from '../hooks/usePriceLists.js';
import { centavos, leerCantidad } from '../lib/cantidades.js';
import { precioPorTrae } from '../lib/fichaVenta.js';
import { nombreDeUnidad } from '../lib/unidades.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 })} %`;
/** El porcentaje escrito; vacío = 0, y nulo si no sirve: de 0 a menos de 100. */
const leerPct = (texto) => {
  const n = String(texto).trim() === '' ? 0 : leerCantidad(texto);
  return n != null && n < 100 ? n : null;
};
const conDescuento = (precio, porciento) => centavos(precio * (1 - Number(porciento || 0) / 100));

function EstadoDeLista({ list }) {
  const { t } = useTranslation();
  return <StatusBadge tone={list.active ? 'success' : 'neutral'}>{list.active ? t('priceLists.active', 'Activa') : t('priceLists.inactive', 'Desactivada')}</StatusBadge>;
}

// ── Nueva lista, o cambiar una ───────────────────────────────────────────────
function ListModal({ list, onSave, onClose }) {
  const { t } = useTranslation();
  const id = useId();
  const [form, setForm] = useState({ name: list?.name ?? '', percentOff: list ? String(Number(list.percentOff)) : '', active: list?.active ?? true });
  const [saving, setSaving] = useState(false);
  const porciento = leerPct(form.percentOff);
  const valida = form.name.trim() !== '' && porciento != null;
  const guardar = async () => {
    if (!valida || saving) return;
    setSaving(true);
    try { await onSave({ name: form.name.trim(), percentOff: porciento, active: form.active }); } finally { setSaving(false); }
  };

  useTourScreen({
    conDatos: valida && porciento > 0,
    ponerDatos: () => setForm((f) => ({ ...f, name: f.name.trim() ? f.name : t('tour.pricelists.sampleNew', 'Contratista'), percentOff: porciento > 0 ? f.percentOff : '8' })),
    guardarLista: guardar,
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal modal-sm" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        <div className="modal-head">
          <h3>{list ? t('priceLists.edit', 'Editar lista de precios') : t('priceLists.new', 'Nueva lista')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body price-list-form" data-tour="plist-form">
          <div className="field">
            <label htmlFor={`${id}-n`}>{t('common.name', 'Nombre')}</label>
            <input id={`${id}-n`} autoFocus maxLength={60} value={form.name} placeholder={t('priceLists.namePlaceholder', 'Ej. Mayorista')}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="field">
            <label htmlFor={`${id}-p`}>{t('priceLists.percentOff', 'Rebaja sobre el precio público (%)')}</label>
            <input id={`${id}-p`} className="mono" inputMode="decimal" maxLength={6} value={form.percentOff} placeholder="0" aria-invalid={porciento == null ? true : undefined}
              onChange={(e) => setForm((f) => ({ ...f, percentOff: e.target.value }))} />
            <span className="cfg-hint" role={porciento == null ? 'alert' : undefined}>
              {porciento == null ? t('priceLists.percentInvalid', 'Escribe un número de 0 a menos de 100.')
                : porciento > 0 ? t('priceLists.percentExample', 'Lo que cuesta {{a}} sale en {{b}}. Vale para todos los productos, menos los que tengan precio propio.', { a: Q(100), b: Q(conDescuento(100, porciento)) })
                  : t('priceLists.percentZero', 'Con 0, solo cuentan los productos a los que les pongas precio propio.')}
            </span>
          </div>
          {list && (
            <Switch checked={form.active} onChange={(active) => setForm((f) => ({ ...f, active }))}>
              {t('priceLists.activeHint', 'Activa. Al desactivarla, sus clientes pagan el precio público.')}
            </Switch>
          )}
        </div>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button type="submit" icon="check" variant="accent" disabled={!valida || saving} data-tour="plist-save">{t('common.save', 'Guardar')}</Button>
        </div>
      </form>
    </div>
  );
}

// ── Una lista: sus precios propios ───────────────────────────────────────────
const SIN_PRECIO = { producto: null, unidad: '', price: '' };

/** En qué se vende el elegido y cuánto cuesta para todos; de uno de la tabla ya se sabe. */
function publicoDe({ producto, unidad }) {
  if (!producto) return null;
  if (producto.publicPrice != null) return Number(producto.publicPrice);
  const u = unidad === '' ? null : (producto.saleUnits ?? []).find((x) => String(x.id) === unidad);
  return u ? Number(u.price ?? precioPorTrae(producto.price, u.factor)) : Number(producto.price || 0);
}

function ListDrawer({ list, onClose, onEdit, onDelete, onChanged, pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const id = useId();
  const [buscar, setBuscar] = useState('');
  const propios = useOwnPrices(list.id, buscar);
  const [form, setForm] = useState(SIN_PRECIO);
  const [saving, setSaving] = useState(false);
  const { producto } = form;
  const editando = producto?.publicPrice != null;
  const unidades = editando ? [] : (producto?.saleUnits ?? []).filter((u) => u.active !== false);
  const publico = publicoDe(form);
  const price = leerCantidad(form.price);
  const alto = producto != null && price != null && price > publico;
  const listo = producto != null && centavos(price) > 0 && !alto;

  const guardar = async () => {
    if (!listo || saving) return;
    setSaving(true);
    try {
      await setOwnPrice(list.id, { productId: producto.id, saleUnitId: form.unidad === '' ? null : Number(form.unidad), price: centavos(price) });
      pushToast?.(t('priceLists.priceSaved', 'Precio de «{{name}}» guardado', { name: producto.name }), 'success');
      setForm(SIN_PRECIO);
      propios.reload();
      onChanged();
    } catch (err) {
      pushToast?.(t('priceLists.priceFailed', 'No se pudo guardar el precio: ') + err.message, 'danger');
    } finally { setSaving(false); }
  };
  const quitar = async (x) => {
    const ok = await confirm({
      title: t('priceLists.removePriceTitle', '¿Quitar el precio propio?'),
      message: t('priceLists.removePriceText', '«{{name}}» vuelve a {{price}}, el precio con la rebaja de la lista.', { name: x.productName, price: Q(x.percentPrice) }),
      confirmLabel: t('common.remove', 'Quitar'),
    });
    if (!ok) return;
    try {
      await deleteOwnPrice(list.id, x.id);
      propios.reload();
      onChanged();
    } catch (err) {
      pushToast?.(t('priceLists.removePriceFailed', 'No se pudo quitar: ') + err.message, 'danger');
    }
  };
  const cambiar = (x) => setForm({
    producto: { id: x.productId, name: x.productName, sku: x.sku, unit: x.unit, publicPrice: x.publicPrice }, unidad: x.saleUnitId == null ? '' : String(x.saleUnitId), price: String(x.price),
  });

  useTourScreen({
    conPropio: listo,
    ponerPropio: () => listProducts({ size: 1, itemType: 'sellable' }).then((r) => {
      const p = r?.content?.[0];
      if (p) setForm({ producto: p, unidad: '', price: String(centavos(Number(p.price) * 0.8)) });
    }),
    guardarPropio: guardar,
  });

  return (
    <div className="drawer-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="drawer price-list-drawer" data-tour="plist-card">
        <div className="drawer-head">
          <div>
            <div className="drawer-title">{list.name}</div>
            <div className="price-list-badges">
              <span className="badge-m3 primary">{list.percentOff > 0 ? t('priceLists.off', '{{pct}} menos', { pct: pct(list.percentOff) }) : t('priceLists.onlyOwn', 'Solo precios propios')}</span>
              <EstadoDeLista list={list} />
              <span className="badge-m3 neutral">{t('priceLists.clientsCount', '{{count}} clientes', { count: list.clients })}</span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="drawer-body price-list-body">
          {!list.active && (
            <div className="cfg-note warn"><Icon name="alert" size={16} />{t('priceLists.inactiveNote', 'Está desactivada: sus clientes pagan el precio público.')}</div>
          )}
          <section className="price-own" data-tour="plist-own">
            <h4>{t('priceLists.own', 'Precios propios')}</h4>
            <p className="cfg-hint">{t('priceLists.ownHint', 'Para los productos que no van con la rebaja de la lista. El precio que pongas aquí la reemplaza.')}</p>
            <div className="price-own-form">
              <div className="price-own-product">
                {editando ? <div className="price-own-fixed">{producto.name} <span className="muted">/ {nombreDeUnidad(producto.unit, t)}</span></div> : (
                  <ProductPicker key={producto ? 'elegido' : 'vacio'} value={producto ? String(producto.id) : ''} selected={producto} itemType="sellable" placeholder={t('priceLists.pickProduct', 'Producto…')}
                    onPick={(p) => setForm({ ...SIN_PRECIO, producto: p })} />
                )}
              </div>
              {unidades.length > 0 && (
                <Autocomplete value={form.unidad} onChange={(v) => setForm((f) => ({ ...f, unidad: v == null ? '' : String(v) }))} allowClear={false}
                  options={[{ id: '', name: nombreDeUnidad(producto.unit, t) }, ...unidades.map((u) => ({ id: String(u.id), name: nombreDeUnidad(u.name, t) }))]}
                  aria-label={t('productSale.unit', 'Unidad')} />
              )}
              <label className="price-own-price" htmlFor={`${id}-precio`}>
                Q <input id={`${id}-precio`} className="mono" inputMode="decimal" maxLength={14} value={form.price} placeholder="0.00" aria-label={t('priceLists.ownPrice', 'Precio propio')}
                  aria-invalid={alto ? true : undefined} disabled={!producto} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(); } }} />
              </label>
              {editando && <Button type="button" variant="ghost" onClick={() => setForm(SIN_PRECIO)}>{t('common.cancel', 'Cancelar')}</Button>}
              <Button type="button" icon="check" variant="accent" disabled={!listo || saving} onClick={guardar} data-tour="plist-own-save">{t('common.save', 'Guardar')}</Button>
            </div>
            {producto && (
              <span className="cfg-hint" role={alto ? 'alert' : undefined}>
                {alto ? t('priceLists.tooHigh', 'El precio público es {{price}}: uno más alto no se cobraría, porque siempre se cobra el más bajo.', { price: Q(publico) })
                  : t('priceLists.compare', 'Público {{price}} · con la rebaja de la lista {{list}}', { price: Q(publico), list: Q(conDescuento(publico, list.percentOff)) })}
              </span>
            )}
          </section>
          {(propios.total > 0 || buscar) && (
            <div className="search-wrap price-own-search">
              <Icon name="search" className="icon" size={13} />
              <input className="search-input" value={buscar} onChange={(e) => setBuscar(e.target.value)}
                placeholder={t('priceLists.searchOwn', 'Buscar entre los precios propios')} aria-label={t('priceLists.searchOwn', 'Buscar entre los precios propios')} />
            </div>
          )}
          <DataTable rows={propios.items} rowKey={(x) => x.id} density="compact" loading={propios.loading} remote={propios.remote} pageSize={12} onRowClick={cambiar}
            emptyIcon="tag" empty={propios.error ? t('priceLists.ownFailed', 'No se pudieron traer: ') + propios.error.message
              : buscar ? t('common.noMatches', 'Sin coincidencias') : t('priceLists.ownEmpty', 'Ninguno: todos los productos llevan la rebaja de la lista.')}
            columns={[
              { key: 'productName', header: t('common.product', 'Producto'), card: 'title', render: (x) => <span className="nm">{x.productName}<span className="muted price-own-unit"> / {nombreDeUnidad(x.unit, t)}</span></span> },
              { key: 'publicPrice', header: t('priceLists.public', 'Público'), align: 'right', render: (x) => <span className="num muted">{Q(x.publicPrice)}</span> },
              { key: 'price', header: t('priceLists.inList', 'En la lista'), align: 'right', card: 'amount', render: (x) => <strong className="num">{Q(x.price)}</strong> },
            ]}
            actions={(x) => <Button variant="icon" icon="trash" title={t('priceLists.removeOwn', 'Quitar el precio propio de {{name}}', { name: x.productName })} onClick={() => quitar(x)} />} />
        </div>
        <div className="drawer-foot">
          <Button icon="trash" variant="ghost" onClick={onDelete}>{t('common.delete', 'Eliminar')}</Button>
          <Button icon="edit" variant="accent" onClick={onEdit}>{t('common.edit', 'Editar')}</Button>
        </div>
      </div>
    </div>
  );
}

// ── Pantalla ─────────────────────────────────────────────────────────────────
export default function PriceLists({ pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { items: lists, loading, error, reload } = usePriceLists();
  const [abierta, setAbierta] = useState(null);   // id de la lista que se ve
  const [form, setForm] = useState(null);         // { list } mientras se crea (list nulo) o se cambia una
  const lista = lists.find((l) => l.id === abierta) ?? null;

  const guardar = async (datos) => {
    try {
      const r = form.list ? await updatePriceList(form.list.id, datos) : await createPriceList(datos);
      setForm(null);
      pushToast?.(t('priceLists.saved', 'Lista «{{name}}» guardada', { name: r.name }), 'success');
      await reload();
    } catch (err) {
      pushToast?.(t('priceLists.saveFailed', 'No se pudo guardar la lista: ') + err.message, 'danger');
    }
  };
  const eliminar = async (l) => {
    const ok = await confirm({
      title: t('priceLists.deleteTitle', '¿Eliminar la lista «{{name}}»?', { name: l.name }),
      message: t('priceLists.deleteText', 'Se borran también sus precios propios. No se puede deshacer.'), confirmLabel: t('common.delete', 'Eliminar'), danger: true,
    });
    if (!ok) return;
    try {
      await deletePriceList(l.id);
      setAbierta(null);
      pushToast?.(t('priceLists.deleted', 'Lista «{{name}}» eliminada', { name: l.name }), 'success');
      await reload();
    } catch (err) {
      pushToast?.(t('priceLists.deleteFailed', 'No se pudo eliminar: ') + err.message, 'danger');
    }
  };

  // Para el recorrido guiado (tours/pricelists.js); el diálogo y la lista abierta publican lo suyo.
  useTourScreen({
    busy: Boolean(form || lista),
    creando: Boolean(form),
    viendo: Boolean(lista),
    nuevaLista: () => setForm({ list: null }),
    cancelarLista: () => setForm(null),
    abrirLista: () => { if (lists[0]) setAbierta(lists[0].id); },
    cerrarLista: () => setAbierta(null),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('priceLists.title', 'Listas de precios')}</h1>
          <div className="page-subtitle">{t('priceLists.subtitle', 'Precios más bajos para ciertos clientes. La lista se elige en la ficha del cliente, y la caja y las cotizaciones la aplican solas.')}</div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" data-tour="plist-new" onClick={() => setForm({ list: null })}>{t('priceLists.new', 'Nueva lista')}</Button>
        </div>
      </div>

      <DataTable data-tour="plist-list" rows={lists} rowKey={(l) => l.id} loading={loading} onRowClick={(l) => setAbierta(l.id)}
        emptyIcon="tag" empty={error ? t('priceLists.loadFailed', 'No se pudieron traer las listas: ') + error.message
          : t('priceLists.empty', 'Todavía no tienes listas: todos tus clientes pagan el precio público.')}
        columns={[
          { key: 'name', header: t('common.name', 'Nombre'), sortable: true, card: 'title', render: (l) => <span className="nm">{l.name}</span> },
          { key: 'percentOff', header: t('priceLists.discount', 'Rebaja'), align: 'right', sortable: true, render: (l) => <span className="num">{l.percentOff > 0 ? pct(l.percentOff) : '—'}</span> },
          { key: 'ownPrices', header: t('priceLists.own', 'Precios propios'), align: 'right', sortable: true, render: (l) => <span className="num">{l.ownPrices.toLocaleString('es-GT')}</span> },
          { key: 'clients', header: t('nav.clients', 'Clientes'), align: 'right', sortable: true, render: (l) => <span className="num">{l.clients.toLocaleString('es-GT')}</span> },
          { key: 'active', header: t('common.status', 'Estado'), align: 'center', card: 'badge', render: (l) => <EstadoDeLista list={l} /> },
        ]} />

      {lista && (
        <ListDrawer key={lista.id} list={lista} pushToast={pushToast} onChanged={reload} onClose={() => setAbierta(null)}
          onEdit={() => setForm({ list: lista })} onDelete={() => eliminar(lista)} />
      )}
      {form && <ListModal list={form.list} onSave={guardar} onClose={() => setForm(null)} />}
    </div>
  );
}
