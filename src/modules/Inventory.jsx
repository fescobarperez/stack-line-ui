// Stackline — InventoryModule (ES module)
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Button from '../components/Button.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
// Stackline — Inventory module
import React, { useState as useStateInv, useMemo as useMemoInv, useEffect as useEffectInv, useCallback as useCallbackInv } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { DESCRIPTION_MAX, dimensionsPayload, useCategoryTree } from '../hooks/useCatalog.js';
import { useProductPage, useProductSummary } from '../hooks/useProductPage.js';
import DatePicker from '../components/DatePicker.jsx';
import DimensionsFields from '../components/DimensionsFields.jsx';
import { BarcodesField, BrandField, SaleUnitsField, SellStepField, hintDeCodigos } from '../components/ProductSaleFields.jsx';
import InventoryValuation from '../components/InventoryValuation.jsx';
import CatalogLoad from '../components/CatalogLoad.jsx';
import Switch from '../components/Switch.jsx';
import SupplierPriceModal from '../components/SupplierPriceModal.jsx';
import ProductReviewPanel from '../components/ProductReviewPanel.jsx';
import { createProduct, deleteProduct as eliminarProducto, productReviewCount, updateProduct, uploadProductImage, deleteProductImage } from '../api/catalog.js';
import ProductImagePicker from '../components/ProductImagePicker.jsx';
import ProductThumb, { productImageUrl } from '../components/ProductThumb.jsx';
import ImageViewer from '../components/ImageViewer.jsx';
import { margenPct, sobre, pctTexto } from '../lib/margen.js';
import { mostrarCantidad } from '../lib/cantidades.js';
import { fallaDeUnidades, leerPaso, mensajeDeUnidades, mostrarSeis, pasoDeUnidad, precioPorTrae, ventaForm, ventaPayload } from '../lib/fichaVenta.js';
import { useSuppliers, useBranches } from '../hooks/useMasters.js';
import { useStockMovements, useStockLocations, useUomUnits } from '../hooks/useOperations.js';
import { unidadesDeCompra, unidadesDeProducto } from '../lib/unidades.js';
import { fechaISO, ultimosMeses } from '../lib/fechas.js';
import { nombreMes } from '../i18n/meses.js';
import { createAdjustment, listStock, listLots, getStockAlerts } from '../api/inventory.js';
import { listSettings } from '../api/wave2.js';
import { stockEnUbicaciones, stockPorSucursal } from '../lib/branchStock.js';
import { DEFAULT_THRESHOLDS, MOVEMENT_TYPES, needsAttention, thresholdsFrom } from '../lib/lots.js';
import { moduleEnabled } from '../lib/modules.js';
import InventoryLotsPanel, { MovementBadge } from '../components/InventoryLotsPanel.jsx';
import StockAdjustmentForm from '../components/StockAdjustmentForm.jsx';
import StockRelocationForm from '../components/StockRelocationForm.jsx';
import StockLevelsEditor from '../components/StockLevelsEditor.jsx';
import InventoryAlertsCenter from '../components/InventoryAlertsCenter.jsx';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const Qs = Q;

// itemType: sellable = se vende en POS · raw_material = se consume en proyectos
// · service = mano de obra, sin existencias.
// Etiqueta y color del tipo de artículo en la tabla.
const ITEM_TYPES = {
  sellable:     { label: 'POS',           variant: 'success' },
  raw_material: { get label() { return i18n.t('inventory.itemTypeRaw', 'Materia prima'); }, variant: 'info'    },
  service:      { get label() { return i18n.t('inventory.servicio', 'Servicio'); },      variant: 'warning' },
};

const EMPTY_FORM = { name: '', sku: '', cat: '', unit: 'Unidad', purchaseUnit: '', purchaseFactor: '', itemType: 'sellable', supplierId: '', cost: '', price: '', stock: '', stockBranch: '', stockLot: '', stockExpiry: '', min: '', desc: '', active: true, lotControl: 'none', expCritical: '', expWarning: '', vaccine: false, height: '', width: '', depth: '', dimensionUnit: null, madeToOrder: false, ...ventaForm(null) };

function InventoryModule({ pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { items: CATEGORIES, reload: recargarCategorias } = useCategoryTree();
  const { items: SUPPLIERS } = useSuppliers();
  const { items: BRANCHES } = useBranches();
  const { items: UNIDADES } = useUomUnits();
  // Kárdex: sin mes, los últimos movimientos; con mes, todos los de ese mes.
  const [kardex, setKardex] = useStateInv({ mes: '', buscar: '', tipo: '', sucursal: '' });
  const filtraKardex = (k) => (e) => setKardex((f) => ({ ...f, [k]: e.target.value }));
  const { items: movementsRaw, reload: reloadMovements } = useStockMovements(kardex.mes ? { mes: kardex.mes } : {});
  const { items: LOCATIONS } = useStockLocations();
  // Kardex: mapea los movimientos del backend a la forma de la vista.
  const STOCK_MOVEMENTS = useMemoInv(() => movementsRaw.map((m) => ({
    date: m.createdAt ? fechaISO(m.createdAt) : '',
    type: m.movementType,
    sku: m.sku || '',
    name: m.productName,
    qty: Number(m.quantity || 0),
    ref: m.refId || '—',
    user: m.userName || (m.userId ? `#${m.userId}` : '—'),
    lot: m.lotCode || '',
    branchId: m.branchId,
  })), [movementsRaw]);
  const movimientosVistos = useMemoInv(() => {
    const q = kardex.buscar.trim().toLowerCase();
    return STOCK_MOVEMENTS.filter((m) => (!kardex.tipo || m.type === kardex.tipo)
      && (!kardex.sucursal || String(m.branchId) === kardex.sucursal)
      && (!q || `${m.name} ${m.sku} ${m.ref} ${m.lot}`.toLowerCase().includes(q)));
  }, [STOCK_MOVEMENTS, kardex]);
  // Lotes con existencia (GET /api/stock/lots) y los días del semáforo
  // (Configuración → Inventario). Lo que pide atención: vencido o por vencer.
  const [lotes, setLotes] = useStateInv({ rows: [], loading: true, error: null });
  const [umbrales, setUmbrales] = useStateInv(DEFAULT_THRESHOLDS);
  const reloadLots = useCallbackInv(() => listLots()
    .then((rows) => setLotes({ rows: Array.isArray(rows) ? rows : [], loading: false, error: null }))
    .catch((e) => setLotes({ rows: [], loading: false, error: e })), []);
  useEffectInv(() => {
    reloadLots();
    listSettings().then((rows) => setUmbrales(thresholdsFrom(rows))).catch(() => {});
  }, [reloadLots]);
  const EXPIRING_SOON = useMemoInv(() => lotes.rows.filter((r) => needsAttention(r, umbrales)), [lotes.rows, umbrales]);
  // Centro de alertas (GET /api/stock/alerts): lo mismo que cuenta el menú.
  const [alertas, setAlertas] = useStateInv({ report: null, loading: true, error: null });
  const reloadAlerts = useCallbackInv(() => getStockAlerts()
    .then((report) => setAlertas({ report, loading: false, error: null }))
    .catch((e) => setAlertas({ report: null, loading: false, error: e })), []);
  useEffectInv(() => { reloadAlerts(); }, [reloadAlerts]);
  const alertasAccionables = Number(alertas.report?.actionable || 0);
  // Tras un ajuste, una baja, una cuarentena o un reabastecimiento cambian
  // lotes, kárdex, existencias y alertas.
  const [cat, setCat] = useStateInv('todos');
  const [search, setSearch] = useStateInv('');
  const [stockFilter, setStockFilter] = useStateInv('all'); // all, low, ok, out
  // La tabla trae solo la página que se ve, y los totales los suma el ERP: con
  // miles de productos, descargarlos todos para sumarlos tardaba más que verlos.
  const filtro = { search, categoryId: cat === 'todos' ? null : cat, stock: stockFilter === 'all' ? '' : stockFilter };
  const hayFiltro = Boolean(search.trim() || filtro.categoryId || filtro.stock);
  const { items: PRODUCTS, total: encontrados, loading: cargandoProductos, error: errorProductos, reload: recargarPagina, remote } = useProductPage(filtro);
  const resumen = useProductSummary();
  const filtrados = useProductSummary(hayFiltro ? filtro : null);
  /** Los de la fila de totales: de lo filtrado o de todo. */
  const totales = hayFiltro ? filtrados : resumen;
  const { reload: recargarResumen } = resumen;
  const { reload: recargarFiltrados } = filtrados;
  const reloadProducts = useCallbackInv(() => Promise.all([recargarPagina(), recargarResumen(), recargarFiltrados()]),
    [recargarPagina, recargarResumen, recargarFiltrados]);
  const recargarInventario = useCallbackInv(async () => {
    await Promise.all([reloadLots(), reloadMovements(), reloadProducts(), reloadAlerts()]);
  }, [reloadLots, reloadMovements, reloadProducts, reloadAlerts]);
  // La campana trae aquí con ?tab=alertas.
  const [params] = useSearchParams();
  const [tab, setTab] = useStateInv(() => params.get('tab') || 'productos');
  useEffectInv(() => { const pedido = params.get('tab'); if (pedido) setTab(pedido); }, [params]);
  const [selected, setSelected] = useStateInv(null);
  // Foto del producto a pantalla completa: { src, title } mientras el visor está abierto.
  const [visor, setVisor] = useStateInv(null);
  const verFoto = (p) => {
    productImageUrl(p.id, p.imageVersion, 'full').then((src) => { if (src) setVisor({ src, title: p.name }); });
  };
  // Existencias reales del producto abierto, por sucursal (GET /api/stock?productId=).
  const [stockSucursal, setStockSucursal] = useStateInv({ rows: [], loading: false, error: null });
  const [selRows, setSelRows] = useStateInv([]);
  const [showNew, setShowNew] = useStateInv(false);
  const [form, setForm] = useStateInv(EMPTY_FORM);
  const [editing, setEditing] = useStateInv(null);   // el producto que se edita; nulo = uno nuevo
  const editingId = editing?.id ?? null;
  const [saving, setSaving] = useStateInv(false);
  // Foto elegida en el formulario; se aplica al guardar (ver ProductImagePicker).
  const [imageChange, setImageChange] = useStateInv(null);
  // Productos que propuso el asistente y esperan precio (no salen en la lista).
  const [porRevisar, setPorRevisar] = useStateInv(0);
  const cargarPorRevisar = useCallbackInv(() => {
    productReviewCount().then((r) => setPorRevisar(Number(r?.pending) || 0)).catch(() => setPorRevisar(0));
  }, []);
  useEffectInv(() => { cargarPorRevisar(); }, [cargarPorRevisar]);
  useEffectInv(() => {
    if (!selected?.id) return undefined;
    let vivo = true;
    setStockSucursal({ rows: [], loading: true, error: null });
    listStock({ productId: selected.id })
      .then((filas) => { if (vivo) setStockSucursal({ rows: Array.isArray(filas) ? filas : [], loading: false, error: null }); })
      .catch((e) => { if (vivo) setStockSucursal({ rows: [], loading: false, error: e }); });
    return () => { vivo = false; };
  }, [selected?.id]);

  // Acciones de producto (reutilizadas por la tabla y el drawer de detalle)
  const firstCatId = () => CATEGORIES[0]?.id ?? '';

  // La existencia inicial entra a una bodega: con una sola sucursal no hay qué elegir.
  const sucursalesActivas = BRANCHES.filter((b) => b.status === 'active');
  const sucursalInicial = String(form.stockBranch || sucursalesActivas[0]?.id || '');
  const llevaExistencias = form.itemType !== 'service' && !form.madeToOrder;
  const conLotes = llevaExistencias && form.lotControl !== 'none';
  const existenciaInicial = editingId == null && llevaExistencias ? Number(form.stock) || 0 : 0;

  const openNew = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, cat: firstCatId() });
    setImageChange(null);
    setShowNew(true);
  };
  const viewProduct = (p) => setSelected(p);
  const editProduct = (p) => {
    // Redirige al formulario en modo edición, precargando los datos del producto.
    setSelected(null);
    setEditing(p);
    setForm({
      name: p.name ?? '', sku: p.sku ?? '', cat: p.cat ?? firstCatId(),
      unit: p.unit ?? 'Unidad',
      purchaseUnit: p.purchaseUnit ?? '',
      purchaseFactor: (p.purchaseFactor ?? 1) == 1 ? '' : String(p.purchaseFactor),
      itemType: p.itemType ?? 'sellable', supplierId: p.supplierId ?? p.suppliers?.[0]?.supplierId ?? '',
      cost: p.cost ?? p.suppliers?.[0]?.unitCost ?? '', price: p.price ?? '', stock: p.stock ?? '', min: p.min ?? '',
      desc: p.description ?? '', active: (p.status ?? 'ACTIVE') !== 'INACTIVE', lotControl: p.lotControl ?? 'none',
      expCritical: p.expiryCriticalDays ?? '', expWarning: p.expiryWarningDays ?? '',
      vaccine: Boolean(p.vaccine),
      height: p.height ?? '', width: p.width ?? '', depth: p.depth ?? '', dimensionUnit: p.dimensionUnit ?? null,
      madeToOrder: p.tracksStock === false,
      ...ventaForm(p),
    });
    setImageChange(null);
    setShowNew(true);
  };
  const saveProduct = async () => {
    if (!form.name.trim() || !form.sku.trim()) {
      if (pushToast) pushToast(t('inventory.nombreYSkuSonObligatorios', 'Nombre y SKU son obligatorios'), 'danger');
      return;
    }
    if (form.itemType === 'raw_material' && (!form.supplierId || !(Number(form.cost) > 0))) {
      if (pushToast) pushToast(t('inventory.laMateriaPrimaRequiereProveedorY', 'La materia prima requiere proveedor y costo para ese proveedor'), 'danger');
      return;
    }
    if (form.sellStep != null && leerPaso(form.sellStep) == null) {
      if (pushToast) pushToast(t('productSale.sellStepError', 'Revisa «Se vende de a»: debe ser un número mayor que cero, con hasta 3 decimales'), 'danger');
      return;
    }
    const fallaUnidades = form.itemType === 'sellable' ? fallaDeUnidades(form) : null;
    if (fallaUnidades) { if (pushToast) pushToast(mensajeDeUnidades(fallaUnidades, t), 'danger'); return; }
    // Lo de la existencia inicial se revisa antes: así el producto no queda a medias.
    const faltaInicial = existenciaInicial < 0 ? t('inventory.initialNegative', 'El stock inicial no puede ser negativo')
      : !(existenciaInicial > 0) ? null
        : !sucursalInicial ? t('inventory.initialBranch', 'Elige la sucursal donde está el stock inicial')
          : conLotes && !form.stockLot.trim() ? t('inventory.initialLot', 'Indica el lote del stock inicial')
            : form.lotControl === 'lot_expiry' && !form.stockExpiry ? t('inventory.initialExpiry', 'Indica el vencimiento del lote inicial') : null;
    if (faltaInicial) { if (pushToast) pushToast(faltaInicial, 'danger'); return; }
    const payload = {
      name: form.name.trim(),
      sku: form.sku.trim(),
      categoryId: form.cat || null,
      unit: form.unit,
      // Vacío = se compra como se guarda. El backend normaliza el factor a 1.
      purchaseUnit: form.purchaseUnit.trim() || null,
      purchaseFactor: Number(form.purchaseFactor) || 1,
      itemType: form.itemType,
      cost: Number(form.cost) || 0,
      price: Number(form.price) || 0,
      supplierId: form.itemType === 'raw_material' && form.supplierId ? Number(form.supplierId) : null,
      supplierCost: form.itemType === 'raw_material' ? Number(form.cost) || null : null,
      minStock: Number(form.min) || 0,
      status: form.active ? 'ACTIVE' : 'INACTIVE',
      ...dimensionsPayload(form),
      ...ventaPayload(form),
      // Siempre se manda: vacío = sin descripción (el backend la quita).
      description: form.desc.trim(),
      // Lo que no lleva existencias (servicio o hecho a pedido) tampoco lleva lotes.
      lotControl: llevaExistencias ? form.lotControl : 'none',
      // Semáforo propio del insumo; vacío = el de la empresa.
      expiryCriticalDays: form.lotControl === 'lot_expiry' && String(form.expCritical) !== '' ? Number(form.expCritical) : null,
      expiryWarningDays: form.lotControl === 'lot_expiry' && String(form.expWarning) !== '' ? Number(form.expWarning) : null,
      // Vacuna (Salud): solo algo que lleva existencias puede aplicarse y anotarse en el carnet.
      vaccine: llevaExistencias && Boolean(form.vaccine),
    };
    setSaving(true);
    try {
      let id = editingId;
      if (editingId != null) {
        await updateProduct(editingId, payload);
      } else {
        id = (await createProduct(payload))?.id;
      }
      // El stock inicial entra como un ajuste: queda en el kárdex y en contabilidad.
      // Si falla, el producto ya quedó guardado y se avisa solo lo del stock.
      let stockError = null;
      if (existenciaInicial > 0 && id != null) {
        try {
          await createAdjustment({
            productId: id, branchId: Number(sucursalInicial), locationId: null, quantity: existenciaInicial,
            batch: conLotes ? form.stockLot.trim() : null, expiry: conLotes && form.stockExpiry ? form.stockExpiry : null, lotId: null,
            note: t('lots.adjust.reason.inicial', 'Existencia inicial'), reason: 'inicial',
          });
        } catch (e) {
          stockError = e?.message || t('inventory.initialFailed', 'No se pudo registrar.');
        }
      }
      // La foto va aparte: al crear hace falta el id. Si falla, el producto ya
      // quedó guardado y se avisa solo lo de la foto.
      let fotoError = null;
      if (imageChange && id != null) {
        try {
          if (imageChange.kind === 'set') await uploadProductImage(id, imageChange.upload);
          else if (imageChange.kind === 'remove') await deleteProductImage(id);
        } catch (e) {
          fotoError = e?.message || t('productImage.err.upload', 'No se pudo subir la foto');
        }
      }
      await (existenciaInicial > 0 && !stockError ? recargarInventario() : reloadProducts());
      if (imageChange?.kind === 'set') URL.revokeObjectURL(imageChange.previewUrl);
      setImageChange(null);
      if (pushToast) pushToast(editingId != null ? t('inventory.actualizado', '"{{name}}" actualizado', { name: payload.name }) : t('inventory.creado', '"{{name}}" creado', { name: payload.name }), 'success');
      if (stockError && pushToast) pushToast(t('inventory.initialError', 'El producto se guardó, pero su stock inicial no: {{msg}} Regístralo en «Ajustes & transferencias».', { msg: stockError }), 'danger');
      if (fotoError && pushToast) pushToast(t('productImage.err.saved', 'El producto se guardó, pero la foto no: {{msg}}', { msg: fotoError }), 'danger');
      setShowNew(false);
    } catch (err) {
      if (pushToast) pushToast(err?.message || t('inventory.noSePudoGuardarElProducto', 'No se pudo guardar el producto'), 'danger');
    } finally {
      setSaving(false);
    }
  };
  const deleteProduct = async (p) => {
    const ok = await confirm({
      title: t('inventory.eliminarProducto', 'Eliminar producto'),
      message: t('inventory.seguroQueQueresEliminarEstaAccion', '¿Seguro que querés eliminar "{{name}}"? Esta acción no se puede deshacer.', { name: p.name }),
      confirmLabel: t('common.delete', 'Eliminar'),
      danger: true,
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await eliminarProducto(p.id);
      await reloadProducts();
      if (pushToast) pushToast(t('inventory.eliminado', '"{{name}}" eliminado', { name: p.name }), 'success');
      if (selected && selected.id === p.id) setSelected(null);
    } catch (err) {
      if (pushToast) pushToast(err?.message || t('inventory.noSePudoEliminarElProducto', 'No se pudo eliminar el producto'), 'danger');
    }
  };

  const [priceModal, setPriceModal] = useStateInv(null);

  /**
   * Acciones de fila explícitas.
   *
   * DataTable arma ver/editar/eliminar solo a partir de onView/onEdit/onDelete,
   * y `actions` las reemplaza por completo: para sumar un cuarto botón hay que
   * redeclarar los tres.
   */
  const rowActions = (p) => (
    <>
      <button className="icon-btn" title={t('inventory.compararPreciosDeProveedor', 'Comparar precios de proveedor')} aria-label={t('inventory.compararPreciosDeProveedor', 'Comparar precios de proveedor')}
        onClick={() => setPriceModal(p)}><Icon name="pricecompare" size={18} /></button>
      <button className="icon-btn" title={t('common.view', 'Ver')} aria-label={t('common.view', 'Ver')}
        onClick={() => viewProduct(p)}><Icon name="eye" size={18} /></button>
      <button className="icon-btn" title={t('common.edit', 'Editar')} aria-label={t('common.edit', 'Editar')}
        onClick={() => editProduct(p)}><Icon name="edit" size={18} /></button>
      <button className="icon-btn" title={t('common.delete', 'Eliminar')} aria-label={t('common.delete', 'Eliminar')}
        onClick={() => deleteProduct(p)}><Icon name="trash" size={18} /></button>
    </>
  );

  // La marca de vacuna solo tiene sentido con el módulo Salud (carnet del paciente).
  const saludActivo = moduleEnabled('salud');
  const lotControlLabel = (c) => (c === 'lot_expiry'
    ? t('lots.control.lotExpiry', 'Lote y vencimiento')
    : c === 'lot' ? t('lots.control.lot', 'Lote') : '—');

  // Columnas de la tabla de productos. Las que se ordenan llevan la clave con que las conoce el ERP.
  const productColumns = [
    { key: 'sku', header: t('inventory.headers.sku', 'SKU / Código'), sortable: true, mono: true, card: 'subtitle', hideOnTablet: true },
    { key: 'name', header: t('inventory.headers.product', 'Producto'), sortable: true, card: 'title',
      render: (p) => (
        <div className="inv-prod-cell">
          <ProductThumb product={p} className="inv-prod-thumb" />
          <div><div style={{ fontWeight: 500 }}>{p.name}</div><div className="muted" style={{ fontSize: 11 }}>{[p.unit, p.brand].filter(Boolean).join(' · ')}</div></div>
        </div>
      ) },
    { key: 'category', header: t('inventory.headers.category', 'Categoría'), sortable: true, hideOnTablet: true, render: (p) => p.catName },
    { key: 'itemType', header: t('inventory.headers.itemType', 'Tipo'), sortable: true, card: 'badge', hideOnTablet: true,
      render: (p) => {
        const it = ITEM_TYPES[p.itemType] || ITEM_TYPES.sellable;
        return <span className={`badge-m3 ${it.variant}`}>{it.label}</span>;
      } },
    { key: 'cost', header: t('inventory.headers.cost', 'Costo'), align: 'right', sortable: true, card: 'hide', hideOnTablet: true, render: (p) => Q(p.cost) },
    { key: 'price', header: t('inventory.headers.price', 'Precio'), align: 'right', sortable: true, card: 'amount',
      render: (p) => (<span style={{ fontWeight: 500 }}>{Q(p.price)}</span>) },
    { key: 'margin', header: t('inventory.headers.margin', 'Margen'), align: 'right', sortable: true, card: 'hide', hideOnTablet: true, hideOnLaptop: true,
      // Sin precio (por confirmar) no hay margen: «—», y al ordenar va al final.
      render: (p) => {
        const m = margenPct(p.price, p.cost);
        if (m == null) return <span className="muted">—</span>;
        return <span style={{ color: m > 30 ? 'var(--success)' : m > 15 ? 'var(--text-2)' : 'var(--warning)' }}>{pctTexto(m)}</span>;
      } },
    { key: 'stock', header: t('inventory.headers.stock', 'Stock'), align: 'right', sortable: true,
      render: (p) => (<span style={{ fontWeight: 500, color: p.stock === 0 ? 'var(--danger)' : p.stock < p.min ? 'var(--warning)' : 'var(--text)' }}>{mostrarCantidad(p.stock)}</span>) },
    { key: 'minStock', header: t('inventory.headers.min', 'Mín'), align: 'right', sortable: true, className: 'muted', card: 'hide', hideOnTablet: true, render: (p) => mostrarCantidad(p.min) },
    { key: 'lotControl', header: t('lots.control.short', 'Lotes'), sortable: true, className: 'muted', card: 'hide', hideOnTablet: true, hideOnLaptop: true,
      render: (p) => lotControlLabel(p.lotControl) },
  ];

  // Para el recorrido guiado (tours/inventory.js); los ajustes publican lo suyo desde su formulario.
  useTourScreen({
    busy: showNew || Boolean(selected) || Boolean(priceModal) || Boolean(visor) || tab === 'carga',
    creando: showNew && editingId == null,
    conDatos: Boolean(form.name.trim() && form.sku.trim()),
    conPrecio: Number(form.cost) > 0 && Number(form.price) > 0,
    viendo: Boolean(selected),
    verTab: setTab,
    nuevoProducto: openNew,
    llenar: (datos) => setForm((f) => ({ ...f, ...datos })),
    cerrarNuevo: () => setShowNew(false),
    guardarNuevo: saveProduct,
    quitarFiltros: () => { setSearch(''); setCat('todos'); setStockFilter('all'); },
    abrirProducto: () => { const p = PRODUCTS.find((x) => x.stock > 0) || PRODUCTS[0]; if (p) viewProduct(p); },
    cerrarProducto: () => setSelected(null),
  });

  if (tab === 'carga') {
    return (
      <CatalogLoad branches={BRANCHES} pushToast={pushToast} onBack={() => setTab('productos')}
        onLoaded={() => { recargarInventario(); recargarCategorias(); }} />
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('inventory.title', 'Inventario')}</h1>
          <div className="page-subtitle">{resumen.ver(resumen.products.toLocaleString('es-GT'))} {t('inventory.skusActivos', 'SKUs activos ·')} {CATEGORIES.length} {t('inventory.categoriasValorCost', 'categorías · Valor cost.')} <span className="mono">{resumen.ver(Qs(resumen.valueCost))}</span></div>
        </div>
        <div className="page-head-actions">
          <Button icon="upload" onClick={() => setTab('carga')} data-tour="inv-load">{t('catalogLoad.title', 'Cargar catálogo')}</Button>
          <Button icon="plus" variant="accent" onClick={openNew} data-tour="inv-new">{t('inventory.newProduct', 'Nuevo producto')}</Button>
        </div>
      </div>

      {/* Stats row */}
      <div className="stat-grid" data-tour="inv-figures">
        <StatCard
          icon="box" tone="pri"
          label={t('inventory.totalSkus', 'Total SKUs')}
          value={resumen.ver(resumen.products.toLocaleString('es-GT'))}
          foot={<>{CATEGORIES.length} {t('inventory.categorias', 'categorías')}</>}
        />
        <StatCard
          icon="cash" tone="ter"
          label={t('inventory.valorInventarioCosto', 'Valor inventario (costo)')}
          value={resumen.ver(Qs(resumen.valueCost))}
          foot={t('inventory.valueAtCostFoot', 'Existencias de hoy a costo base')}
        />
        <StatCard
          icon="tag" tone="sec"
          label={t('inventory.margenPotencial', 'Margen potencial')}
          value={resumen.ver(Qs(resumen.valueSale - resumen.valueCost))}
          foot={<>{pctTexto(sobre(resumen.valueSale - resumen.valueCost, resumen.valueCost))} {t('inventory.sobreCosto', 'sobre costo')}</>}
        />
        <StatCard
          icon="alert" tone="err"
          label={t('inventory.requiereAtencion', 'Requiere atención')}
          valueColor={'var(--warning)'}
          value={alertasAccionables}
          trend={{ dir: 'down', label: <>{t('alerts.statBelow', '{{count}} bajo mínimo o por reponer', { count: Number(alertas.report?.summary?.below_min || 0) + Number(alertas.report?.summary?.reorder || 0) })} · {t('lots.attention', '{{count}} lotes vencidos o por vencer', { count: Number(alertas.report?.summary?.expired || 0) + Number(alertas.report?.summary?.expiring || 0) })}</> }}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab==='productos'?'active':''}`} onClick={() => setTab('productos')}>
          {t('inventory.tabs.products', 'Productos')} <span className="count">{resumen.ver(resumen.products.toLocaleString('es-GT'))}</span>
        </div>
        <div className={`tab ${tab==='revision'?'active':''}`} onClick={() => setTab('revision')}>
          {t('productReview.tab', 'Por revisar')} <span className="count" style={porRevisar ? { color: 'var(--warning)' } : undefined}>{porRevisar}</span>
        </div>
        <div className={`tab ${tab==='kardex'?'active':''}`} onClick={() => setTab('kardex')}>
          {t('inventory.tabs.movements', 'Kárdex / Movimientos')} <span className="count">{STOCK_MOVEMENTS.length}</span>
        </div>
        <div className={`tab ${tab==='lotes'?'active':''}`} onClick={() => setTab('lotes')}>
          {t('inventory.tabs.lots', 'Lotes & vencimientos')} <span className="count">{EXPIRING_SOON.length}</span>
        </div>
        <div className={`tab ${tab==='alertas'?'active':''}`} onClick={() => setTab('alertas')}>
          {t('inventory.tabs.alerts', 'Alertas')} <span className="count" style={{color:'var(--danger)'}}>{alertasAccionables}</span>
        </div>
        <div className={`tab ${tab==='ajustes'?'active':''}`} onClick={() => setTab('ajustes')}>
          {t('inventory.ajustesTransferencias', 'Ajustes & transferencias')}
        </div>
        <div className={`tab ${tab==='valoracion'?'active':''}`} onClick={() => setTab('valoracion')}>
          {t('inventory.valoracion', 'Valoración')}
        </div>
        <SlideIndicator />
      </div>

      {tab === 'productos' && (
        <>
          <div className="filterbar" data-tour="inv-search">
            <div className="filterbar-search">
              <Icon name="search" size={12}/>
              <input className="input" placeholder={t('inventory.searchPlaceholder', 'Buscar por nombre, código, marca…')} value={search} onChange={e=>setSearch(e.target.value)}/>
            </div>
            <Autocomplete value={cat} onChange={(id) => setCat(id == null || id === '' ? 'todos' : String(id))}
              options={[{ id: 'todos', name: t('inventory.todasLasCategorias', 'Todas las categorías') }, ...CATEGORIES.map((c) => ({ id: c.id, name: c.name }))]}
              allowClear={false}
              emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('inventory.headers.category', 'Categoría')} />
            <div className="row gap-6">
              {[
                ['all', t('common.all', 'Todos')],
                ['ok', t('inventory.stockOk', 'Stock OK')],
                ['low', t('inventory.stockBajo', 'Stock bajo')],
                ['out', t('inventory.agotados', 'Agotados')]
              ].map(([id, lbl]) => (
                <button key={id} className={`chip ${stockFilter===id?'active':''}`} onClick={()=>setStockFilter(id)}>{lbl}</button>
              ))}
            </div>
            <div className="grow"></div>
            <span className="muted mono" style={{fontSize:11}}>{encontrados.toLocaleString('es-GT')} {t('inventory.resultados', 'resultados')}</span>
          </div>

          <DataTable
            data-tour="inv-list"
            rowKey={(p) => p.sku}
            columns={productColumns}
            rows={PRODUCTS}
            remote={remote}
            loading={cargandoProductos && PRODUCTS.length === 0}
            selectable
            selected={selRows}
            onSelectedChange={setSelRows}
            density="compact"
            totals={{ sku: 'Total', stock: totales.ver(mostrarCantidad(totales.stock)) }}
            title={t('inventory.productos', '{{n}} productos', { n: encontrados.toLocaleString('es-GT') })}
            onRowClick={viewProduct}
            actions={rowActions}
            onRefresh={() => { reloadProducts(); pushToast && pushToast(t('inventory.actualizandoProductos', 'Actualizando productos…')); }}
            empty={errorProductos ? t('inventory.loadError', 'No se pudieron cargar los productos. Vuelve a intentarlo con el botón de actualizar.')
              : t('inventory.emptyFiltered', 'Sin productos que coincidan con el filtro')}
            emptyIcon="box"
          />
        </>
      )}

      {tab === 'revision' && (
        <ProductReviewPanel
          categories={CATEGORIES.filter((c) => c.id !== 'todos')}
          pushToast={pushToast}
          onChanged={() => { cargarPorRevisar(); reloadProducts(); }}
        />
      )}

      {tab === 'kardex' && (
        <>
          <div className="filterbar">
            <input className="input" placeholder={t('inventory.searchMovements', 'Buscar producto, SKU o ref…')} style={{width:280}}
              value={kardex.buscar} onChange={filtraKardex('buscar')}/>
            <select className="input" value={kardex.tipo} onChange={filtraKardex('tipo')} aria-label={t('inventory.headers.type', 'Tipo')}>
              <option value="">{t('inventory.todosLosMovimientos', 'Todos los movimientos')}</option>
              {Object.entries(MOVEMENT_TYPES).map(([id, m]) => <option key={id} value={id}>{t(`lots.movement.${id}`, m.label)}</option>)}
            </select>
            <select className="input" value={kardex.sucursal} onChange={filtraKardex('sucursal')} aria-label={t('common.branch', 'Sucursal')}>
              <option value="">{t('inventory.todasLasSucursales', 'Todas las sucursales')}</option>
              {BRANCHES.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <div className="grow"></div>
            <select className="input" value={kardex.mes} onChange={filtraKardex('mes')} aria-label={t('common.month', 'Mes')}>
              <option value="">{t('inventory.ultimosMovimientos', 'Últimos movimientos')}</option>
              {ultimosMeses(12).map((m) => <option key={m} value={m}>{`${nombreMes(Number(m.slice(5)) - 1)} ${m.slice(0, 4)}`}</option>)}
            </select>
          </div>
          <div className="card card-outlined" data-tour="inv-kardex">
            <table className="mtable tbl-stack" data-title-col="3">
              <thead>
                <tr>
                  <th>{t('inventory.headers.date', 'Fecha')}</th>
                  <th>{t('inventory.headers.type', 'Tipo')}</th>
                  <th>{t('inventory.headers.sku', 'SKU / Código')}</th>
                  <th>{t('inventory.headers.product', 'Producto')}</th>
                  <th className="r">{t('inventory.headers.quantity', 'Cantidad')}</th>
                  <th className="hide-tablet">{t('inventory.headers.lot', 'Lote')}</th>
                  <th>{t('inventory.headers.reference', 'Referencia')}</th>
                  <th>{t('inventory.headers.user', 'Usuario')}</th>
                </tr>
              </thead>
              <tbody>
                {movimientosVistos.length === 0 && (
                  <tr><td colSpan={8} className="muted">{t('inventory.sinMovimientos', 'Sin movimientos con esos filtros')}</td></tr>
                )}
                {movimientosVistos.map((m, i) => (
                  <tr key={i}>
                    <td className="num">{m.date}</td>
                    <td><MovementBadge type={m.type} /></td>
                    <td><span className="sku">{m.sku.slice(-7)}</span></td>
                    <td>{m.name}</td>
                    <td className="r num" style={{ color: m.qty> 0 ? 'var(--md-success)' : 'var(--md-error)', fontWeight:500 }}>
                      {m.qty > 0 ? '+' : ''}{m.qty}
                    </td>
                    <td className="hide-tablet"><span className="sku">{m.lot || '—'}</span></td>
                    <td><span className="sku">{m.ref}</span></td>
                    <td>{m.user}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'lotes' && (
        <InventoryLotsPanel rows={lotes.rows} loading={lotes.loading} error={lotes.error}
          onReload={recargarInventario} branches={BRANCHES} thresholds={umbrales} pushToast={pushToast} />
      )}

      {tab === 'alertas' && (
        <div data-tour="inv-alerts">
          <InventoryAlertsCenter report={alertas.report} loading={alertas.loading} error={alertas.error}
            onReload={recargarInventario} branches={BRANCHES} locations={LOCATIONS} pushToast={pushToast} />
        </div>
      )}

      {tab === 'ajustes' && (
        <div className="inv-adjust-grid">
          <StockAdjustmentForm branches={BRANCHES} locations={LOCATIONS} pushToast={pushToast} onDone={recargarInventario} />
          <StockRelocationForm branches={BRANCHES} locations={LOCATIONS} pushToast={pushToast} onDone={recargarInventario} />
        </div>
      )}

      {tab === 'valoracion' && <InventoryValuation resumen={resumen} />}

      {priceModal && (
        <SupplierPriceModal product={priceModal} pushToast={pushToast} onClose={() => setPriceModal(null)} />
      )}

      {/* Detail drawer */}
      {selected && (
        <>
          <div className="drawer-overlay" onClick={() => setSelected(null)}/>
          <div className="drawer">
            <div className="drawer-head">
              <div>
                <div className="code muted" style={{fontSize:11}}>{selected.sku}</div>
                <h3 style={{margin:0, marginTop:2, fontSize: 16}}>{selected.name}</h3>
              </div>
              <button className="icon-btn" onClick={() => setSelected(null)}><Icon name="x"/></button>
            </div>
            <div className="drawer-body">
              {selected.imageVersion != null && (
                <button type="button" className="inv-drawer-photo" onClick={() => verFoto(selected)}
                  title={t('imageViewer.open', 'Ver imagen completa')} aria-label={t('imageViewer.open', 'Ver imagen completa')}>
                  <ProductThumb product={selected} size="full" />
                  <span className="photo-expand" aria-hidden="true">⤢</span>
                </button>
              )}
              <div className="stat-grid" style={{gridTemplateColumns:'1fr 1fr', marginBottom:12}}>
                <StatCard icon="box"
                  tone="pri"
                  label={t('inventory.stockTotal', 'Stock total')}
                  value={selected.stock}
                  foot={<>{t('inventory.headers.min', 'Mín')} {selected.min} · {selected.unit}</>}
                />
                <StatCard icon="tag"
                  tone="ter"
                  label={t('inventory.headers.price', 'Precio')}
                  value={Q(selected.price)}
                  trend={{ dir: margenPct(selected.price, selected.cost) == null ? null : 'up',
                    label: <>{t('inventory.headers.margin', 'Margen')} {pctTexto(margenPct(selected.price, selected.cost))}</> }}
                />
              </div>

              <div className="card" style={{marginBottom:12}}>
                <div className="card-head"><h3>{t('inventory.generalData', 'Datos generales')}</h3><Button icon="edit" variant="ghost" size="sm" onClick={() => editProduct(selected)}>{t('common.edit', 'Editar')}</Button></div>
                <div className="card-body" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:'10px 14px', fontSize: 12}}>
                  <div><div className="muted" style={{fontSize:11}}>{t('inventory.headers.category', 'Categoría')}</div><div>{selected.catName || '—'}</div></div>
                  <div><div className="muted" style={{fontSize:11}}>{t('inventory.unidad', 'Unidad')}</div><div>{selected.unit}</div></div>
                  {selected.brand && <div><div className="muted" style={{fontSize:11}}>{t('productSale.brand', 'Marca')}</div><div>{selected.brand}</div></div>}
                  {selected.barcodes.length > 0 && <div><div className="muted" style={{fontSize:11}}>{t('productSale.barcodes', 'Códigos de barras')}</div><div className="mono">{selected.barcodes.join(', ')}</div></div>}
                  {selected.itemType === 'sellable' && <div><div className="muted" style={{fontSize:11}}>{t('productSale.sellStep', 'Se vende de a')}</div><div className="mono">{mostrarCantidad(selected.sellStep)}</div></div>}
                  {[{ id: 0, name: selected.unit, volumePrices: selected.volumePrices }, ...selected.saleUnits.filter((u) => u.active !== false)].some((u) => u.volumePrices?.length) && (
                    <div className="sale-units-view"><div className="muted sale-units-view-label">{t('productSale.volume', 'Precio por volumen')}</div>
                      {[{ id: 0, name: selected.unit, volumePrices: selected.volumePrices }, ...selected.saleUnits.filter((u) => u.active !== false)].flatMap((u) => (u.volumePrices ?? []).map((v) => (
                        <div key={`${u.id}-${v.minQuantity}`}>{t('productSale.volumeLine', 'Desde {{n}} {{unit}}', { n: mostrarCantidad(v.minQuantity), unit: u.name })} <span className="mono">{Q(v.price)}</span></div>
                      )))}
                    </div>
                  )}
                  {selected.saleUnits.some((u) => u.active !== false) && (
                    <div className="sale-units-view"><div className="muted sale-units-view-label">{t('productSale.alsoSold', 'También se vende por')}</div>
                      {selected.saleUnits.filter((u) => u.active !== false).map((u) => (
                        <div key={u.id}>{u.name} <span className="muted">({mostrarSeis(u.factor)} {selected.unit})</span> <span className="mono">{Q(u.price ?? precioPorTrae(selected.price, u.factor))}</span></div>
                      ))}
                    </div>
                  )}
                  <div><div className="muted" style={{fontSize:11}}>{t('inventory.costoUnitario', 'Costo unitario')}</div><div className="mono">{Q(selected.cost)}</div></div>
                  <div><div className="muted" style={{fontSize:11}}>{t('inventory.precioVenta', 'Precio venta')}</div><div className="mono">{Q(selected.price)}</div></div>
                  <div><div className="muted" style={{fontSize:11}}>{t('lots.control.label', 'Control de lotes')}</div><div>{lotControlLabel(selected.lotControl)}</div></div>
                  {selected.vaccine && (
                    <div><div className="muted" style={{fontSize:11}}>{t('vaccineProduct.label', 'Es vacuna')}</div><div>{t('vaccineProduct.yes', 'Sí: pasa al carnet del paciente')}</div></div>
                  )}
                </div>
              </div>

              <div className="card" data-tour="inv-branches">
                <div className="card-head"><h3>{t('inventory.stockByBranch', 'Stock por sucursal')}</h3></div>
                <div className="card-body flush">
                  {stockSucursal.loading ? (
                    <p className="muted" style={{ padding: 14 }}>{t('common.loading', 'Cargando…')}</p>
                  ) : stockSucursal.error ? (
                    <p className="muted" style={{ padding: 14 }}>{t('inventory.stockError', 'No se pudieron cargar las existencias.')}</p>
                  ) : (
                    <table className="tbl tbl-stack" data-title-col="0">
                      <thead><tr><th>{t('inventory.headers.branch', 'Sucursal')}</th><th className="num">{t('inventory.headers.stock', 'Stock')}</th><th>{t('inventory.headers.lot', 'Lote')}</th></tr></thead>
                      <tbody>
                        {stockPorSucursal(stockSucursal.rows, BRANCHES).map((b) => (
                          <React.Fragment key={b.branchId ?? b.branchName}>
                            <tr>
                              <td>{b.branchName}</td>
                              <td className={`num ${b.quantity > 0 ? '' : 'muted'}`}>{b.quantity.toLocaleString('es-GT', { maximumFractionDigits: 3 })} {selected.unit}</td>
                              <td className="muted">{b.lots.length ? b.lots.map((l) => (l.expiry ? `${l.batch} · ${t('inventory.headers.expires', 'Vence')} ${l.expiry}` : l.batch)).join(', ') : '—'}</td>
                            </tr>
                            {stockEnUbicaciones(stockSucursal.rows, b.branchId).map((u) => (
                              <tr key={`${b.branchId}-${u.locationId}`} className="stock-place-row">
                                <td>↳ {u.locationName}</td>
                                <td className="num">{u.quantity.toLocaleString('es-GT', { maximumFractionDigits: 3 })} {selected.unit}</td>
                                <td className="muted">{t('locations.included', 'incluido en la sucursal')}</td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
              {selected.tracksStock !== false && (
                <StockLevelsEditor productId={selected.id} unit={selected.unit} generalMin={selected.min}
                  branches={BRANCHES} locations={LOCATIONS} pushToast={pushToast} onSaved={reloadAlerts} />
              )}
            </div>
            <div className="drawer-foot">
              <Button icon="trash" variant="danger" onClick={() => deleteProduct(selected)}>{t('common.delete', 'Eliminar')}</Button>
              <Button icon="edit" variant="accent" onClick={() => editProduct(selected)}>{t('inventory.editProduct', 'Editar producto')}</Button>
            </div>
          </div>
        </>
      )}

      {/* Product form modal (crear / editar) */}
      {showNew && (
        <div className="modal-overlay" onClick={() => !saving && setShowNew(false)}>
          <div className="modal" style={{width:640}} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editingId != null ? t('inventory.editProduct', 'Editar producto') : t('inventory.newProduct', 'Nuevo producto')}</h3>
              <button className="icon-btn" onClick={() => setShowNew(false)}><Icon name="x"/></button>
            </div>
            <div className="modal-body" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:'10px 14px'}}>
              <div style={{ gridColumn: '1 / -1' }}>
                <ProductImagePicker
                  product={editing}
                  value={imageChange} onChange={setImageChange} disabled={saving} />
              </div>
              <div className="field" style={{gridColumn:'1 / -1'}} data-tour="inv-name"><label>{t('inventory.nombreDelProducto', 'Nombre del producto')}</label>
                <input placeholder={t('inventory.ejCocaCola600ml', 'Ej. Coca-Cola 600ml')} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}/></div>
              <div className="field"><label>{t('inventory.headers.sku', 'SKU / Código')}</label>
                <input placeholder={t('inventory.skuPlaceholder', 'Ej. CAB-12')} value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))}/></div>
              <div className="field" data-tour="inv-category"><label>{t('inventory.headers.category', 'Categoría')}</label>
                <Autocomplete value={form.cat} onChange={(id) => setForm((f) => ({ ...f, cat: id == null ? '' : String(id) }))}
                  options={CATEGORIES.map((c) => ({ id: c.id, name: c.name }))}
                  allowClear={false}
                  emptyText={t('common.noResults', 'Sin coincidencias')}
                  aria-label={t('inventory.headers.category', 'Categoría')} />
              </div>
              <BarcodesField value={form.barcodes} hint={hintDeCodigos(form, t)} onChange={(v) => setForm((f) => ({ ...f, barcodes: v }))} />
              <BrandField value={form.brand} onChange={(v) => setForm((f) => ({ ...f, brand: v }))} />
              <div className="field"><label>{t('inventory.itemType', 'Tipo de artículo')}</label>
                <Autocomplete value={form.itemType}
                  onChange={(id) => setForm(f => ({ ...f, itemType: id == null ? '' : String(id) }))}
                  options={[{ id: 'sellable', name: t('inventory.itemTypeSellable', 'Vendible (POS)') }, { id: 'raw_material', name: t('inventory.itemTypeRaw', 'Materia prima') }, { id: 'service', name: t('inventory.itemTypeService', 'Servicio / mano de obra') }]}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('inventory.itemType', 'Tipo de artículo')} />
                <span className="cfg-hint">
                  {form.itemType === 'sellable'
                    ? t('inventory.itemTypeHintSellable', 'Se ofrece en el punto de venta.')
                    : form.itemType === 'raw_material'
                      ? t('inventory.itemTypeHintRaw', 'No se vende en POS. Su costo se imputa al consumirla en un proyecto.')
                      : t('inventory.itemTypeHintService', 'Sin existencias. Se imputa como mano de obra.')}
                </span>
              </div>
              <div className="field"><label>{t('inventory.unidadDeMedida', 'Unidad de medida')}</label>
                <Autocomplete value={form.unit}
                  onChange={(id) => setForm(f => ({ ...f, unit: id == null ? '' : String(id) }))}
                  options={unidadesDeProducto(UNIDADES, form.unit, t)}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('inventory.unidadDeMedida', 'Unidad de medida')} />
              </div>
              {/* Solo lo que se vende en la caja. Sin tocarlo, sigue al de la unidad de medida. */}
              {form.itemType === 'sellable' && (
                <SellStepField value={form.sellStep} porDefecto={pasoDeUnidad(UNIDADES, form.unit)}
                  onChange={(v) => setForm((f) => ({ ...f, sellStep: v }))} />
              )}
              {/* Solo para lo que se compra en una presentación y se gasta en
                  otra: un paquete de 100 tornillos que se consumen de a uno.
                  Vacío es el caso normal —comprar y guardar en lo mismo—. */}
              <div className="field-row" style={{ gridColumn: '1 / -1' }}>
                <div className="field"><label>{t('inventory.unidadDeCompra', 'Unidad de compra')}</label>
                  <input value={form.purchaseUnit} placeholder={t('inventory.paqueteCaja', 'Paquete, Caja…')} list="inv-purchase-units" maxLength={40}
                    onChange={e => setForm(f => ({ ...f, purchaseUnit: e.target.value }))} />
                  <datalist id="inv-purchase-units">
                    {unidadesDeCompra(UNIDADES, { unit: form.unit }, t).map((u) => <option key={u.id} value={u.id} />)}
                  </datalist>
                </div>
                <div className="field">
                  <label>{form.purchaseUnit
                    ? t('inventory.por', '{{unit}} por {{valor}}', { unit: form.unit, valor: form.purchaseUnit.toLowerCase() })
                    : t('inventory.unidadesPorUnidadDeCompra', 'Unidades por unidad de compra')}</label>
                  <input type="number" min="0" step="0.000001" className="mono"
                    value={form.purchaseFactor} placeholder="1"
                    onChange={e => setForm(f => ({ ...f, purchaseFactor: e.target.value }))} />
                </div>
              </div>
              {/* Medida estándar opcional: base para cotizar muebles a medida. */}
              <div style={{ gridColumn: '1 / -1' }}>
                <DimensionsFields value={form} className="field"
                  onChange={(k, v) => setForm(f => ({ ...f, [k]: v }))} />
              </div>
              <div className="field"><label>{t('inventory.headers.supplier', 'Proveedor')}</label>
                <Autocomplete value={form.supplierId} onChange={(id) => setForm((f) => ({ ...f, supplierId: id == null ? '' : String(id) }))}
                  options={SUPPLIERS.map((sp) => ({ id: sp.id, name: sp.name }))}
                  placeholder="—"
                  emptyText={t('purchases.noSuppliers', 'Sin proveedores')}
                  aria-label={t('inventory.headers.supplier', 'Proveedor')} />
              </div>
              <div className="field" data-tour="inv-cost"><label>{t('inventory.costoUnitarioQ', 'Costo unitario (Q)')}</label>
                <input type="number" placeholder="0.00" value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))}/></div>
              <div className="field" data-tour="inv-price"><label>{t('inventory.precioVentaQ', 'Precio venta (Q)')}</label>
                <input type="number" placeholder="0.00" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))}/></div>
              {form.itemType === 'sellable' && (
                <SaleUnitsField form={form} unidades={UNIDADES} onChange={(cambio) => setForm((f) => ({ ...f, ...cambio }))} />
              )}
              {llevaExistencias && (
                <div className="field"><label htmlFor="inv-stock">{editingId != null ? t('inventory.currentStock', 'Existencia actual') : t('inventory.stockInicial', 'Stock inicial')}</label>
                  <input id="inv-stock" type="number" min="0" step="any" placeholder="0" value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} disabled={editingId != null}/>
                  {editingId != null && <span className="cfg-hint">{t('inventory.currentStockHint', 'Se corrige con un ajuste, para que quede en el kárdex.')}</span>}
                </div>
              )}
              <div className="field"><label>{t('inventory.stockMinimo', 'Stock mínimo')}</label>
                <input type="number" placeholder="0" value={form.min} onChange={e => setForm(f => ({ ...f, min: e.target.value }))}/></div>
              {existenciaInicial > 0 && sucursalesActivas.length > 1 && (
                <div className="field"><label>{t('inventory.initialWhere', 'Sucursal del stock inicial')}</label>
                  <Autocomplete value={sucursalInicial} onChange={(id) => setForm((f) => ({ ...f, stockBranch: id == null ? '' : String(id) }))}
                    options={sucursalesActivas.map((b) => ({ id: b.id, name: b.name }))}
                    allowClear={false}
                    emptyText={t('common.noBranches', 'Sin sucursales')}
                    aria-label={t('inventory.initialWhere', 'Sucursal del stock inicial')} />
                </div>
              )}
              {llevaExistencias && (
                <div className="field">
                  <label>{t('lots.control.label', 'Control de lotes')}</label>
                  <Autocomplete value={form.lotControl || 'none'}
                    onChange={(id) => setForm(f => ({ ...f, lotControl: id == null || id === '' ? 'none' : String(id) }))}
                    options={[
                      { id: 'none', name: t('lots.control.none', 'Sin lotes') },
                      { id: 'lot', name: t('lots.control.lot', 'Lote') },
                      { id: 'lot_expiry', name: t('lots.control.lotExpiry', 'Lote y vencimiento') },
                    ]}
                    allowClear={false}
                    emptyText={t('common.noResults', 'Sin coincidencias')}
                    aria-label={t('lots.control.label', 'Control de lotes')} />
                  <span className="cfg-hint">
                    {form.lotControl === 'none'
                      ? t('lots.control.hintNone', 'Las existencias no se separan por lote.')
                      : t('lots.control.hint', 'Cada entrada pide el lote{{exp}}; las salidas toman primero lo que vence antes.', {
                        exp: form.lotControl === 'lot_expiry' ? t('lots.control.hintExpiry', ' y su vencimiento') : '' })}
                  </span>
                </div>
              )}
              {existenciaInicial > 0 && conLotes && (
                <div className="field"><label htmlFor="inv-stock-lot">{t('inventory.initialLotLabel', 'Lote del stock inicial')}</label>
                  <input id="inv-stock-lot" className="mono" maxLength={40} value={form.stockLot} placeholder={t('lots.lotPlaceholder', 'Código del lote')}
                    onChange={e => setForm(f => ({ ...f, stockLot: e.target.value }))} /></div>
              )}
              {existenciaInicial > 0 && form.lotControl === 'lot_expiry' && (
                <div className="field"><label>{t('inventory.initialExpiryLabel', 'Vencimiento del lote inicial')}</label>
                  <DatePicker value={form.stockExpiry} onChange={(v) => setForm((f) => ({ ...f, stockExpiry: v || '' }))}
                    placeholder={t('lots.expires', 'Vence')} aria-label={t('inventory.initialExpiryLabel', 'Vencimiento del lote inicial')} /></div>
              )}
              {llevaExistencias && form.lotControl === 'lot_expiry' && (
                <>
                  <div className="field">
                    <label>{t('lots.config.criticalDays', 'Vence pronto (días)')}</label>
                    <input type="number" min="0" className="mono" value={form.expCritical}
                      placeholder={String(umbrales.critical)}
                      onChange={e => setForm(f => ({ ...f, expCritical: e.target.value.replace(/\D/g, '') }))} />
                  </div>
                  <div className="field">
                    <label>{t('lots.config.warningDays', 'Atención (días)')}</label>
                    <input type="number" min="0" className="mono" value={form.expWarning}
                      placeholder={String(umbrales.warning)}
                      onChange={e => setForm(f => ({ ...f, expWarning: e.target.value.replace(/\D/g, '') }))} />
                  </div>
                  <span className="cfg-hint grid-span-all">
                    {t('lots.productDaysHint', 'Anticipación propia de este insumo para avisar el vencimiento. Vacío = la de la empresa ({{c}} y {{w}} días).', { c: umbrales.critical, w: umbrales.warning })}
                  </span>
                </>
              )}
              {saludActivo && llevaExistencias && (
                <div className="field grid-span-all">
                  <Switch checked={form.vaccine} onChange={(v) => setForm(f => ({ ...f, vaccine: v }))}>
                    {t('vaccineProduct.label', 'Es vacuna')}
                  </Switch>
                  <span className="cfg-hint">
                    {form.vaccine && form.lotControl !== 'lot_expiry'
                      ? t('vaccineProduct.hintLots', 'Al cerrar los insumos de una cita se anota sola en el carnet del paciente. Conviene manejarla con lote y vencimiento, para que el carnet diga cuál se aplicó.')
                      : t('vaccineProduct.hint', 'Al cerrar los insumos de una cita se anota sola en el carnet del paciente, con su lote y vencimiento.')}
                  </span>
                </div>
              )}
              <div className="field" style={{gridColumn:'1 / -1'}}>
                <label>{t('productDescription.label', 'Descripción')}</label>
                <textarea rows="3" maxLength={DESCRIPTION_MAX} placeholder={t('productDescription.hint', 'Qué es, de qué está hecho y para qué sirve. La usan los agentes al hablar del producto.')} value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))}></textarea>
              </div>
              <div className="grid-span-all">
                <Switch checked={form.active} onChange={(v) => setForm(f => ({ ...f, active: v }))}>
                  {t('inventory.activeInPos', 'Producto activo en POS')}
                </Switch>
              </div>
            </div>
            <div className="modal-foot">
              <Button onClick={() => setShowNew(false)} disabled={saving}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" onClick={saveProduct} disabled={saving} data-tour="inv-save">{saving ? t('common.saving', 'Guardando…') : (editingId != null ? t('common.saveChanges', 'Guardar cambios') : t('inventory.newProduct', 'Nuevo producto'))}
              </Button>
            </div>
          </div>
        </div>
      )}
      {visor && <ImageViewer src={visor.src} title={visor.title} onClose={() => setVisor(null)} />}
    </div>
  );
}

export default InventoryModule;
