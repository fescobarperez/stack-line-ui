// Stackline — Asistente: compra leída de la foto de una factura.
//
// Pinta la ÚLTIMA purchase_preview tal como llega: el proveedor reconocido,
// cada renglón con el producto que le toca (existente, nuevo u omitido),
// impuestos y totales calculados por el ERP. Aquí no se suma nada: corregir
// manda los cambios al agente (compra_editar) y vuelve la vista previa nueva.
//
// Registrar es una escritura: el primer clic pide confirmación en el propio
// botón, igual que enviar una cotización. El agente la vuelve a pasar por su
// compuerta (vista previa anterior, sin cambios desde entonces, tope).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import ImageViewer from '../components/ImageViewer.jsx';
import PdfViewer from '../components/PdfViewer.jsx';
import { verAdjunto, verRespaldoCompra } from '../api/agent.js';

const NUEVO = '__nuevo';
const OMITIR = '__omitir';

/** El formulario de corrección, a partir de la tarjeta. */
export function formularioDesde(compra) {
  return {
    supplierName: compra.supplier?.name ?? '',
    supplierNit: compra.supplier?.nit ?? '',
    docNumber: compra.doc_number ?? '',
    felAuthorization: compra.fel_authorization ?? '',
    invoiceDate: compra.invoice_date ?? '',
    dueDate: compra.due_date ?? '',
    branchId: compra.branch_id != null ? String(compra.branch_id) : '',
    lines: (compra.lines ?? []).map((l) => ({
      index: l.index,
      producto: l.action === 'skip' ? OMITIR : l.action === 'new' ? NUEVO : l.product_id != null ? String(l.product_id) : '',
      nuevoNombre: l.action === 'new' ? (l.product_name ?? '') : (l.description ?? ''),
      qty: l.qty != null ? String(l.qty) : '',
      unitPrice: l.unit_price != null ? String(l.unit_price) : '',
      lot: l.lot ?? '',
      expiry: l.expiry ?? '',
    })),
  };
}

const igualNumero = (a, b) => {
  const x = Number(String(a ?? '').replace(',', '.'));
  const y = Number(String(b ?? '').replace(',', '.'));
  return Number.isFinite(x) && Number.isFinite(y) ? x === y : String(a ?? '') === String(b ?? '');
};

/**
 * Lo que cambió respecto a la tarjeta, como lo espera la acción
 * `compra_editar`. Solo viaja lo tocado: así no se pisa nada que el usuario
 * no quiso cambiar. Devuelve null si no hay cambios.
 */
export function cambiosDelFormulario(compra, f, nombres = {}) {
  const base = formularioDesde(compra);
  const p = {};
  if (f.supplierName.trim() !== base.supplierName || f.supplierNit.trim() !== base.supplierNit) {
    // Nombre o NIT a mano: el ERP lo vuelve a reconocer por NIT o lo da de alta.
    p.supplier_name = f.supplierName.trim();
    p.supplier_nit = f.supplierNit.trim();
  }
  if (f.docNumber.trim() !== base.docNumber) p.doc_number = f.docNumber.trim();
  if (f.felAuthorization.trim() !== base.felAuthorization) p.fel_authorization = f.felAuthorization.trim();
  if (f.invoiceDate !== base.invoiceDate) p.invoice_date = f.invoiceDate;
  if (f.dueDate !== base.dueDate) p.due_date = f.dueDate;
  if (f.branchId !== base.branchId && f.branchId) p.branch_id = Number(f.branchId);

  const lines = [];
  f.lines.forEach((l, i) => {
    const o = base.lines[i];
    if (!o) return;
    const c = {};
    if (l.producto !== o.producto || (l.producto === NUEVO && l.nuevoNombre.trim() !== o.nuevoNombre)) {
      if (l.producto === OMITIR) c.skip = true;
      else if (l.producto === NUEVO) c.new_name = l.nuevoNombre.trim();
      else if (l.producto) {
        c.product_id = Number(l.producto);
        if (nombres[l.producto]) c.product_name = nombres[l.producto];
      }
    }
    // «2,5» se manda como «2.5»: el agente lee punto decimal.
    if (!igualNumero(l.qty, o.qty)) c.qty = String(l.qty).trim().replace(',', '.');
    if (!igualNumero(l.unitPrice, o.unitPrice)) c.unit_price = String(l.unitPrice).trim().replace(',', '.');
    if (l.lot.trim() !== o.lot) c.lot = l.lot.trim();
    if (l.expiry !== o.expiry) c.expiry = l.expiry;
    if (Object.keys(c).length) lines.push({ index: l.index, ...c });
  });
  if (lines.length) p.lines = lines;

  return Object.keys(p).length ? { version: compra.version, ...p } : null;
}

/** Badge del proveedor según lo reconoció el ERP. */
function EstadoProveedor({ estado }) {
  const { t } = useTranslation();
  if (estado === 'existing') return <span className="badge-m3 success">{t('assistant.purchase.supplierExisting', 'Registrado')}</span>;
  if (estado === 'new') return <span className="badge-m3 info">{t('assistant.purchase.supplierNew', 'Nuevo')}</span>;
  return <span className="badge-m3 danger">{t('assistant.purchase.supplierMissing', 'Falta')}</span>;
}

/** Cómo se eligió el producto, en una palabra. */
function comoSeEligio(t, match) {
  switch (match) {
    case 'codigo': return t('assistant.purchase.matchCode', 'por código');
    case 'proveedor': return t('assistant.purchase.matchSupplier', 'de este proveedor');
    case 'nombre': return t('assistant.purchase.matchName', 'por nombre');
    case 'usuario': return t('assistant.purchase.matchUser', 'elegido');
    default: return null;
  }
}

/** Si lo que bajó es un PDF: por su tipo o, si el servidor no lo dijo, por su firma. */
async function esBlobPdf(blob) {
  if (blob?.type) return blob.type === 'application/pdf';
  try { return (await blob.slice(0, 5).text()) === '%PDF-'; } catch { return false; }
}

/** Visor de la factura (foto o PDF): se baja con la sesión (no es un enlace público). */
function useVisorImagen() {
  const [imagen, setImagen] = useState(null);
  const url = useRef(null);
  const cerrar = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setImagen(null);
  };
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  const abrir = async (bajar, titulo, onError) => {
    try {
      const blob = await bajar();
      const pdf = await esBlobPdf(blob);
      cerrar();
      url.current = URL.createObjectURL(blob);
      setImagen({ src: url.current, titulo, pdf });
    } catch {
      onError?.();
    }
  };
  return { imagen, abrir, cerrar };
}

function Renglon({ l, pendiente, onElegir }) {
  const { t } = useTranslation();
  const como = comoSeEligio(t, l.match);
  return (
    <li className="assistant-line assistant-purchase-line">
      <div className="assistant-grow">
        <div className="body-medium">{l.description || t('assistant.purchase.noDescription', '(sin descripción)')}</div>
        <div className="assistant-code">
          {l.code ? `${l.code} · ` : ''}{l.qty_label} × {l.unit_price_label}
          {l.unit_cost_label && l.unit_cost_label !== l.unit_price_label
            ? ` · ${t('assistant.purchase.unitCost', 'costo {{cost}}', { cost: l.unit_cost_label })}`
            : ''}
        </div>

        <div className="assistant-purchase-product body-small">
          {l.action === 'existing' && (
            <>
              <Icon name="box" size={16} />
              <span>{l.product_name}{l.product_sku ? ` (${l.product_sku})` : ''}</span>
              {como && <span className="assistant-purchase-hint">· {como}</span>}
            </>
          )}
          {l.action === 'new' && (
            <>
              <span className="badge-m3 info">{t('assistant.purchase.newProduct', 'Producto nuevo')}</span>
              <span>{l.product_name}</span>
            </>
          )}
          {l.action === 'skip' && (
            <span className="badge-m3 neutral">{t('assistant.purchase.skipped', 'No entra a inventario')}</span>
          )}
          {l.action === 'missing' && (
            <span className="badge-m3 warning">{t('assistant.purchase.choose', 'Elija el producto')}</span>
          )}
        </div>

        {l.action === 'missing' && (
          <div className="assistant-purchase-options">
            {(l.candidates ?? []).map((c) => (
              <Button key={c.id} size="sm" variant="tonal" disabled={pendiente}
                onClick={() => onElegir({ index: l.index, product_id: c.id, product_name: c.name })}>
                {c.name}{c.sku ? ` · ${c.sku}` : ''}
              </Button>
            ))}
            <Button size="sm" icon="add" disabled={pendiente}
              onClick={() => onElegir({ index: l.index, new_name: l.description || l.product_name || '' })}>
              {t('assistant.purchase.createProduct', 'Crear producto')}
            </Button>
            <Button size="sm" variant="ghost" disabled={pendiente} onClick={() => onElegir({ index: l.index, skip: true })}>
              {t('assistant.purchase.skip', 'Omitir')}
            </Button>
          </div>
        )}

        {l.lot_control && l.lot_control !== 'none' && l.action !== 'skip' && (
          <div className="assistant-code">
            {t('assistant.purchase.lot', 'Lote')}: {l.lot || '—'}
            {(l.expiry || l.lot_control === 'lot_expiry') && ` · ${t('assistant.purchase.expiry', 'Vence')}: ${l.expiry || '—'}`}
          </div>
        )}
        {(l.problems ?? []).map((p, i) => (
          <div key={i} className="assistant-purchase-problem body-small">{p}</div>
        ))}
      </div>
      <span className="assistant-amount">{l.line_total_label}</span>
    </li>
  );
}

function Correccion({ compra, pendiente, onGuardar, onCancelar }) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => formularioDesde(compra));
  const forma = useRef(null);
  // Se abre al pie del panel: se trae a la vista para no corregir a ciegas.
  useEffect(() => { forma.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, []);
  const nombres = useMemo(() => {
    const m = {};
    (compra.lines ?? []).forEach((l) => {
      if (l.product_id != null) m[String(l.product_id)] = l.product_name;
      (l.candidates ?? []).forEach((c) => { m[String(c.id)] = c.name; });
    });
    return m;
  }, [compra]);
  const set = (campo, valor) => setF((x) => ({ ...x, [campo]: valor }));
  const setLinea = (i, campo, valor) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)) }));

  const guardar = (e) => {
    e.preventDefault();
    const cambios = cambiosDelFormulario(compra, f, nombres);
    if (cambios) onGuardar(cambios); else onCancelar();
  };

  return (
    <form ref={forma} className="assistant-card assistant-purchase-form" onSubmit={guardar}
      aria-label={t('assistant.purchase.editLabel', 'Corregir la compra')}>
      <div className="field-row">
        <div className="field">
          <label htmlFor="cmp-prov">{t('assistant.purchase.supplier', 'Proveedor')}</label>
          <input id="cmp-prov" value={f.supplierName} onChange={(e) => set('supplierName', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="cmp-nit">{t('assistant.purchase.nit', 'NIT')}</label>
          <input id="cmp-nit" className="mono" value={f.supplierNit} onChange={(e) => set('supplierNit', e.target.value)} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="cmp-doc">{t('assistant.purchase.docNumber', 'Serie y número')}</label>
          <input id="cmp-doc" className="mono" value={f.docNumber} onChange={(e) => set('docNumber', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="cmp-fel">{t('assistant.purchase.felAuthorization', 'Autorización FEL')}</label>
          <input id="cmp-fel" className="mono" value={f.felAuthorization} onChange={(e) => set('felAuthorization', e.target.value)} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="cmp-fecha">{t('assistant.purchase.invoiceDate', 'Fecha de la factura')}</label>
          {/* Nativo: el selector con portal cerraría el asistente al hacer clic en él. */}
          <input id="cmp-fecha" type="date" value={f.invoiceDate} onChange={(e) => set('invoiceDate', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="cmp-vence">{t('assistant.purchase.dueDate', 'Fecha de pago')}</label>
          <input id="cmp-vence" type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </div>
      </div>
      {(compra.branches ?? []).length > 1 && (
        <div className="field">
          <label htmlFor="cmp-suc">{t('assistant.purchase.branch', 'Sucursal que recibe')}</label>
          <select id="cmp-suc" value={f.branchId} onChange={(e) => set('branchId', e.target.value)}>
            {compra.branches.map((b) => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
          </select>
        </div>
      )}

      <ol className="assistant-purchase-edit-lines">
        {f.lines.map((l, i) => {
          const o = compra.lines[i];
          const opciones = [];
          if (o.product_id != null && o.action === 'existing') opciones.push({ id: String(o.product_id), name: o.product_name });
          (o.candidates ?? []).forEach((c) => {
            if (!opciones.some((x) => x.id === String(c.id))) opciones.push({ id: String(c.id), name: `${c.name}${c.sku ? ` · ${c.sku}` : ''}` });
          });
          return (
            <li key={l.index} className="assistant-purchase-edit-line">
              <div className="body-medium">{o.description || t('assistant.purchase.noDescription', '(sin descripción)')}</div>
              <div className="field">
                <label htmlFor={`cmp-prod-${i}`}>{t('assistant.purchase.product', 'Producto')}</label>
                <select id={`cmp-prod-${i}`} value={l.producto} onChange={(e) => setLinea(i, 'producto', e.target.value)}>
                  {!l.producto && <option value="">{t('assistant.purchase.choose', 'Elija el producto')}</option>}
                  {opciones.map((op) => <option key={op.id} value={op.id}>{op.name}</option>)}
                  <option value={NUEVO}>{t('assistant.purchase.createProduct', 'Crear producto')}</option>
                  <option value={OMITIR}>{t('assistant.purchase.skipped', 'No entra a inventario')}</option>
                </select>
              </div>
              {l.producto === NUEVO && (
                <div className="field">
                  <label htmlFor={`cmp-nuevo-${i}`}>{t('assistant.purchase.newProductName', 'Nombre del producto nuevo')}</label>
                  <input id={`cmp-nuevo-${i}`} value={l.nuevoNombre} onChange={(e) => setLinea(i, 'nuevoNombre', e.target.value)} />
                </div>
              )}
              {l.producto !== OMITIR && (
                <div className="field-row">
                  <div className="field">
                    <label htmlFor={`cmp-cant-${i}`}>{t('assistant.purchase.qty', 'Cantidad')}</label>
                    <input id={`cmp-cant-${i}`} className="mono" inputMode="decimal" value={l.qty} onChange={(e) => setLinea(i, 'qty', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`cmp-precio-${i}`}>{t('assistant.purchase.unitPrice', 'Precio unitario')}</label>
                    <input id={`cmp-precio-${i}`} className="mono" inputMode="decimal" value={l.unitPrice} onChange={(e) => setLinea(i, 'unitPrice', e.target.value)} />
                  </div>
                </div>
              )}
              {o.lot_control && o.lot_control !== 'none' && l.producto !== OMITIR && (
                <div className="field-row">
                  <div className="field">
                    <label htmlFor={`cmp-lote-${i}`}>{t('assistant.purchase.lot', 'Lote')}</label>
                    <input id={`cmp-lote-${i}`} className="mono" value={l.lot} onChange={(e) => setLinea(i, 'lot', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`cmp-exp-${i}`}>{t('assistant.purchase.expiry', 'Vence')}</label>
                    <input id={`cmp-exp-${i}`} type="date" value={l.expiry} onChange={(e) => setLinea(i, 'expiry', e.target.value)} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="assistant-purchase-hint body-small">
        {t('assistant.purchase.otherProductHint', '¿Es otro producto del inventario? Dígale a Tino cuál («el renglón 2 es el cemento gris») y él lo busca.')}
      </p>
      <div className="assistant-actions">
        <Button type="submit" variant="accent" icon="check" full disabled={pendiente}>
          {t('assistant.purchase.saveChanges', 'Guardar cambios')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancelar}>{t('common.cancel', 'Cancelar')}</Button>
      </div>
    </form>
  );
}

export default function PurchasePreview({ compra, pendiente, onEditar, onRegistrar, onDescartar, onAviso }) {
  const { t } = useTranslation();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const visor = useVisorImagen();
  const registrada = compra.status === 'registered';

  // Una vista previa nueva (otra versión) cierra la corrección y la confirmación.
  useEffect(() => { setCorrigiendo(false); setConfirmando(false); }, [compra.version, compra.status]);

  const avisoImagen = () => onAviso?.(t('assistant.purchase.imageGone', 'El archivo de la factura ya no está disponible.'), 'danger');
  const verImagen = () => (registrada
    ? visor.abrir(() => verRespaldoCompra(compra.invoice_id), compra.doc_number, avisoImagen)
    : visor.abrir(() => verAdjunto(compra.attachment_id), compra.doc_number, avisoImagen));

  const elegir = (linea) => onEditar({ version: compra.version, lines: [linea] });

  const visorImagen = visor.imagen && (
    // Esc en el visor solo lo cierra: no debe llegar al asistente (que se colapsaría).
    <span onKeyDown={(e) => e.stopPropagation()}>
      {visor.imagen.pdf
        ? <PdfViewer src={visor.imagen.src} title={visor.imagen.titulo} onClose={visor.cerrar} />
        : <ImageViewer src={visor.imagen.src} title={visor.imagen.titulo} onClose={visor.cerrar} />}
    </span>
  );

  if (registrada) {
    return (
      <>
        <div className="assistant-notice flush body-medium" role="status">
          <strong>{t('assistant.purchase.registered', 'Compra registrada')}</strong>
          <div>
            {t('assistant.purchase.registeredDetail', 'Factura {{doc}} de {{supplier}}', { doc: compra.doc_number, supplier: compra.supplier?.name })}
            {compra.supplier?.created ? ` ${t('assistant.purchase.supplierCreated', 'Se dio de alta el proveedor.')}` : ''}
          </div>
        </div>
        <section className="assistant-card assistant-quote assistant-purchase">
          <dl className="assistant-totals">
            {compra.purchase_order_number && (
              <>
                <dt>{t('assistant.purchase.receipt', 'Ingreso a bodega')}</dt>
                <dd className="assistant-amount">{compra.purchase_order_number}</dd>
              </>
            )}
            <dt>{t('assistant.purchase.receivedLines', 'Renglones a inventario')}</dt>
            <dd className="assistant-amount">{compra.received_lines}</dd>
            {compra.created_products > 0 && (
              <>
                <dt>{t('assistant.purchase.createdProducts', 'Productos nuevos')}</dt>
                <dd className="assistant-amount">{compra.created_products}</dd>
              </>
            )}
            <dt>{t('assistant.subtotal', 'Subtotal')}</dt>
            <dd className="assistant-amount">{compra.subtotal_label}</dd>
            <dt>{t('assistant.purchase.taxes', 'Impuestos')}</dt>
            <dd className="assistant-amount">{compra.tax_total_label}</dd>
            <dt className="grand">{t('assistant.total', 'Total')}</dt>
            <dd className="assistant-amount grand">{compra.total_label}</dd>
          </dl>
          {compra.created_products > 0 && (
            <p className="assistant-estimate body-small">
              {t('assistant.purchase.createdHint', 'Los productos nuevos quedaron sin precio de venta, pendientes de revisión en Inventario.')}
            </p>
          )}
        </section>
        <div className="assistant-actions">
          <Button icon="visibility" onClick={verImagen}>{t('assistant.purchase.viewInvoice', 'Ver factura')}</Button>
        </div>
        {visorImagen}
      </>
    );
  }

  const lineas = compra.lines ?? [];
  const errores = compra.errors ?? [];
  const avisos = compra.warnings ?? [];

  return (
    <>
      <section className="assistant-card assistant-quote assistant-purchase" aria-label={t('assistant.purchase.title', 'Compra en revisión')}>
        <header className="assistant-quote-head">
          <div className="assistant-grow">
            <div className="body-medium"><strong>{compra.supplier?.name || t('assistant.purchase.noSupplier', '(sin proveedor)')}</strong></div>
            <div className="assistant-code">
              {t('assistant.purchase.nit', 'NIT')} {compra.supplier?.nit || '—'} · {compra.doc_number || t('assistant.purchase.noDoc', 'sin número')}
            </div>
            <div className="assistant-code">
              {compra.invoice_date || '—'}
              {compra.due_date ? ` · ${t('assistant.purchase.payBy', 'pago {{date}}', { date: compra.due_date })}` : ''}
              {(compra.branches ?? []).find((b) => b.id === compra.branch_id)?.name
                ? ` · ${(compra.branches ?? []).find((b) => b.id === compra.branch_id).name}` : ''}
            </div>
          </div>
          <EstadoProveedor estado={compra.supplier?.status} />
        </header>

        {(compra.read_quality === 'baja' || compra.read_notes) && (
          <p className="assistant-estimate body-small">
            {compra.read_quality === 'baja' && `${t('assistant.purchase.lowQuality', 'La foto se leyó con dificultad: revise cada dato.')} `}
            {compra.read_notes}
          </p>
        )}

        <ul className="assistant-lines">
          {lineas.map((l) => <Renglon key={l.index} l={l} pendiente={pendiente} onElegir={elegir} />)}
        </ul>

        <dl className="assistant-totals">
          <dt>{t('assistant.subtotal', 'Subtotal')}</dt>
          <dd className="assistant-amount">{compra.subtotal_label}</dd>
          {(compra.taxes ?? []).map((tx) => (
            <React.Fragment key={tx.code}>
              <dt>{tx.name}{tx.rate != null ? ` ${tx.rate}%` : ''}{tx.recoverable ? ` · ${t('assistant.purchase.credit', 'crédito fiscal')}` : ''}</dt>
              <dd className="assistant-amount">{tx.amount_label}</dd>
            </React.Fragment>
          ))}
          <dt className="grand">{t('assistant.total', 'Total')}</dt>
          <dd className="assistant-amount grand">{compra.total_label}</dd>
          <dt>{t('assistant.purchase.inventoryCost', 'Costo a inventario')}</dt>
          <dd className="assistant-amount">{compra.inventory_cost_label}</dd>
        </dl>
      </section>

      {errores.length > 0 && (
        <div className="assistant-notice error flush body-medium" role="alert">
          <strong>{t('assistant.purchase.mustFix', 'Antes de registrar falta:')}</strong>
          <ul className="assistant-purchase-list">{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      {avisos.length > 0 && (
        <div className="assistant-purchase-warnings body-small">
          <ul className="assistant-purchase-list">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}

      {corrigiendo ? (
        <Correccion
          compra={compra}
          pendiente={pendiente}
          onCancelar={() => setCorrigiendo(false)}
          onGuardar={(cambios) => { setCorrigiendo(false); onEditar(cambios); }}
        />
      ) : (
        <>
          <div className="assistant-actions">
            <Button
              variant="accent"
              icon={confirmando ? 'check' : 'inventory'}
              full
              disabled={pendiente || !compra.ready}
              onClick={() => {
                if (!confirmando) { setConfirmando(true); return; }
                setConfirmando(false);
                onRegistrar(compra.version);
              }}
            >
              {confirmando
                ? t('assistant.purchase.confirmRegister', 'Confirmar registro por {{total}}', { total: compra.total_label })
                : t('assistant.purchase.register', 'Registrar compra')}
            </Button>
            {confirmando
              ? <Button variant="ghost" onClick={() => setConfirmando(false)}>{t('common.cancel', 'Cancelar')}</Button>
              : <Button icon="edit" disabled={pendiente} onClick={() => setCorrigiendo(true)}>{t('assistant.purchase.edit', 'Corregir')}</Button>}
          </div>
          <div className="assistant-actions">
            {compra.attachment_id != null && (
              <Button variant="ghost" icon="visibility" onClick={verImagen}>{t('assistant.purchase.viewInvoice', 'Ver factura')}</Button>
            )}
            <Button variant="ghost" icon="delete" disabled={pendiente} onClick={onDescartar}>
              {t('assistant.purchase.discard', 'Descartar')}
            </Button>
          </div>
        </>
      )}
      {visorImagen}
    </>
  );
}
