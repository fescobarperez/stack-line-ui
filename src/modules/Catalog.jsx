import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLayout } from '../hooks/useLayout.js';
import ProductThumb from '../components/ProductThumb.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import InlineCreate from '../components/InlineCreate.jsx';
import TreeView from '../components/TreeView.jsx';
import treeStyles from '../components/TreeView.module.css';
import catalogStyles from './CatalogTree.module.css';
import useTreeSelection, { treeNodesInDisplayOrder } from '../hooks/useTreeSelection.js';
import { addProductSupplier, copyCategory, createCategory, moveProduct, removeProductSupplier, updateCategory, updateProduct, updateProductSupplier } from '../api/catalog.js';
import { createSupplier } from '../api/partners.js';
import { DESCRIPTION_MAX, dimensionsPayload, PRODUCTS_PAGE_SIZE, useCategoryTree, useProducts } from '../hooks/useCatalog.js';
import { BarcodesField, BrandField, SaleUnitsField, SellStepField, hintDeCodigos } from '../components/ProductSaleFields.jsx';
import { fallaDeUnidades, leerPaso, mensajeDeUnidades, pasoDeUnidad, ventaForm, ventaPayload } from '../lib/fichaVenta.js';
import DimensionsFields from '../components/DimensionsFields.jsx';
import { useSuppliers } from '../hooks/useMasters.js';
import { useUomUnits } from '../hooks/useOperations.js';
import { unidadesDeProducto } from '../lib/unidades.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = (value) => `Q ${Number(value || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ITEM_TYPES = {
  sellable: { get label() { return i18n.t('catalog.vendible', 'Vendible'); }, variant: 'success' },
  raw_material: { get label() { return i18n.t('catalog.materiaPrima', 'Materia prima'); }, variant: 'info' },
  service: { get label() { return i18n.t('catalog.servicio', 'Servicio'); }, variant: 'warning' },
};

function descendantsOf(categories, categoryId) {
  const ids = new Set([String(categoryId)]);
  let changed = true;
  while (changed) {
    changed = false;
    categories.forEach((category) => {
      if (category.parentId != null && ids.has(String(category.parentId)) && !ids.has(String(category.id))) {
        ids.add(String(category.id));
        changed = true;
      }
    });
  }
  return ids;
}

function categoryPath(categories, categoryId) {
  const byId = new Map(categories.map((category) => [String(category.id), category]));
  const path = [];
  let current = categoryId == null ? null : byId.get(String(categoryId));
  const seen = new Set();
  while (current && !seen.has(String(current.id))) {
    seen.add(String(current.id));
    path.unshift(current.name);
    current = current.parentId == null ? null : byId.get(String(current.parentId));
  }
  return path.join(' / ');
}

function buildCatalogTree(categories, products, search, rootLabel = 'Raíz', prune = false) {
  const query = search.trim().toLowerCase();
  // Sin tildes: el backend ya buscó así, el filtro local no debe descartar sus resultados.
  const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const plainQuery = plain(query);
  const matchesProduct = (product) => !query || plain(`${product.name} ${product.sku}`).includes(plainQuery);
  const visibleProducts = products.filter(matchesProduct);
  const visibleCategoryIds = new Set();
  const addCategoryPath = (categoryId) => {
    let current = categories.find((category) => String(category.id) === String(categoryId));
    const seen = new Set();
    while (current && !seen.has(String(current.id))) {
      seen.add(String(current.id));
      visibleCategoryIds.add(String(current.id));
      current = current.parentId == null ? null : categories.find((category) => String(category.id) === String(current.parentId));
    }
  };
  // Con búsqueda o con un filtro (prune) solo quedan las carpetas que llevan a algo visible.
  if (query || prune) visibleProducts.forEach((product) => addCategoryPath(product.cat));
  if (query) categories.filter((category) => category.name.toLowerCase().includes(query)).forEach((category) => addCategoryPath(category.id));
  const visibleCategories = query || prune ? categories.filter((category) => visibleCategoryIds.has(String(category.id))) : categories;
  const rows = [{ id: 'catalog-root', parent: 0, text: rootLabel, droppable: true, data: { kind: 'root' } }];
  const sortedCategories = [...visibleCategories].sort((left, right) => left.name.localeCompare(right.name, 'es'));
  sortedCategories.forEach((category) => rows.push({
    id: `category:${category.id}`,
    parent: category.parentId == null ? 'catalog-root' : `category:${category.parentId}`,
    text: category.name,
    droppable: true,
    data: { kind: 'category', categoryId: category.id, category },
  }));
  const categoryIds = new Set(visibleCategories.map((category) => String(category.id)));
  products.filter((product) => matchesProduct(product) && (product.cat == null || categoryIds.has(String(product.cat)))).forEach((product) => rows.push({
    id: `product:${product.id}`,
    parent: product.cat == null ? 'catalog-root' : `category:${product.cat}`,
    text: product.name,
    droppable: false,
    data: { kind: 'product', productId: product.id, product },
  }));
  return rows;
}

function productPayload(product, categoryId) {
  const preferred = product.suppliers?.find((supplier) => supplier.preferred) || product.suppliers?.[0];
  return {
    name: product.name,
    sku: product.sku,
    categoryId: categoryId == null ? null : Number(categoryId),
    unit: product.unit || 'Unidad',
    purchaseUnit: product.purchaseUnit || null,
    purchaseFactor: Number(product.purchaseFactor) || 1,
    itemType: product.itemType || 'sellable',
    cost: Number(preferred?.unitCost ?? product.cost ?? 0),
    price: Number(product.price || 0),
    supplierId: preferred?.supplierId ?? null,
    supplierCost: preferred?.unitCost ? Number(preferred.unitCost) : null,
    minStock: Number(product.min || 0),
    status: product.status || 'ACTIVE',
    ...dimensionsPayload(product),
  };
}

async function moveCatalogProduct(product, categoryId) {
  const normalizedCategoryId = categoryId == null ? null : Number(categoryId);
  try {
    return await moveProduct(product.id, normalizedCategoryId);
  } catch (error) {
    if (error.status !== 404) throw error;
    return updateProduct(product.id, productPayload(product, normalizedCategoryId));
  }
}

function SupplierRows({ rows, setRows, suppliers, onCreateSupplier, pushToast }) {
  const { t } = useTranslation();
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [supplierForm, setSupplierForm] = useState({ name: '', nit: '', phone: '' });
  const setRow = (index, key, value) => setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row));
  const addRow = () => setRows((current) => [...current, { supplierId: '', unitCost: '', preferred: false }]);
  const removeRow = (index) => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index));
  const submitSupplier = async (event) => {
    event.preventDefault();
    if (!supplierForm.name.trim()) { pushToast?.(t('catalog.indicaElNombreDelProveedor', 'Indica el nombre del proveedor'), 'danger'); return; }
    try {
      const supplier = await onCreateSupplier({ name: supplierForm.name.trim(), nit: supplierForm.nit.trim() || null, phone: supplierForm.phone.trim() || null, contact: null, paymentTerms: null, balance: 0, status: 'active' });
      setRows((current) => {
        const index = current.findIndex((row) => !row.supplierId);
        if (index < 0) return [...current, { supplierId: String(supplier.id), unitCost: '', preferred: current.length === 0 }];
        return current.map((row, rowIndex) => rowIndex === index ? { ...row, supplierId: String(supplier.id) } : row);
      });
      setSupplierForm({ name: '', nit: '', phone: '' });
      setCreatingSupplier(false);
      pushToast?.(t('catalog.proveedorCreadoYSeleccionado', 'Proveedor creado y seleccionado'), 'success');
    } catch (error) { pushToast?.(t('catalog.noSePudoCrearElProveedor', 'No se pudo crear el proveedor: {{message}}', { message: error.message }), 'danger'); }
  };
  return <div className="catalog-supplier-editor" data-tour="raw-suppliers">
    <div className="catalog-section-heading"><div><strong>{t('catalog.preciosPorProveedor', 'Precios por proveedor')}</strong><span>{t('catalog.elCostoGlobalConservaElPrecio', 'El costo global conserva el precio del proveedor preferido.')}</span></div><Button type="button" size="sm" variant="ghost" icon="plus" onClick={addRow}>{t('catalog.agregarProveedor', 'Agregar proveedor')}</Button></div>
    <div className="catalog-supplier-table">
      <div className="catalog-supplier-header"><span>{t('common.supplier', 'Proveedor')}</span><span>{t('catalog.costoUnitario', 'Costo unitario')}</span><span>{t('catalog.preferido', 'Preferido')}</span><span /></div>
      {rows.map((row, index) => {
        const usedByOthers = rows.filter((_, rowIndex) => rowIndex !== index).map((item) => String(item.supplierId));
        const options = suppliers.filter((supplier) => !usedByOthers.includes(String(supplier.id)) || String(supplier.id) === String(row.supplierId));
        return <div className="catalog-supplier-line" key={`${index}-${row.supplierId}`}>
          <Autocomplete
            value={row.supplierId}
            onChange={(id) => setRow(index, 'supplierId', id)}
            options={options.map((supplier) => ({ id: supplier.id, name: supplier.name }))}
            placement="down"
            placeholder={t('catalog.buscarProveedor', 'Buscar proveedor…')}
            emptyText={t('catalog.ningunProveedorCoincide', 'Ningún proveedor coincide')}
            aria-label={t('catalog.proveedor', 'Proveedor {{valor}}', { valor: index + 1 })}
          />
          <input className="input mono" type="number" min="0.01" step="0.01" placeholder="0.00" value={row.unitCost} onChange={(event) => setRow(index, 'unitCost', event.target.value)} aria-label={t('catalog.costoDelProveedor', 'Costo del proveedor {{valor}}', { valor: index + 1 })} />
          <label className="catalog-preferred"><input type="radio" name="catalog-preferred" checked={!!row.preferred} onChange={() => setRows((current) => current.map((item, rowIndex) => ({ ...item, preferred: rowIndex === index })))} /> {t('common.yes', 'Sí')}</label>
          <Button type="button" variant="ghost" size="sm" icon="x" aria-label={t('catalog.quitarProveedor', 'Quitar proveedor')} onClick={() => removeRow(index)} disabled={rows.length === 1} />
        </div>;
      })}
    </div>
    <Button type="button" size="sm" variant="ghost" onClick={() => setCreatingSupplier((current) => !current)}>{creatingSupplier ? t('catalog.cerrarCreacionInline', 'Cerrar creación inline') : t('catalog.crearProveedorNuevo', 'Crear proveedor nuevo')}</Button>
    {creatingSupplier && <InlineCreate title={t('catalog.crearProveedorYContinuar', 'Crear proveedor y continuar')} onSubmit={submitSupplier} onCancel={() => setCreatingSupplier(false)} submitLabel={t('projectMaterials.saveSupplier', 'Guardar proveedor')}><div className="field-row"><div className="field"><label>{t('catalog.nombre', 'Nombre *')}</label><input autoFocus value={supplierForm.name} onChange={(event) => setSupplierForm((current) => ({ ...current, name: event.target.value }))} /></div><div className="field"><label>NIT</label><input className="mono" value={supplierForm.nit} onChange={(event) => setSupplierForm((current) => ({ ...current, nit: event.target.value }))} /></div></div><div className="field" style={{ marginTop: 10 }}><label>{t('common.phone', 'Teléfono')}</label><input value={supplierForm.phone} onChange={(event) => setSupplierForm((current) => ({ ...current, phone: event.target.value }))} /></div></InlineCreate>}
  </div>;
}

/**
 * Editar solo los proveedores de un producto existente.
 *
 * Antes esta acción abría el modal completo del producto: para cambiar un
 * precio había que pasar por nombre, SKU, categoría, tipo, unidad y factor de
 * compra —y cualquier descuido ahí se guardaba con el resto—. Aquí se toca lo
 * que se vino a tocar.
 */
function SupplierModal({ product, suppliers, onClose, onSave, onCreateSupplier, pushToast }) {
  const { t } = useTranslation();
  const filasExistentes = product?.suppliers?.length
    ? product.suppliers.map((supplier, index) => ({
        supplierId: String(supplier.supplierId),
        unitCost: String(supplier.unitCost ?? ''),
        preferred: index === 0 || !!supplier.preferred,
      }))
    : [{ supplierId: '', unitCost: '', preferred: true }];
  const [filas, setFilas] = useState(filasExistentes);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const validas = filas.filter((f) => f.supplierId && Number(f.unitCost) > 0);
    if (!validas.length) {
      pushToast?.(t('catalog.indicaAlMenosUnProveedorCon', 'Indica al menos un proveedor con costo mayor que cero'), 'danger');
      return;
    }
    setGuardando(true);
    try {
      if (await onSave({ product, filas: validas })) onClose();
    } finally { setGuardando(false); }
  };

  return <div className="modal-overlay" onClick={() => !guardando && onClose()}>
    <div className="modal catalog-product-modal" onClick={(event) => event.stopPropagation()}>
      <div className="modal-head">
        <div>
          <h3>{t('catalog.proveedoresDe', 'Proveedores de')} {product.name}</h3>
          <div className="body-small muted">{t('catalog.elCostoGlobalDelProductoToma', 'El costo global del producto toma el precio del proveedor preferido.')}</div>
        </div>
        <Button type="button" variant="ghost" iconOnly icon="x" onClick={onClose} />
      </div>
      <div className="modal-body">
        <SupplierRows rows={filas} setRows={setFilas} suppliers={suppliers} onCreateSupplier={onCreateSupplier} pushToast={pushToast} />
      </div>
      <div className="modal-foot">
        <Button type="button" onClick={onClose} disabled={guardando}>{t('common.cancel', 'Cancelar')}</Button>
        <Button type="button" variant="accent" icon="check" onClick={guardar} disabled={guardando}>
          {guardando ? t('common.saving', 'Guardando…') : t('catalog.guardarProveedores', 'Guardar proveedores')}
        </Button>
      </div>
    </div>
  </div>;
}

function ProductModal({ product, categories, suppliers, selectedCategoryId, onClose, onSave, onCreateSupplier, pushToast }) {
  const { t } = useTranslation();
  const { items: unidades } = useUomUnits();
  const existingRows = product?.suppliers?.length ? product.suppliers.map((supplier, index) => ({ supplierId: String(supplier.supplierId), unitCost: String(supplier.unitCost ?? ''), preferred: index === 0 || !!supplier.preferred })) : [{ supplierId: '', unitCost: '', preferred: true }];
  const [form, setForm] = useState({ name: product?.name || '', sku: product?.sku || '', categoryId: product?.cat ?? selectedCategoryId ?? '', unit: product?.unit || 'Unidad', purchaseUnit: product?.purchaseUnit || '', purchaseFactor: product?.purchaseFactor ?? 1, itemType: product?.itemType || 'raw_material', price: product?.price ?? '', minStock: product?.min ?? '', status: product?.status || 'ACTIVE', height: product?.height ?? '', width: product?.width ?? '', depth: product?.depth ?? '', madeToOrder: product ? product.tracksStock === false : false, description: product?.description || '', ...ventaForm(product) });
  const [supplierRows, setSupplierRows] = useState(existingRows);
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (!form.name.trim() || !form.sku.trim()) { pushToast?.(t('catalog.nombreYSkuSonObligatorios', 'Nombre y SKU son obligatorios'), 'danger'); return; }
    if (form.sellStep != null && leerPaso(form.sellStep) == null) { pushToast?.(t('productSale.sellStepError', 'Revisa «Se vende de a»: debe ser un número mayor que cero, con hasta 3 decimales'), 'danger'); return; }
    const fallaUnidades = form.itemType === 'sellable' ? fallaDeUnidades(form) : null;
    if (fallaUnidades) { pushToast?.(mensajeDeUnidades(fallaUnidades, t), 'danger'); return; }
    const validRows = supplierRows.filter((row) => row.supplierId || row.unitCost);
    if (form.itemType === 'raw_material' && !validRows.some((row) => row.supplierId && Number(row.unitCost) > 0)) { pushToast?.(t('catalog.laMateriaPrimaRequiereAlMenos', 'La materia prima requiere al menos un proveedor con costo mayor que cero'), 'danger'); return; }
    if (validRows.some((row) => !row.supplierId || !(Number(row.unitCost) > 0))) { pushToast?.(t('catalog.completaProveedorYCostoEnCada', 'Completa proveedor y costo en cada fila o elimina la fila vacía'), 'danger'); return; }
    const preferred = validRows.find((row) => row.preferred) || validRows[0];
    setSaving(true);
    try {
      await onSave({ id: product?.id, payload: { name: form.name.trim(), sku: form.sku.trim(), categoryId: form.categoryId === '' ? null : Number(form.categoryId), unit: form.unit, purchaseUnit: form.purchaseUnit.trim() || null, purchaseFactor: Number(form.purchaseFactor) || 1, itemType: form.itemType, cost: Number(preferred?.unitCost) || 0, price: Number(form.price) || 0, supplierId: preferred?.supplierId ? Number(preferred.supplierId) : null, supplierCost: preferred?.unitCost ? Number(preferred.unitCost) : null, minStock: Number(form.minStock) || 0, status: form.status, ...dimensionsPayload({ ...form, dimensionUnit: product?.dimensionUnit }), description: form.description.trim(), ...ventaPayload(form) }, supplierRows: validRows });
      onClose();
    } catch (error) { pushToast?.(t('catalog.noSePudoGuardarElProducto', 'No se pudo guardar el producto: {{message}}', { message: error.message }), 'danger'); }
    finally { setSaving(false); }
  };
  useTourScreen({
    conDatos: Boolean(form.name.trim() && form.sku.trim()),
    conProveedor: supplierRows.some((row) => row.supplierId && Number(row.unitCost) > 0),
    llenar: (datos) => setForm((current) => ({ ...current, ...datos })),
    ponerProveedor: () => { if (suppliers[0]) setSupplierRows([{ supplierId: String(suppliers[0].id), unitCost: '35', preferred: true }]); },
    guardarMaterial: save,
  });
  return <div className="modal-overlay" onClick={() => !saving && onClose()}><div className="modal catalog-product-modal" onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><h3>{product ? t('catalog.editarProducto', 'Editar producto') : t('catalog.nuevoProducto', 'Nuevo producto')}</h3><div className="body-small muted">{t('catalog.elProductoConservaSuIdAl', 'El producto conserva su ID al moverse entre carpetas.')}</div></div><Button type="button" variant="ghost" iconOnly icon="x" onClick={onClose} /></div><div className="modal-body"><div className="form-grid"><div className="field span-2" data-tour="raw-name"><label>{t('catalog.nombreDelProducto', 'Nombre del producto *')}</label><input autoFocus value={form.name} onChange={(event) => set('name', event.target.value)} placeholder={t('catalog.ejCorrederaTelescopica45Cm', 'Ej. Corredera telescópica 45 cm')} /></div><div className="field"><label>{t('catalog.skuCodigo', 'SKU / código *')}</label><input className="mono" value={form.sku} onChange={(event) => set('sku', event.target.value)} placeholder="COR-45" /></div><BarcodesField value={form.barcodes} hint={hintDeCodigos(form, t)} onChange={(v) => set('barcodes', v)} /><BrandField value={form.brand} onChange={(v) => set('brand', v)} /><div className="field" data-tour="raw-folder"><label>{t('common.category', 'Categoría')}</label><Autocomplete value={form.categoryId} onChange={(id) => set('categoryId', id)} options={categories.map((category) => ({ id: category.id, name: categoryPath(categories, category.id) }))} placeholder={t('catalog.sinCategoria', 'Sin categoría')} emptyText={t('catalog.ningunaCarpetaCoincide', 'Ninguna carpeta coincide')} aria-label={t('common.category', 'Categoría')} /></div><div className="field"><label>{t('catalog.tipoDeArticulo', 'Tipo de artículo')}</label><Autocomplete value={form.itemType} onChange={(id) => id && set('itemType', id)} allowClear={false} options={[{ id: 'sellable', name: t('catalog.vendiblePos', 'Vendible (POS)') }, { id: 'raw_material', name: t('catalog.materiaPrima', 'Materia prima') }, { id: 'service', name: t('catalog.servicioManoDeObra', 'Servicio / mano de obra') }]} aria-label={t('catalog.tipoDeArticulo', 'Tipo de artículo')} /></div><div className="field"><label>{t('catalog.unidad', 'Unidad')}</label><Autocomplete value={form.unit} onChange={(id) => id && set('unit', id)} allowClear={false} options={unidadesDeProducto(unidades, form.unit, t)} aria-label={t('catalog.unidad', 'Unidad')} /></div>{form.itemType === 'sellable' && <SellStepField value={form.sellStep} porDefecto={pasoDeUnidad(unidades, form.unit)} onChange={(v) => set('sellStep', v)} />}<div className="field"><label>{t('catalog.precioDeVentaQ', 'Precio de venta (Q)')}</label><input className="mono" type="number" min="0" step="0.01" value={form.price} onChange={(event) => set('price', event.target.value)} /></div><div className="field"><label>{t('catalog.stockMinimo', 'Stock mínimo')}</label><input className="mono" type="number" min="0" step="0.001" value={form.minStock} onChange={(event) => set('minStock', event.target.value)} /></div><div className="field"><label>{t('catalog.unidadDeCompra', 'Unidad de compra')}</label><input value={form.purchaseUnit} onChange={(event) => set('purchaseUnit', event.target.value)} placeholder={t('catalog.cajaPaquete', 'Caja, paquete…')} /></div><div className="field"><label>{t('catalog.unidadesPorCompra', 'Unidades por compra')}</label><input className="mono" type="number" min="0.000001" step="0.001" value={form.purchaseFactor} onChange={(event) => set('purchaseFactor', event.target.value)} /></div>{form.itemType === 'sellable' && <SaleUnitsField form={form} unidades={unidades} onChange={(cambio) => setForm((current) => ({ ...current, ...cambio }))} />}<DimensionsFields value={form} onChange={set} /><div className="field span-2"><label>{t('productDescription.label', 'Descripción')}</label><textarea rows="3" maxLength={DESCRIPTION_MAX} value={form.description} onChange={(event) => set('description', event.target.value)} placeholder={t('productDescription.hint', 'Qué es, de qué está hecho y para qué sirve. La usan los agentes al hablar del producto.')} /></div></div><SupplierRows rows={supplierRows} setRows={setSupplierRows} suppliers={suppliers} onCreateSupplier={onCreateSupplier} pushToast={pushToast} /></div><div className="modal-foot"><Button type="button" onClick={onClose} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button><Button type="button" variant="accent" icon="check" onClick={save} disabled={saving} data-tour="raw-save">{saving ? t('common.saving', 'Guardando…') : t('catalog.guardarProducto', 'Guardar producto')}</Button></div></div></div>;
}

function CategoryModal({ category, initialParentId, categories, onClose, onSave }) {
  const { t } = useTranslation();
  const [name, setName] = useState(category?.name || '');
  const [parentId, setParentId] = useState(category?.parentId ?? initialParentId ?? '');
  const [saving, setSaving] = useState(false);
  const blocked = category ? descendantsOf(categories, category.id) : new Set();
  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    await onSave({ name: name.trim(), icon: category?.icon || null, color: category?.color || null, parentId: parentId === '' ? null : Number(parentId) });
    setSaving(false);
  };
  return <div className="modal-overlay" onClick={onClose}><div className="modal catalog-category-modal" onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><h3>{category ? t('catalog.renombrarCarpeta', 'Renombrar carpeta') : t('catalog.nuevaCarpeta', 'Nueva carpeta')}</h3><div className="body-small muted">{t('catalog.lasCarpetasPuedenAnidarseYMoverse', 'Las carpetas pueden anidarse y moverse con drag-and-drop.')}</div></div><Button type="button" variant="ghost" iconOnly icon="x" onClick={onClose} /></div><div className="modal-body"><div className="field"><label>{t('catalog.nombre', 'Nombre *')}</label><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder={t('catalog.ejHerrajes', 'Ej. Herrajes')} /></div><div className="field" style={{ marginTop: 12 }}><label>{t('catalog.carpetaPadre', 'Carpeta padre')}</label><Autocomplete value={parentId} onChange={setParentId} options={categories.filter((item) => !blocked.has(String(item.id))).map((item) => ({ id: item.id, name: categoryPath(categories, item.id) }))} placeholder={t('catalog.sinPadreRaiz', 'Sin padre · Raíz')} emptyText={t('catalog.ningunaCarpetaDisponible', 'Ninguna carpeta disponible')} aria-label={t('catalog.carpetaPadre', 'Carpeta padre')} /></div></div><div className="modal-foot"><Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button><Button type="button" variant="accent" icon="check" onClick={submit} disabled={!name.trim() || saving}>{saving ? t('common.saving', 'Guardando…') : t('catalog.guardarCarpeta', 'Guardar carpeta')}</Button></div></div></div>;
}

/** «3 productos · 1 subcarpeta»; sin subcarpetas no se menciona. */
function folderMeta(t, productos, subcarpetas) {
  const p = productos === 1 ? t('rawMaterials.oneProduct', '1 producto') : t('rawMaterials.nProducts', '{{n}} productos', { n: productos });
  if (!subcarpetas) return p;
  const c = subcarpetas === 1 ? t('rawMaterials.oneSubfolder', '1 subcarpeta') : t('rawMaterials.nSubfolders', '{{n}} subcarpetas', { n: subcarpetas });
  return `${p} · ${c}`;
}

function UnifiedCatalogTree({ categories, products, search, prune, selectedProductIds, selectedCategoryId, onSelectProducts, onSelectCategory, onCopyCategory, onEditCategory, onCreateSubcategory, onDrop, canDrop, canEdit, busy }) {
  const { t } = useTranslation();
  const tree = useMemo(() => buildCatalogTree(categories, products, search, t('rawMaterials.root', 'Todas las carpetas'), prune), [categories, products, search, prune, t]);
  const subfolderCount = (categoryId) => categories.filter((category) => String(category.parentId) === String(categoryId)).length;
  const productCount = (categoryId) => products.filter((product) => String(product.cat) === String(categoryId)).length;
  const productNodes = useMemo(() => treeNodesInDisplayOrder(tree).filter((node) => node.data?.kind === 'product'), [tree]);
  const { select: selectProductRange, extend: extendProductSelection } = useTreeSelection(productNodes, {
    selectedKeys: [...selectedProductIds],
    getKey: (node) => String(node.data.productId),
    onChange: (ids, primaryNode) => onSelectProducts(ids, primaryNode?.data?.product || null),
  });
  const renderNode = (node, { depth, isOpen, onToggle, isDragging, isDropTarget, handleRef }) => {
    const kind = node.data?.kind;
    const isFolder = kind === 'category' || kind === 'root';
    const category = node.data?.category;
    const product = node.data?.product;
    const selected = kind === 'product' ? selectedProductIds.has(String(node.data.productId)) : kind === 'category' && String(selectedCategoryId) === String(node.data.categoryId);
    const count = kind === 'category' ? productCount(node.data.categoryId) : null;
    const handleKeyDown = (event) => {
      if (kind === 'product') extendProductSelection(node, event);
    };
    const rowClass = [
      treeStyles.row,
      catalogStyles.row,
      selected && treeStyles.selected,
      selected && catalogStyles.rowSelected,
      isDropTarget && treeStyles.dropTarget,
      isDragging && treeStyles.dragging,
    ].filter(Boolean).join(' ');
    return <React.Fragment key={node.id}><div ref={handleRef} className={rowClass} style={{ paddingLeft: 12 + depth * 22 }} onClick={(event) => {
      if (kind === 'product') selectProductRange(node, event);
      else if (kind === 'category') onSelectCategory(category.id);
      else onSelectCategory(null);
    }} onKeyDown={handleKeyDown} tabIndex={kind === 'product' ? 0 : undefined} role={kind === 'product' ? 'option' : undefined} aria-selected={kind === 'product' ? selected : undefined}>
      {isFolder ? <button type="button" className={treeStyles.toggle} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onToggle?.(); }} aria-label={isOpen ? t('rawMaterials.collapse', 'Colapsar') : t('rawMaterials.expand', 'Expandir')}><Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} /></button> : <span className={treeStyles.toggleSpacer} />}
      {kind === 'product'
        ? <ProductThumb product={product} className={catalogStyles.thumb} />
        : <span className={`${catalogStyles.folderIcon} ${kind === 'root' ? catalogStyles.rootIcon : ''}`}><Icon name={kind === 'root' ? 'inventory_2' : isOpen ? 'folder_open' : 'folder'} size={18} fill={kind !== 'root'} /></span>}
      <span className={treeStyles.label}>
        <strong>{node.text}</strong>
        {kind === 'root' && <small>{t('rawMaterials.rootHint', 'Suelta aquí para sacar algo de su carpeta')}</small>}
        {kind === 'category' && <small>{folderMeta(t, count, subfolderCount(category.id))}</small>}
        {kind === 'product' && <small><span className="mono">{product.sku || t('rawMaterials.noSku', 'Sin SKU')}</span> · {product.unit || t('catalog.unidad', 'Unidad')}</small>}
      </span>
      {kind === 'product' && (product.suppliers?.length
        ? <span className={catalogStyles.cost}>
            <strong className="mono">{Q(Math.min(...product.suppliers.map((supplier) => Number(supplier.unitCost))))}</strong>
            <small>{t('rawMaterials.costMeta', '{{n}} prov. · stock {{stock}}', { n: product.suppliers.length, stock: Number(product.stock ?? 0).toLocaleString('es-GT') })}</small>
          </span>
        : <span className={catalogStyles.cost}>
            <span className={catalogStyles.noSupplier}>{t('rawMaterials.noSupplier', 'Sin proveedor')}</span>
            <small>{t('rawMaterials.stockOnly', 'stock {{stock}}', { stock: Number(product.stock ?? 0).toLocaleString('es-GT') })}</small>
          </span>)}
      {kind === 'category' && <div className={`${treeStyles.actions} ${catalogStyles.actions}`} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <Button type="button" variant="ghost" size="sm" iconOnly icon="create_new_folder" title={t('rawMaterials.newSubfolder', 'Nueva subcarpeta')} aria-label={t('rawMaterials.newSubfolder', 'Nueva subcarpeta')} onClick={() => onCreateSubcategory(category.id)} disabled={!canEdit || busy} />
        <Button type="button" variant="ghost" size="sm" iconOnly icon="edit" title={t('rawMaterials.rename', 'Renombrar')} aria-label={t('rawMaterials.rename', 'Renombrar')} onClick={() => onEditCategory(category)} disabled={!canEdit || busy} />
        <Button type="button" variant="ghost" size="sm" iconOnly icon="copy" title={t('rawMaterials.copyFolder', 'Copiar carpeta (sin productos)')} aria-label={t('rawMaterials.copyFolder', 'Copiar carpeta (sin productos)')} onClick={() => onCopyCategory(category)} disabled={!canEdit || busy} />
      </div>}
      {kind === 'category' && <span className={catalogStyles.count} title={t('rawMaterials.directProducts', 'Productos en esta carpeta')}>{count}</span>}
    </div></React.Fragment>;
  };
  return <TreeView className={catalogStyles.tree} tree={tree} rootId={0} initialOpen sort={false} insertDroppableFirst={false} dropTargetOffset={0} canDrag={(node) => canEdit && ['category', 'product'].includes(node?.data?.kind)} canDrop={canDrop} onDrop={onDrop} render={renderNode} />;
}

export default function CatalogModule({ pushToast }) {
  const { t } = useTranslation();
  // Atajo desde el resumen: ver solo lo que aún no tiene proveedor.
  const [onlyNoSupplier, setOnlyNoSupplier] = useState(false);
  const [search, setSearch] = useState('');
  // La búsqueda va al backend (todo el catálogo, no solo lo cargado); se espera a que deje de teclear.
  const [serverSearch, setServerSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setServerSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const { items: products, loading: productsLoading, loadingMore: productsLoadingMore, hasMore: productsHasMore, total: productsTotal, error: productsError, reload: reloadProducts, loadMore: loadMoreProducts, create: createProductApi } = useProducts({ search: serverSearch, size: PRODUCTS_PAGE_SIZE });
  // Al llegar al final de la lista se pide la siguiente página.
  const sentinel = useRef(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !productsHasMore || productsLoadingMore || productsLoading) return undefined;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) loadMoreProducts(); }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [productsHasMore, productsLoadingMore, productsLoading, loadMoreProducts, products.length]);
  const { items: categories, loading: categoriesLoading, error: categoriesError, reload: reloadCategories } = useCategoryTree();
  const { items: suppliers, reload: reloadSuppliers } = useSuppliers();
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedProductIds, setSelectedProductIds] = useState(() => new Set());
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  // Teléfono: el inspector queda debajo del árbol; al elegir algo se baja a él.
  const layout = useLayout();
  const inspector = useRef(null);
  useEffect(() => {
    if (layout !== 'phone' || (!selectedProduct && selectedCategoryId == null)) return;
    inspector.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [selectedProduct, selectedCategoryId, layout]);
  const [productModal, setProductModal] = useState(null);
  const [supplierModal, setSupplierModal] = useState(null);
  const [categoryModal, setCategoryModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const selectedCategory = categories.find((category) => String(category.id) === String(selectedCategoryId));
  const handleSelectProducts = (ids, primaryProduct) => {
    setSelectedProductIds(new Set(ids.map(String)));
    setSelectedProduct(primaryProduct || null);
    setSelectedCategoryId(primaryProduct?.cat ?? null);
  };
  const handleSelectCategory = (categoryId) => {
    setSelectedCategoryId(categoryId);
    setSelectedProduct(null);
    setSelectedProductIds(new Set());
  };
  const handleCreateSupplier = async (payload) => { const supplier = await createSupplier(payload); await reloadSuppliers(); return supplier; };
  /**
   * Sincroniza las asociaciones producto ⇄ proveedor contra lo que ya existe:
   * da de alta las nuevas, actualiza las que cambiaron y borra las que el
   * usuario quitó de la lista.
   *
   * El preferido va de último: marcarlo apaga a los demás en el backend, y
   * hacerlo antes de dar de alta al resto lo dejaría desmarcado otra vez.
   */
  const handleSaveSuppliers = async ({ product, filas }) => {
    const previos = new Map((product.suppliers ?? []).map((s) => [String(s.supplierId), s]));
    const vigentes = new Set(filas.map((fila) => String(fila.supplierId)));
    const ordenadas = [...filas].sort((a, b) => Number(!!a.preferred) - Number(!!b.preferred));
    setBusy(true);
    try {
      for (const id of previos.keys()) {
        if (!vigentes.has(id)) await removeProductSupplier(product.id, Number(id));
      }
      for (const fila of ordenadas) {
        const previo = previos.get(String(fila.supplierId));
        const datos = { unitCost: Number(fila.unitCost), preferred: !!fila.preferred };
        if (!previo) {
          await addProductSupplier(product.id, { supplierId: Number(fila.supplierId), ...datos });
        } else if (Number(previo.unitCost) !== datos.unitCost || !!previo.preferred !== datos.preferred) {
          await updateProductSupplier(product.id, Number(fila.supplierId), datos);
        }
      }
      await reloadProducts();
      pushToast?.(t('catalog.proveedoresActualizados', 'Proveedores actualizados'), 'success');
      return true;
    } catch (error) {
      await reloadProducts();
      pushToast?.(t('catalog.noSePudieronGuardarLosProveedores', 'No se pudieron guardar los proveedores: {{message}}', { message: error.message }), 'danger');
      return false;
    } finally { setBusy(false); }
  };

  const handleSaveProduct = async ({ id, payload, supplierRows }) => {
    setBusy(true);
    try {
      const saved = id ? await updateProduct(id, payload) : await createProductApi(payload);
      const existingIds = new Set((id ? (products.find((item) => item.id === id)?.suppliers ?? []) : []).map((supplier) => String(supplier.supplierId)));
      for (const row of supplierRows) if (!existingIds.has(String(row.supplierId)) && String(row.supplierId) !== String(payload.supplierId)) await addProductSupplier(saved.id, { supplierId: Number(row.supplierId), unitCost: Number(row.unitCost), preferred: !!row.preferred });
      await reloadProducts();
      setSelectedProduct(null);
      setSelectedProductIds(new Set());
      pushToast?.(id
        ? t('catalog.productUpdated', 'Producto actualizado correctamente')
        : t('catalog.productCreated', 'Producto creado correctamente'), 'success');
    } finally { setBusy(false); }
  };
  const handleSaveCategory = async (payload) => {
    try {
      if (categoryModal?.category) await updateCategory(categoryModal.category.id, payload);
      else await createCategory(payload);
      await reloadCategories();
      setCategoryModal(null);
      pushToast?.(categoryModal?.category
        ? t('catalog.folderRenamed', 'Carpeta renombrada')
        : t('catalog.folderCreated', 'Carpeta creada'), 'success');
    } catch (error) { pushToast?.(t('catalog.noSePudoGuardarLaCarpeta', 'No se pudo guardar la carpeta: {{message}}', { message: error.message }), 'danger'); }
  };
  const moveProducts = async (items, categoryId) => {
    const targetId = categoryId == null ? null : Number(categoryId);
    const changedItems = items.filter((item) => {
      const currentId = item.cat == null ? null : Number(item.cat);
      return currentId !== targetId;
    });
    if (!changedItems.length) return;
    setBusy(true);
    try {
      for (const item of changedItems) await moveCatalogProduct(item, targetId);
      await reloadProducts();
      setSelectedProduct((current) => current ? { ...current, cat: targetId } : current);
      setSelectedProductIds(new Set());
      pushToast?.(t('catalog.movedCount', '{{count}} productos movidos de carpeta', { count: changedItems.length }), 'success');
    } catch (error) { pushToast?.(t('catalog.noSePudieronMoverLosProductos', 'No se pudieron mover los productos: {{message}}', { message: error.message }), 'danger'); }
    finally { setBusy(false); }
  };
  const moveCategory = async (category, parentId) => {
    const targetId = parentId == null ? null : Number(parentId);
    const currentId = category.parentId == null ? null : Number(category.parentId);
    if (currentId === targetId) return false;
    setBusy(true);
    try {
      await updateCategory(category.id, { name: category.name, icon: category.icon || null, color: category.color || null, parentId: targetId });
      await reloadCategories();
      setSelectedCategoryId(category.id);
      pushToast?.(t('catalog.carpetaMovida', 'Carpeta movida'), 'success');
      return true;
    }
    catch (error) { pushToast?.(t('catalog.noSePudoMoverLaCarpeta', 'No se pudo mover la carpeta: {{message}}', { message: error.message }), 'danger'); }
    finally { setBusy(false); }
  };
  const copyCategoryAction = async (category) => {
    setBusy(true);
    try { await copyCategory(category.id); await reloadCategories(); pushToast?.(t('catalog.carpetaYSubcarpetasCopiadasLosProductos', 'Carpeta y subcarpetas copiadas. Los productos no se duplicaron.'), 'success'); }
    catch (error) { pushToast?.(t('catalog.noSePudoCopiarLaCarpeta', 'No se pudo copiar la carpeta: {{message}}', { message: error.message }), 'danger'); }
    finally { setBusy(false); }
  };
  const tree = useMemo(() => buildCatalogTree(categories, products, search, t('catalog.raiz', 'Raíz')), [categories, products, search, t]);
  const resolveTreeNode = (id) => tree.find((node) => String(node.id) === String(id));
  const wouldCreateCycle = (sourceId, targetId) => targetId != null && descendantsOf(categories, sourceId).has(String(targetId));
  const canDrop = (_currentTree, { dragSourceId, dropTargetId, dragSource, dropTarget }) => {
    const source = dragSource || resolveTreeNode(dragSourceId);
    const target = dropTarget || (dropTargetId === 0 ? resolveTreeNode('catalog-root') : resolveTreeNode(dropTargetId));
    if (!source || !target || !['root', 'category'].includes(target.data?.kind)) return false;
    if (source.data?.kind === 'category' && target.data?.kind === 'category') return String(source.data.categoryId) !== String(target.data.categoryId) && !wouldCreateCycle(source.data.categoryId, target.data.categoryId);
    return ['category', 'product'].includes(source.data?.kind);
  };
  const handleDrop = async (_nextTree, { dragSourceId, dropTargetId, dragSource, dropTarget }) => {
    const source = dragSource || resolveTreeNode(dragSourceId);
    const target = dropTarget || (dropTargetId === 0 ? resolveTreeNode('catalog-root') : resolveTreeNode(dropTargetId));
    if (!source || !target) return;
    const targetCategoryId = target.data?.kind === 'category' ? target.data.categoryId : null;
    if (source.data?.kind === 'product') {
      const selectedIds = new Set([...selectedProductIds].map(String));
      const sourceKey = String(source.data.productId);
      const movingIds = selectedIds.has(sourceKey) ? selectedIds : new Set([sourceKey]);
      await moveProducts(products.filter((product) => movingIds.has(String(product.id))), targetCategoryId);
    }
    if (source.data?.kind === 'category') {
      const moved = await moveCategory(source.data.category, targetCategoryId);
      if (moved) setSelectedProductIds(new Set());
    }
  };
  const openNewProduct = () => setProductModal({ product: null });
  const openNewCategory = (parentId = null) => setCategoryModal({ category: null, parentId });

  const sinProveedor = products.filter((product) => !product.suppliers?.length).length;
  const sinCarpeta = products.filter((product) => product.cat == null).length;
  // Para el recorrido guiado (tours/rawmaterials.js); el producto nuevo publica lo suyo desde su diálogo.
  useTourScreen({
    busy: Boolean(productModal || supplierModal || categoryModal) || busy,
    creando: Boolean(productModal && !productModal.product),
    elegido: Boolean(selectedProduct),
    nuevoMaterial: openNewProduct,
    cerrarMaterial: () => setProductModal(null),
    quitarFiltros: () => { setSearch(''); setOnlyNoSupplier(false); },
    // El que tiene más proveedores: así hay qué comparar.
    elegir: () => {
      const cual = [...products].sort((a, b) => (b.suppliers?.length || 0) - (a.suppliers?.length || 0))[0];
      if (cual) handleSelectProducts([cual.id], cual);
    },
    soltar: () => handleSelectCategory(null),
  });
  const treeProducts = onlyNoSupplier ? products.filter((product) => !product.suppliers?.length) : products;
  return <div className="page catalog-page">
    <div className="page-head">
      <div>
        <h1 className="page-title">{t('rawMaterials.title', 'Materia prima')}</h1>
        <div className="page-subtitle">{t('rawMaterials.subtitle', 'Organiza en carpetas lo que compras para fabricar y asigna a cada producto sus proveedores y costos.')}</div>
      </div>
      <div className="page-head-actions">
        <Button icon="create_new_folder" onClick={() => openNewCategory(null)} disabled={busy}>{t('rawMaterials.newFolder', 'Nueva carpeta')}</Button>
        <Button icon="plus" variant="accent" onClick={openNewProduct} disabled={busy} data-tour="raw-new">{t('rawMaterials.newProduct', 'Nuevo producto')}</Button>
      </div>
    </div>
    {(productsError || categoriesError) && <div className="alert" style={{ marginBottom: 12 }}><Icon name="alert" size={16} />{t('rawMaterials.loadError', 'No se pudo cargar la materia prima. Verifica que el backend tenga aplicada la migración 057.')}</div>}
    <div className="catalog-kpis" data-tour="raw-figures">
      <div className="catalog-kpi"><span className="catalog-kpi-icon"><Icon name="box" size={20} /></span><div><strong>{serverSearch || onlyNoSupplier ? products.length : productsTotal}</strong><span>{t('rawMaterials.kpiProducts', 'Productos')}</span></div></div>
      <div className="catalog-kpi"><span className="catalog-kpi-icon"><Icon name="folder" size={20} /></span><div><strong>{categories.length}</strong><span>{t('rawMaterials.kpiFolders', 'Carpetas')}</span></div></div>
      <button type="button" className={`catalog-kpi is-action${sinProveedor ? ' warn' : ''}${onlyNoSupplier ? ' on' : ''}`} onClick={() => setOnlyNoSupplier((v) => !v)} disabled={!sinProveedor && !onlyNoSupplier} aria-pressed={onlyNoSupplier}>
        <span className="catalog-kpi-icon"><Icon name={sinProveedor ? 'warning' : 'check_circle'} size={20} /></span>
        <div><strong>{sinProveedor}</strong><span>{onlyNoSupplier ? t('rawMaterials.kpiShowAll', 'Sin proveedor · ver todos') : t('rawMaterials.kpiNoSupplier', 'Sin proveedor')}</span></div>
      </button>
      <div className="catalog-kpi"><span className="catalog-kpi-icon"><Icon name="inbox" size={20} /></span><div><strong>{sinCarpeta}</strong><span>{t('rawMaterials.kpiNoFolder', 'Sin carpeta')}</span></div></div>
    </div>
    <div className="catalog-unified-layout">
      <section className="card catalog-unified-card" data-tour="raw-tree">
        <div className="catalog-tree-toolbar">
          <div className="catalog-search"><Icon name="search" size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('rawMaterials.search', 'Buscar por nombre, SKU o carpeta…')} aria-label={t('rawMaterials.search', 'Buscar por nombre, SKU o carpeta…')} />{search && <button type="button" className="icon-btn" onClick={() => setSearch('')} aria-label={t('common.clear', 'Limpiar')}><Icon name="x" size={16} /></button>}</div>
          {onlyNoSupplier && <button type="button" className="chip active" onClick={() => setOnlyNoSupplier(false)}>{t('rawMaterials.kpiNoSupplier', 'Sin proveedor')}<Icon name="x" size={14} /></button>}
          <span className="catalog-tree-count">{selectedProductIds.size > 1 ? t('rawMaterials.selectedN', '{{n}} seleccionados', { n: selectedProductIds.size }) : t('rawMaterials.countN', '{{n}} productos', { n: productsHasMore ? `${treeProducts.length}/${productsTotal}` : treeProducts.length })}</span>
        </div>
        <div className="catalog-tree-hint"><Icon name="drag_indicator" size={16} />{t('rawMaterials.hint', 'Arrastra productos y carpetas para moverlos. Shift o Ctrl para elegir varios.')}</div>
        {(productsLoading && !products.length) || categoriesLoading ? <div className="catalog-empty">{t('rawMaterials.loading', 'Cargando materia prima…')}</div> : <UnifiedCatalogTree categories={categories} products={treeProducts} search={search} prune={onlyNoSupplier} selectedProductIds={selectedProductIds} selectedCategoryId={selectedCategoryId} onSelectProducts={handleSelectProducts} onSelectCategory={handleSelectCategory} onCopyCategory={copyCategoryAction} onEditCategory={(category) => setCategoryModal({ category, parentId: category.parentId })} onCreateSubcategory={openNewCategory} onDrop={handleDrop} canDrop={canDrop} canEdit={!busy} busy={busy} />}
        {productsHasMore && <div ref={sentinel} className="catalog-empty-inline" role="status">{productsLoadingMore ? t('rawMaterials.loadingMore', 'Cargando más productos…') : t('rawMaterials.loadedOf', '{{n}} de {{total}} productos cargados', { n: products.length, total: productsTotal })}</div>}
      </section>
      <aside className="card catalog-unified-inspector" ref={inspector} data-tour="raw-detail"><div className="card-head"><h3>{selectedProduct ? t('rawMaterials.productDetail', 'Producto') : selectedCategory ? t('rawMaterials.folderDetail', 'Carpeta') : t('rawMaterials.detail', 'Detalle')}</h3>{selectedProduct && <Button type="button" variant="ghost" size="sm" icon="edit" onClick={() => setProductModal({ product: selectedProduct })}>{t('common.edit', 'Editar')}</Button>}</div>{selectedProduct ? <div className="card-body"><div className="catalog-detail-title"><ProductThumb product={selectedProduct} size={selectedProduct.imageVersion != null ? 'full' : 'thumb'} className="catalog-product-icon catalog-product-photo" /><div><h3>{selectedProduct.name}</h3><span className="mono muted">{selectedProduct.sku}</span></div></div><div className="catalog-detail-section"><div className="catalog-detail-heading"><strong>{t('catalog.preciosPorProveedor', 'Precios por proveedor')}</strong><span className="badge accent">{selectedProduct.suppliers?.length || 0}</span></div>{selectedProduct.suppliers?.length ? [...selectedProduct.suppliers].sort((left, right) => Number(left.unitCost) - Number(right.unitCost)).map((supplier) => <div className="catalog-price-row" key={supplier.supplierId}><div><strong>{supplier.supplierName}</strong><small>{supplier.preferred ? t('catalog.proveedorPreferido', 'Proveedor preferido') : t('catalog.precioAsociado', 'Precio asociado')}</small></div><span className="mono">{Q(supplier.unitCost)}</span></div>) : <div className="catalog-empty-inline">{t('catalog.esteProductoAunNoTieneProveedor', 'Este producto aún no tiene proveedor asociado.')}</div>}<Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => setSupplierModal({ product: selectedProduct })}>{t('catalog.asociarProveedor', 'Asociar proveedor')}</Button></div><div className="catalog-detail-section"><div className="catalog-detail-grid"><div><span>{t('catalog.carpeta', 'Carpeta')}</span><strong>{categoryPath(categories, selectedProduct.cat) || t('catalog.raiz', 'Raíz')}</strong></div><div><span>{t('common.type', 'Tipo')}</span><strong>{ITEM_TYPES[selectedProduct.itemType]?.label || t('common.product', 'Producto')}</strong></div><div><span>Stock</span><strong className="mono">{selectedProduct.stock ?? 0}</strong></div><div><span>{t('catalog.precioVenta', 'Precio venta')}</span><strong className="mono">{Q(selectedProduct.price)}</strong></div></div></div><div className="catalog-detail-section"><div className="catalog-inspector-note"><Icon name="info" size={15} />{t('catalog.mueveEsteProductoDirectamenteDesdeEl', 'Mueve este producto directamente desde el árbol para conservar su ID y sus proveedores.')}</div></div></div> : selectedCategory ? <div className="card-body"><div className="catalog-detail-title"><div className="catalog-product-icon"><Icon name="folder" size={20} /></div><div><h3>{selectedCategory.name}</h3><span className="muted">{categoryPath(categories, selectedCategory.id)}</span></div></div><div className="catalog-detail-section"><div className="catalog-detail-grid"><div><span>{t('catalog.productosDirectos', 'Productos directos')}</span><strong>{products.filter((product) => String(product.cat) === String(selectedCategory.id)).length}</strong></div><div><span>{t('catalog.subcarpetas', 'Subcarpetas')}</span><strong>{categories.filter((category) => String(category.parentId) === String(selectedCategory.id)).length}</strong></div></div></div><div className="catalog-detail-section catalog-inspector-actions"><Button type="button" size="sm" variant="ghost" icon="edit" onClick={() => setCategoryModal({ category: selectedCategory, parentId: selectedCategory.parentId })}>{t('catalog.renombrar', 'Renombrar')}</Button><Button type="button" size="sm" variant="ghost" icon="copy" onClick={() => copyCategoryAction(selectedCategory)}>{t('catalog.copiar', 'Copiar')}</Button><Button type="button" size="sm" variant="accent" icon="plus" onClick={() => openNewProduct()}>{t('catalog.productoAqui', 'Producto aquí')}</Button></div></div> : <div className="catalog-empty detail-empty"><span className="catalog-empty-icon"><Icon name="touch_app" size={28} /></span><strong>{t('rawMaterials.emptyTitle', 'Elige un producto o una carpeta')}</strong><span>{t('rawMaterials.emptyText', 'Aquí verás sus proveedores, costos y acciones.')}</span></div>}</aside></div>
    {productModal && <ProductModal product={productModal.product} categories={categories} suppliers={suppliers} selectedCategoryId={selectedCategoryId} onClose={() => setProductModal(null)} onSave={handleSaveProduct} onCreateSupplier={handleCreateSupplier} pushToast={pushToast} />}
    {supplierModal && <SupplierModal product={supplierModal.product} suppliers={suppliers} onClose={() => setSupplierModal(null)} onSave={handleSaveSuppliers} onCreateSupplier={handleCreateSupplier} pushToast={pushToast} />}
    {categoryModal && <CategoryModal category={categoryModal.category} initialParentId={categoryModal.parentId} categories={categories} onClose={() => setCategoryModal(null)} onSave={handleSaveCategory} />}
  </div>;
}
