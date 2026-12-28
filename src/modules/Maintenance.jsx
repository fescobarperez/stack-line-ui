// Stackline — MaintenanceModule (catálogos / mantenimientos)
// Data-driven con CRUD: sucursales/proveedores/categorías desde sus endpoints.
// Impuestos & SAT solo muestra lo guardado en Configuración (TaxSummary).
//
// Navegación en dos niveles, espejo del menú: pestaña de SECCIÓN (Inventario) →
// menú lateral con la OPCIÓN de menú (Productos y stock, Compras y OCs) → los
// catálogos que se mantienen desde esa pantalla. Así el usuario busca el
// mantenimiento donde usa el dato, no en una lista plana que crece sin criterio.
// El patrón menú + contenedor es el mismo de /config.
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import CategoryIcon from '../components/CategoryIcon.jsx';
import CategoryIconPicker from '../components/CategoryIconPicker.jsx';
import SideMenu from '../components/SideMenu.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import SupplierCatalogImportModal from '../components/SupplierCatalogImportModal.jsx';
import { useBranches, useSuppliers } from '../hooks/useMasters.js';
import TaxSummary from '../components/TaxSummary.jsx';
import { createBranch, listEstablishments, updateBranch } from '../api/org.js';
import { createSupplier, updateSupplier } from '../api/partners.js';
import { listCategories, createCategory, updateCategory } from '../api/catalog.js';
import { listChargeCategories, createChargeCategory, updateChargeCategory } from '../api/wave2.js';
import { listCashPoints, createCashPoint, updateCashPoint } from '../api/pos.js';
import { listTemplates, getTemplate } from '../api/templates.js';
import TemplateEditor from '../components/TemplateEditor.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { PERM_SECTIONS } from '../lib/permissions.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// PERM_SECTIONS rotula las secciones en mayúsculas para la matriz de permisos;
// como pestaña se leen a gritos. 'CRM' es sigla y se queda como está.
const TITULO_SECCION = {
  'OPERACIÓN': ['maintenance.sections.operation', 'Operación'],
  'INVENTARIO': ['maintenance.sections.inventory', 'Inventario'],
  'ANÁLISIS': ['maintenance.sections.analysis', 'Análisis'],
  'CONTABILIDAD': ['maintenance.sections.accounting', 'Contabilidad'],
  'ADMINISTRACIÓN': ['maintenance.sections.admin', 'Administración'],
};
/** Los textos de las constantes son [clave, texto]: se traducen al pintarlos, no al cargar el módulo. */
const txt = (par) => (Array.isArray(par) ? i18n.t(par[0], par[1]) : par);

/**
 * Cada catálogo declara bajo qué opción del menú se mantiene (`modulo`, un id
 * de PERM_SECTIONS). Agregar un mantenimiento nuevo es agregar una entrada
 * aquí: el árbol de pestañas se recalcula solo.
 */
const CATALOGOS = [
  { id: 'categorias',  modulo: 'inventory', form: 'categoria', label: ['maintenance.catalogs.categories', 'Categorías'],      addLabel: ['maintenance.catalogs.addCategory', 'Agregar categoría'] },
  { id: 'proveedores', modulo: 'purchases', form: 'proveedor', label: ['maintenance.catalogs.suppliers', 'Proveedores'],     addLabel: ['maintenance.catalogs.addSupplier', 'Agregar proveedor'] },
  { id: 'sucursales',  modulo: 'config',    form: 'sucursal',  label: ['maintenance.catalogs.branches', 'Sucursales'],      addLabel: ['maintenance.catalogs.addBranch', 'Agregar sucursal'] },
  { id: 'gastos',      modulo: 'quotes',    form: 'gasto',    label: ['maintenance.catalogs.expenses', 'Conceptos de gasto'], addLabel: ['maintenance.catalogs.addExpense', 'Agregar concepto'] },
  // Sin `form`: tiene su propio editor (TemplateEditor), no el modal genérico.
  { id: 'plantillas',  modulo: 'quotes',    label: ['maintenance.catalogs.templates', 'Plantillas de cálculo'], addLabel: ['maintenance.catalogs.addTemplate', 'Agregar plantilla'] },
  { id: 'cajas',       modulo: 'cash',      form: 'caja',     label: ['maintenance.catalogs.registers', 'Cajas'],              addLabel: ['maintenance.catalogs.addRegister', 'Agregar caja'] },
  { id: 'impuestos',   modulo: 'fel',                          label: ['maintenance.catalogs.taxes', 'Impuestos & SAT'] },
];

// Los mismos íconos que usa NAV en App.jsx para esas opciones. Van copiados y
// no importados: App.jsx importa este módulo, y traerlo de vuelta cerraría el
// ciclo de imports.
// Toda opción lleva icono: una que no esté aquí cae a la carpeta genérica.
const ICONO_MODULO = { inventory: 'box', purchases: 'truck', config: 'bolt', fel: 'check', cash: 'cash', quotes: 'receipt' };
const ICONO_GENERICO = 'folder';

/** Secciones y módulos que realmente tienen algo que mantener, en orden de menú. */
const ARBOL = PERM_SECTIONS
  .map((seccion) => ({
    id: seccion.section,
    label: TITULO_SECCION[seccion.section] || seccion.section,
    modulos: seccion.items
      .map((item) => ({ ...item, icon: ICONO_MODULO[item.id] || ICONO_GENERICO, catalogos: CATALOGOS.filter((c) => c.modulo === item.id) }))
      .filter((item) => item.catalogos.length),
  }))
  .filter((seccion) => seccion.modulos.length);

// Definición de campos por catálogo (para el modal genérico).
const FORMS = {
  sucursal: {
    title: ['maintenance.form.branch', 'Sucursal'], femenino: true,
    fields: [
      { key: 'name', label: ['maintenance.form.name', 'Nombre'], required: true },
      { key: 'address', label: ['maintenance.form.address', 'Dirección'] },
      // De él salen el nombre comercial y la dirección de sus tickets.
      { key: 'establishmentId', label: ['maintenance.form.establishment', 'Establecimiento ante la SAT'], type: 'establishment' },
      { key: 'status', label: ['maintenance.form.status', 'Estado'], type: 'select', options: [['active', ['maintenance.form.active', 'Activa']], ['paused', ['maintenance.form.paused', 'Pausada']]] },
    ],
    empty: { name: '', address: '', status: 'active', establishmentId: '' },
    toForm: (b) => ({ name: b.name || '', address: b.address || b.addr || '', status: b.status === 'paused' ? 'paused' : 'active', establishmentId: b.establishmentId ?? '' }),
    toPayload: (f) => ({ name: f.name.trim(), address: f.address || null, status: f.status, establishmentId: f.establishmentId ? Number(f.establishmentId) : null }),
  },
  proveedor: {
    title: ['maintenance.form.supplier', 'Proveedor'],
    fields: [
      { key: 'name', label: ['maintenance.form.legalName', 'Razón social'], required: true },
      { key: 'nit', label: 'NIT' },
      { key: 'contact', label: ['maintenance.form.contact', 'Contacto'] },
      { key: 'phone', label: ['maintenance.form.phone', 'Teléfono'] },
      { key: 'paymentTerms', label: ['maintenance.form.paymentTerms', 'Términos de pago'], placeholder: ['maintenance.form.termsPh', 'Ej. 30 días'] },
      { key: 'status', label: ['maintenance.form.status', 'Estado'], type: 'select', options: [['active', ['maintenance.form.activeM', 'Activo']], ['inactive', ['maintenance.form.inactiveM', 'Inactivo']]] },
    ],
    empty: { name: '', nit: '', contact: '', phone: '', paymentTerms: '', status: 'active' },
    toForm: (s) => ({ name: s.name || '', nit: s.nit || '', contact: s.contact || '', phone: s.phone || '', paymentTerms: s.paymentTerms || '', status: s.status || 'active' }),
    toPayload: (f) => ({ name: f.name.trim(), nit: f.nit || null, contact: f.contact || null, phone: f.phone || null, paymentTerms: f.paymentTerms || null, status: f.status }),
  },
  caja: {
    title: ['maintenance.form.register', 'Caja'], femenino: true,
    fields: [
      { key: 'code', label: ['maintenance.form.code', 'Código'], required: true, placeholder: 'CAJA-01' },
      { key: 'name', label: ['maintenance.form.name', 'Nombre'], required: true, placeholder: ['maintenance.form.registerPh', 'Caja principal'] },
      { key: 'branchId', label: ['maintenance.form.branch', 'Sucursal'], type: 'branch', required: true },
      { key: 'status', label: ['maintenance.form.status', 'Estado'], type: 'select', options: [['active', ['maintenance.form.active', 'Activa']], ['inactive', ['maintenance.form.inactive', 'Inactiva']]] },
    ],
    empty: { code: '', name: '', branchId: '', status: 'active' },
    toForm: (c) => ({ code: c.code || '', name: c.name || '',
                      branchId: c.branchId != null ? String(c.branchId) : '', status: c.status || 'active' }),
    toPayload: (f) => ({ code: f.code.trim(), name: f.name.trim(),
                         branchId: Number(f.branchId), status: f.status }),
  },
  gasto: {
    title: ['maintenance.form.expense', 'Concepto de gasto'],
    fields: [
      { key: 'name', label: ['maintenance.form.name', 'Nombre'], required: true, placeholder: ['maintenance.form.expensePh', 'Energía eléctrica, alquiler…'] },
      { key: 'operating', label: ['maintenance.form.operating', '¿Suma a Gastos operativos?'], type: 'select',
        options: [['false', ['maintenance.form.operatingNo', 'No, es un cargo aparte']], ['true', ['maintenance.form.operatingYes', 'Sí, es gasto operativo']]] },
      { key: 'sortOrder', label: ['maintenance.form.order', 'Orden en la lista'], placeholder: '50' },
      { key: 'status', label: ['maintenance.form.status', 'Estado'], type: 'select', options: [['active', ['maintenance.form.activeM', 'Activo']], ['inactive', ['maintenance.form.inactiveM', 'Inactivo']]] },
    ],
    empty: { name: '', operating: 'false', sortOrder: '50', status: 'active' },
    toForm: (c) => ({ name: c.name || '', operating: c.operating ? 'true' : 'false',
                      sortOrder: String(c.sortOrder ?? 50), status: c.status || 'active' }),
    toPayload: (f) => ({ name: f.name.trim(), operating: f.operating === 'true',
                         sortOrder: Number(f.sortOrder) || 50, status: f.status }),
  },
  categoria: {
    title: ['maintenance.form.category', 'Categoría'], femenino: true,
    width: 540,
    fields: [
      { key: 'name', label: ['maintenance.form.name', 'Nombre'], required: true },
      { key: 'icon', label: ['maintenance.form.icon', 'Ícono y color'], type: 'categoryIcon' },
    ],
    // La carpeta padre no se edita aquí (se mueve desde el árbol del Catálogo),
    // pero viaja intacta: el backend reemplaza el padre con lo que reciba, y sin
    // ella una subcategoría quedaría en la raíz al cambiarle el nombre.
    empty: { name: '', icon: '', color: '', parentId: null },
    toForm: (c) => ({ name: c.name || '', icon: c.icon || '', color: c.color || '', parentId: c.parentId ?? null }),
    toPayload: (f) => ({ name: f.name.trim(), icon: f.icon.trim() || null, color: f.color || null, parentId: f.parentId ?? null }),
  },
};

function MaintenanceModule({ pushToast }) {
  const { t } = useTranslation();
  const [seccionId, setSeccionId] = useState(ARBOL[0].id);
  const seccion = ARBOL.find((s) => s.id === seccionId) || ARBOL[0];
  const [moduloId, setModuloId] = useState(seccion.modulos[0].id);
  // Al cambiar de sección el módulo anterior ya no existe: se cae al primero.
  const modulo = seccion.modulos.find((m) => m.id === moduloId) || seccion.modulos[0];
  const irASeccion = (id) => {
    setSeccionId(id);
    setModuloId(ARBOL.find((s) => s.id === id).modulos[0].id);
  };
  const { items: branches, reload: reloadBranches } = useBranches();
  const { items: suppliers, reload: reloadSuppliers } = useSuppliers();
  const [establecimientos, setEstablecimientos] = useState([]);
  useEffect(() => { listEstablishments().then((r) => setEstablecimientos(Array.isArray(r) ? r : [])).catch(() => {}); }, []);

  // Categorías con reload local (el hook compartido no lo expone).
  const [categories, setCategories] = useState([]);
  const reloadCategories = useCallback(async () => {
    try {
      const rows = await listCategories();
      setCategories(Array.isArray(rows) ? rows : (rows?.content ?? []));
    } catch { setCategories([]); }
  }, []);
  useEffect(() => { reloadCategories(); }, [reloadCategories]);

  // Conceptos de gasto de la cotización. No se llaman solo «categorías»
  // a propósito: en esta misma pantalla ya hay una pestaña de categorías de
  // producto y son cosas distintas.
  const [gastos, setGastos] = useState([]);
  const reloadGastos = useCallback(async () => {
    try {
      const rows = await listChargeCategories();
      setGastos(Array.isArray(rows) ? rows : []);
    } catch { setGastos([]); }
  }, []);
  useEffect(() => { reloadGastos(); }, [reloadGastos]);

  const [cajas, setCajas] = useState([]);
  const reloadCajas = useCallback(async () => {
    try {
      const rows = await listCashPoints();
      setCajas(Array.isArray(rows) ? rows : []);
    } catch { setCajas([]); }
  }, []);
  useEffect(() => { reloadCajas(); }, [reloadCajas]);

  // Plantillas de cálculo: un producto a la medida y cómo se calcula.
  const [plantillas, setPlantillas] = useState([]);
  const reloadPlantillas = useCallback(async () => {
    try {
      const rows = await listTemplates();
      setPlantillas(Array.isArray(rows) ? rows : []);
    } catch { setPlantillas([]); }
  }, []);
  useEffect(() => { reloadPlantillas(); }, [reloadPlantillas]);
  // editor = null | { template: null (nueva) | respuesta completa }
  const [editor, setEditor] = useState(null);
  const abrirPlantilla = async (p) => {
    try { setEditor({ template: await getTemplate(p.id) }); } catch (err) { pushToast && pushToast(err.message, 'danger'); }
  };

  // modal = { type, mode:'new'|'edit', id }
  const [modal, setModal] = useState(null);

  const save = async (type, id, payload) => {
    const api = {
      sucursal: { create: createBranch, update: updateBranch, reload: reloadBranches },
      proveedor: { create: createSupplier, update: updateSupplier, reload: reloadSuppliers },
      categoria: { create: createCategory, update: updateCategory, reload: reloadCategories },
      gasto: { create: createChargeCategory, update: updateChargeCategory, reload: reloadGastos },
      caja: { create: createCashPoint, update: updateCashPoint, reload: reloadCajas },
    }[type];
    try {
      if (id != null) await api.update(id, payload);
      else await api.create(payload);
      pushToast && pushToast(`${txt(FORMS[type].title)}: ${t('maintenance.saved', 'cambios guardados')}`, 'success');
      setModal(null);
      await api.reload();
    } catch (err) {
      pushToast && pushToast(t('maintenance.noSePudoGuardar', 'No se pudo guardar:') + ' ' + err.message, 'danger');
    }
  };

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  useTourScreen({
    busy: Boolean(modal || editor),
    mantSeccion: seccion.id,
    mantOpcion: modulo.id,
    mantForm: modal?.type ?? null,
    irASeccion,
    irAOpcion: setModuloId,
    nuevoProveedor: () => setModal({ type: 'proveedor', mode: 'new' }),
    cerrarMantenimiento: () => setModal(null),
  });

  const catalogCategories = categories.filter((c) => c.id !== 'todos');

  const branchColumns = [
    { key: 'id', header: t('common.code', 'Código'), render: (b) => <span className="sku">{String(b.id).toUpperCase()}</span> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, render: (b) => <span className="nm">{b.name}</span> },
    { key: 'address', header: t('common.address', 'Dirección'), render: (b) => b.address || b.addr || '—' },
    { key: 'establishmentName', header: t('maintenance.establishment', 'Establecimiento'), render: (b) => <span style={{ color: 'var(--muted)' }}>{b.establishmentName || '—'}</span> },
    { key: 'status', header: t('common.status', 'Estado'), sortable: true, render: (b) => b.status !== 'paused'
      ? <StatusBadge tone="success">{t('maintenance.branchActive', 'Activa')}</StatusBadge>
      : <StatusBadge tone="warning">{t('maintenance.branchPaused', 'Pausada')}</StatusBadge> },
  ];
  const categoryColumns = [
    { key: 'icon', header: '', width: 56, render: (c) => <CategoryIcon value={c.icon} color={c.color} fallback="📦" size={32} /> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, render: (c) => <span className="nm">{c.name}</span> },
    { key: 'id', header: t('common.code', 'Código'), render: (c) => <span className="sku">{String(c.id).toUpperCase()}</span> },
  ];
  const cajaColumns = [
    { key: 'code', header: t('common.code', 'Código'), sortable: true, render: (c) => <span className="sku">{c.code}</span> },
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, render: (c) => <span className="nm">{c.name}</span> },
    { key: 'branchName', header: t('common.branch', 'Sucursal'), sortable: true, render: (c) => c.branchName || '—' },
    // Quién la tiene tomada ahora: es la razón por la que no aparece libre
    // al abrir un turno, y sin esto habría que adivinarlo.
    { key: 'openSessionId', header: t('cash.inUseShort', 'En uso'), render: (c) => c.openSessionId
      ? <span className="badge-m3 warning">{c.openUserName || t('maintenance.turnoAbierto', 'Turno abierto')}</span>
      : <span className="muted">—</span> },
    { key: 'status', header: t('common.status', 'Estado'), sortable: true, render: (c) => c.status === 'inactive'
      ? <StatusBadge>{t('maintenance.form.inactive', 'Inactiva')}</StatusBadge>
      : <StatusBadge tone="success">{t('maintenance.branchActive', 'Activa')}</StatusBadge> },
  ];
  const gastoColumns = [
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, render: (g) => <span className="nm">{g.name}</span> },
    { key: 'code', header: t('common.code', 'Código'), render: (g) => <span className="sku">{g.code}</span> },
    { key: 'operating', header: t('maintenance.operating', 'Gasto operativo'), render: (g) => g.operating
      ? <span className="badge-m3 accent">{t('common.yes', 'Sí')}</span>
      : <span className="muted">—</span> },
    { key: 'protectedRow', header: '', width: 110, render: (g) => g.protectedRow
      ? <span className="badge-m3">{t('maintenance.fijoDelSistema', 'Fijo del sistema')}</span>
      : null },
    { key: 'sortOrder', header: t('maintenance.order', 'Orden'), align: 'right', sortable: true, className: 'muted' },
    { key: 'status', header: t('common.status', 'Estado'), sortable: true, render: (g) => g.status === 'inactive'
      ? <StatusBadge tone="warning">{t('maintenance.form.inactiveM', 'Inactivo')}</StatusBadge>
      : <StatusBadge tone="success">{t('maintenance.form.activeM', 'Activo')}</StatusBadge> },
  ];
  const supplierColumns = [
    { key: 'name', header: t('maintenance.legalName', 'Razón social'), sortable: true, render: (s) => <span className="nm">{s.name}</span> },
    { key: 'nit', header: 'NIT', render: (s) => <span className="sku">{s.nit || '—'}</span> },
    { key: 'contact', header: t('maintenance.contact', 'Contacto'), render: (s) => s.contact || '—' },
    { key: 'phone', header: t('common.phone', 'Teléfono'), render: (s) => <span className="sku">{s.phone || '—'}</span> },
    { key: 'paymentTerms', header: t('maintenance.terms', 'Términos'), render: (s) => s.paymentTerms ? <span className="badge-m3">{s.paymentTerms}</span> : '—' },
    { key: 'balance', header: t('maintenance.cxpBalance', 'Saldo CxP'), align: 'right', sortable: true, sortValue: (s) => Number(s.balance), render: (s) => <span className="num" style={{ fontWeight: 500, color: Number(s.balance) > 0 ? 'var(--warning)' : 'var(--muted)' }}>{Q(s.balance)}</span> },
  ];

  const CONTEO = {
    sucursales: branches.length,
    proveedores: suppliers.length,
    categorias: catalogCategories.length,
    gastos: gastos.length,
    cajas: cajas.length,
    plantillas: plantillas.length,
  };

  const plantillaColumns = [
    { key: 'name', header: t('common.name', 'Nombre'), sortable: true, render: (p) => <span className="nm">{p.name}</span> },
    { key: 'productName', header: t('templates.product', 'Producto que se vende'), sortable: true },
    { key: 'components', header: t('templates.components', 'Materia prima'), align: 'right', className: 'muted' },
    { key: 'options', header: t('templates.options', 'Opciones de diseño'), align: 'right', className: 'muted' },
    { key: 'version', header: t('templates.version', 'Versión'), align: 'right', render: (p) => <span className="sku">v{p.version}</span> },
    { key: 'active', header: t('common.status', 'Estado'), render: (p) => p.active
      ? <StatusBadge tone="success">{t('templates.statusActive', 'Activa')}</StatusBadge>
      : <StatusBadge>{t('templates.statusOff', 'Apagada')}</StatusBadge> },
  ];

  // El cuerpo de cada catálogo; la cabecera y el botón de agregar son genéricos.
  const contenido = (id) => {
    if (id === 'sucursales') return (
      <DataTable
        rowKey={(b) => b.id}
        columns={branchColumns}
        rows={branches}
        density="compact"
        pageSize={12}
        onEdit={(b) => setModal({ type: 'sucursal', mode: 'edit', id: b.id, data: b })}
        empty={t('maintenance.noBranches', 'Sin sucursales')}
      />
    );
    if (id === 'proveedores') return (
      <DataTable
        rowKey={(s) => s.id}
        columns={supplierColumns}
        rows={suppliers}
        density="compact"
        pageSize={12}
        actions={(s) => (
          <>
            <Button variant="icon" icon="edit" title={t('maintenance.editarProveedor', 'Editar proveedor')} aria-label={t('maintenance.editarProveedor', 'Editar proveedor')}
              onClick={() => setModal({ type: 'proveedor', mode: 'edit', id: s.id, data: s })} />
            <Button variant="icon" icon="upload" title={t('maintenance.importarCatalogo', 'Importar catálogo')} aria-label={t('maintenance.importarCatalogo', 'Importar catálogo')}
              onClick={() => setModal({ type: 'catalog-import', supplierId: s.id })} />
          </>
        )}
        empty={t('maintenance.noSuppliers', 'Sin proveedores')}
      />
    );
    if (id === 'categorias') return (
      <DataTable
        rowKey={(c) => c.id}
        columns={categoryColumns}
        rows={catalogCategories}
        density="compact"
        pageSize={12}
        onEdit={(c) => setModal({ type: 'categoria', mode: 'edit', id: c.id, data: c })}
        empty={t('maintenance.noCategories', 'Sin categorías')}
      />
    );
    if (id === 'cajas') return (
      <>
        <DataTable
          rowKey={(c) => c.id}
          columns={cajaColumns}
          rows={cajas}
          density="compact"
          pageSize={12}
          onEdit={(c) => setModal({ type: 'caja', mode: 'edit', id: c.id, data: c })}
          empty={t('cash.noCashPointsYet', 'Sin cajas registradas')}
        />
        <div className="cfg-hint" style={{ marginTop: 12 }}>
          {t('maintenance.unaCajaConUnTurnoAbierto', 'Una caja con un turno abierto no se puede eliminar hasta cerrarlo, y una con turnos registrados tampoco: su historial la ancla. Para sacarla de circulación, márcala como inactiva y dejará de ofrecerse al abrir turno.')}
        </div>
      </>
    );
    if (id === 'gastos') return (
      <>
        <DataTable
          rowKey={(g) => g.id}
          columns={gastoColumns}
          rows={gastos}
          density="compact"
          pageSize={12}
          onEdit={(g) => setModal({ type: 'gasto', mode: 'edit', id: g.id, data: g })}
          empty={t('maintenance.noCharges', 'Sin conceptos de gasto')}
        />
        <div className="cfg-hint" style={{ marginTop: 12 }}>
          {t('maintenance.losMarcadosComo', 'Los marcados como')} <b>{t('maintenance.gastoOperativo', 'gasto operativo')}</b> {t('maintenance.sumanAlRenglonFijoDeGastos', 'suman al renglón fijo de Gastos operativos de la cotización. Los')} <b>{t('maintenance.fijosDelSistema', 'fijos del sistema')}</b> {t('maintenance.noSePuedenEliminarPorqueEse', 'no se pueden eliminar porque ese cálculo depende de ellos; si no los quieres en el selector, márcalos como inactivos.')}
        </div>
      </>
    );
    if (id === 'plantillas') return (
      <>
        <DataTable
          rowKey={(p) => p.id}
          columns={plantillaColumns}
          rows={plantillas}
          density="compact"
          pageSize={12}
          onEdit={abrirPlantilla}
          empty={t('templates.empty', 'Sin plantillas de cálculo')}
        />
        <div className="cfg-hint" style={{ marginTop: 12 }}>
          {t('templates.maintHint', 'Una plantilla calcula un producto a la medida (p. ej. una pérgola) con las medidas y opciones que escoge el cliente: la materia prima con su costo y el texto del render del asistente. La mano de obra y otros costos se agregan en la cotización. Se usa en la cotización con «Agregar desde plantilla».')}
        </div>
      </>
    );
    if (id === 'impuestos') return <TaxSummary />;
    return null;
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('maintenance.title', 'Mantenimientos')}</h1>
          <div className="page-subtitle">{t('maintenance.subtitle', 'Catálogos maestros · Configuración de entidades del sistema')}</div>
        </div>
      </div>

      {/* Nivel 1 · sección del menú */}
      <div className="tabs" data-tour="maint-tabs">
        {ARBOL.map((item) => (
          <button key={item.id} type="button" className={`tab ${item.id === seccion.id ? 'active' : ''}`} onClick={() => irASeccion(item.id)}>
            {txt(item.label)}
          </button>
        ))}
        <SlideIndicator />
      </div>

      <div className="maint-layout">
        {/* Nivel 2 · opción de menú dentro de la sección: mismo menú lateral que
            /config, contraíble a riel. El contador dice cuántos catálogos hay. */}
        <SideMenu
          data-tour="maint-menu"
          title={txt(seccion.label)}
          storageKey="maintenance"
          items={seccion.modulos.map((item) => ({
            id: item.id,
            label: t(`nav.${item.id}`, item.label),
            icon: item.icon,
            badge: item.catalogos.length > 1 ? item.catalogos.length : null,
          }))}
          active={modulo.id}
          onSelect={setModuloId}
        />

        {/* Nivel 3 · los catálogos que se mantienen desde esa opción */}
        <div className="maint-panel">
          {modulo.catalogos.map((catalogo) => (
            <section key={catalogo.id} className="maint-catalogo" data-tour={catalogo.id === 'proveedores' ? 'maint-list' : undefined}>
              <div className="maint-catalogo-head">
                <h3>{txt(catalogo.label)}<span className="count mono">{CONTEO[catalogo.id] ?? ''}</span></h3>
                {catalogo.addLabel && (
                  <Button icon="plus" variant="accent" data-tour={catalogo.id === 'proveedores' ? 'maint-add' : undefined} onClick={() => (catalogo.id === 'plantillas'
                    ? setEditor({ template: null })
                    : setModal({ type: catalogo.form, mode: 'new' }))}>{txt(catalogo.addLabel)}</Button>
                )}
              </div>
              {contenido(catalogo.id)}
            </section>
          ))}
        </div>
      </div>

      {editor && (
        <TemplateEditor
          template={editor.template}
          pushToast={pushToast}
          onClose={() => setEditor(null)}
          onSaved={(guardada) => { setEditor({ template: guardada }); reloadPlantillas(); }}
        />
      )}

      {modal?.type === 'catalog-import' ? (
        <SupplierCatalogImportModal
          suppliers={suppliers}
          initialSupplierId={modal.supplierId}
          pushToast={pushToast}
          onClose={() => setModal(null)}
        />
      ) : modal && (
        <CatalogModal
          spec={FORMS[modal.type]}
          branches={branches}
          establishments={establecimientos}
          initial={modal.mode === 'edit' ? FORMS[modal.type].toForm(modal.data) : FORMS[modal.type].empty}
          isEdit={modal.mode === 'edit'}
          onClose={() => setModal(null)}
          onSave={(form) => save(modal.type, modal.id ?? null, FORMS[modal.type].toPayload(form))}
        />
      )}
    </div>
  );
}

// ── Modal genérico de catálogo ────────────────────────────────────────────────
function CatalogModal({ spec, initial, isEdit, branches, establishments, onClose, onSave }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  // Sin establecimientos registrados no hay nada que elegir.
  const campos = spec.fields.filter((f) => f.type !== 'establishment' || establishments?.length);
  const valid = spec.fields.filter((f) => f.required).every((f) => String(form[f.key] || '').trim());

  const submit = async () => { setSaving(true); await onSave(form); setSaving(false); };

  useTourScreen({
    conNombre: Boolean(String(form.name || '').trim()),
    // Lo que la persona ya escribió se queda.
    ponerDatosCatalogo: (datos) => setForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(datos).filter(([k]) => !String(f[k] || '').trim())) })),
    guardarCatalogo: () => { if (valid && !saving) submit(); },
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: spec.width || 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{isEdit ? `${t('common.edit', 'Editar')} ${txt(spec.title).toLowerCase()}` : `${spec.femenino ? t('common.newFem', 'Nueva') : t('common.new', 'Nuevo')} ${txt(spec.title).toLowerCase()}`}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            {campos.map((f) => (
              <div className="field span-2" key={f.key} data-tour={`cat-${f.key}`}>
                <label className="field-label">{txt(f.label)}{f.required ? ' *' : ''}</label>
                {f.type === 'branch' ? (
                  <Autocomplete value={form[f.key]} onChange={(id) => set(f.key, id == null ? '' : String(id))}
                    options={(branches || []).map((b) => ({ id: b.id, name: b.name }))}
                    placeholder={t('maintenance.seleccionarSucursal', 'Seleccionar sucursal…')} emptyText={t('maintenance.noBranches', 'Sin sucursales')} aria-label={txt(f.label)} />
                ) : f.type === 'establishment' ? (
                  <Autocomplete value={form[f.key]} onChange={(id) => set(f.key, id == null ? '' : String(id))}
                    options={establishments.map((e) => ({ id: e.id, name: [e.commercialName, e.satCode != null && `Est. ${e.satCode}`].filter(Boolean).join(' · ') }))}
                    allowClear={false} placeholder={t('maintenance.form.establishmentPh', 'Seleccionar establecimiento…')}
                    emptyText={t('maintenance.sinOpciones', 'Sin opciones')} aria-label={txt(f.label)} />
                ) : f.type === 'select' ? (
                  <Autocomplete value={form[f.key]} onChange={(id) => set(f.key, id == null ? '' : String(id))}
                    options={f.options.map(([v, l]) => ({ id: v, name: txt(l) }))}
                    allowClear={false} emptyText={t('maintenance.sinOpciones', 'Sin opciones')} aria-label={txt(f.label)} />
                ) : f.type === 'categoryIcon' ? (
                  <CategoryIconPicker icon={form.icon} color={form.color}
                    onChange={(cambio) => setForm((actual) => ({ ...actual, ...cambio }))} />
                ) : (
                  <input className="field-input" placeholder={txt(f.placeholder) || ''} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button icon="check" variant="accent" disabled={!valid || saving} onClick={submit} data-tour="cat-save">{t('common.save', 'Guardar')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default MaintenanceModule;
