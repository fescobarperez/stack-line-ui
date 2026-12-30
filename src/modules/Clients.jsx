// Stackline — Módulo de Clientes (CRM básico)
import React, { useState, useMemo, useEffect, useRef } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import { useConsultaNit, NitHint } from '../components/NitLookup.jsx';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import DatePicker from '../components/DatePicker.jsx';
import LeadsTab, { prospectosAbiertos } from '../components/LeadsTab.jsx';
import ReceivablePaymentDialog from '../components/ReceivablePaymentDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useClients } from '../hooks/useMasters.js';
import { usePriceLists } from '../hooks/usePriceLists.js';
import { createClient, updateClient } from '../api/partners.js';
import { setLeadStatus } from '../api/leads.js';
import { useLeads, usePayments } from '../hooks/useOperations.js';
import { datosDeCliente, fichaDeCliente, fichaDeProspecto } from '../lib/clients.js';
import { fechaISO } from '../lib/fechas.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { moduleEnabled } from '../lib/modules.js';
import { hasPerm } from '../lib/patients.js';
import { userInitials } from '../lib/userInitials.js';
import { sessionUser } from '../api/auth.js';
import { lookupPatients } from '../api/salud.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const TYPE_LABEL = { CF: 'CF', get minorista() { return i18n.t('clients.minorista', 'Minorista'); }, get mayorista() { return i18n.t('clients.mayorista', 'Mayorista'); }, get exento() { return i18n.t('clients.exento', 'Exento'); } };
const STATUS_LABEL = { get active() { return i18n.t('common.active', 'Activo'); }, get inactive() { return i18n.t('common.inactive', 'Inactivo'); }, get blocked() { return i18n.t('clients.bloqueado', 'Bloqueado'); } };
const STATUS_CLASS = { active: 'success', inactive: 'neutral', blocked: 'danger' };

function fmt(n) { return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

// ── Formulario Nuevo / Editar cliente ────────────────────────────────────────
export function ClientForm({ initial = {}, onSave, onCancel }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => fichaDeCliente(initial));
  // Su lista de precios: las activas, y la que ya tiene aunque se haya desactivado.
  const { items: listas } = usePriceLists(moduleEnabled('commercial'));
  const suya = initial.priceList;
  const opcionesLista = listas.filter((l) => l.active || l.id === suya?.id);
  if (suya && !opcionesLista.some((l) => l.id === suya.id)) opcionesLista.unshift(suya);
  const cambiaLista = hasPerm(sessionUser()?.perms || ['*'], 'pricelists', 'editar');

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Al salir del NIT se consulta el nombre a la SAT. Solo se escribe solo si
  // el nombre está vacío o es el que puso la consulta anterior: lo que el
  // usuario tecleó a mano no se pisa, se le ofrece «Usar este nombre».
  const { resultado: sat, consultar } = useConsultaNit();
  const nombreAuto = useRef('');
  const consultarNit = async () => {
    const r = await consultar(form.nit);
    if (r?.estado !== 'ENCONTRADO' || !r.nombre) return;
    setForm((f) => {
      if (f.name.trim() && f.name !== nombreAuto.current) return f;
      nombreAuto.current = r.nombre;
      return { ...f, name: r.nombre };
    });
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!form.name.trim()) return;
    onSave(form);
  };

  useTourScreen({
    conNombre: form.name.trim() !== '',
    conCredito: Number(form.creditLimit) > 0 && Number(form.paymentTerms) > 0,
    ponerDatos: () => setForm((f) => ({ ...f, name: t('tour.clients.sampleNew', 'Abarrotería La Bendición'), clientType: 'minorista' })),
    ponerCredito: () => setForm((f) => ({ ...f, creditLimit: '3000', paymentTerms: '30' })),
    conLista: form.priceListId !== '',
    ponerLista: () => { if (opcionesLista[0]) set('priceListId', String(opcionesLista[0].id)); },
    guardarCliente: handleSubmit,
  });

  return (
    <form className="drawer-body" onSubmit={handleSubmit}>
      <div className="form-grid">
        <div className="field span-2" data-tour="cli-name">
          <label className="field-label">{t('clients.form.name', 'Nombre / Razón social *')}</label>
          <input className="field-input" value={form.name} onChange={e => set('name', e.target.value)} required />
        </div>
        <div className="field">
          <label className="field-label">{t('clients.form.nit', 'NIT')}</label>
          <input className="field-input mono" placeholder={t('clients.form.nitPlaceholder', 'CF')} value={form.nit}
            onChange={e => set('nit', e.target.value)} onBlur={consultarNit} />
          <NitHint resultado={sat} nombreActual={form.name}
            onUsar={(nombre) => { nombreAuto.current = nombre; set('name', nombre); }} />
        </div>
        <div className="field" data-tour="cli-type">
          <label className="field-label">{t('clients.form.type', 'Tipo de cliente')}</label>
          <Autocomplete value={form.clientType}
            onChange={(id) => set('clientType', id == null ? '' : String(id))}
            options={[{ id: 'CF', name: t('clients.form.types.cf', 'CF (Consumidor Final)') }, { id: 'minorista', name: t('clients.form.types.retail', 'Minorista') }, { id: 'mayorista', name: t('clients.form.types.wholesale', 'Mayorista') }, { id: 'exento', name: t('clients.form.types.exempt', 'Exento de IVA') }]}
            allowClear={false}
            emptyText={t('common.noMatches', 'Sin coincidencias')}
            aria-label={t('clients.form.clientType','Tipo de cliente')} />
        </div>
        <div className="field span-2">
          <label className="field-label">{t('clients.form.address', 'Dirección')}</label>
          <input className="field-input" value={form.address} onChange={e => set('address', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label">{t('clients.form.phone', 'Teléfono')}</label>
          <input className="field-input" value={form.phone} onChange={e => set('phone', e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label">{t('clients.form.email', 'Correo electrónico')}</label>
          <input className="field-input" type="email" value={form.email} onChange={e => set('email', e.target.value)} />
        </div>
        <div className="field" data-tour="cli-credit">
          <label className="field-label">{t('clients.form.creditLimit', 'Límite de crédito (Q, 0 = sin definir)')}</label>
          <input className="field-input mono" type="number" min="0" step="0.01" value={form.creditLimit} onChange={e => set('creditLimit', e.target.value)} />
        </div>
        <div className="field" data-tour="cli-terms">
          <label className="field-label">{t('clients.form.paymentTerms', 'Plazo de pago (días)')}</label>
          <input className="field-input mono" type="number" min="0" value={form.paymentTerms} onChange={e => set('paymentTerms', e.target.value)} />
        </div>
        {opcionesLista.length > 0 && (
          <div className="field" data-tour="cli-price-list">
            <label className="field-label">{t('priceLists.one', 'Lista de precios')}</label>
            <Autocomplete value={form.priceListId} onChange={(id) => set('priceListId', id == null ? '' : String(id))}
              options={opcionesLista} disabled={!cambiaLista} placeholder={t('priceLists.publicPrice', 'Precio público')}
              emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('priceLists.one', 'Lista de precios')} />
            {!cambiaLista ? <span className="muted body-small">{t('priceLists.noPermission', 'Para cambiarla hace falta permiso en Listas de precios.')}</span>
              : suya && !suya.applies && form.priceListId === String(suya.id)
                && <span className="muted body-small">{t('priceLists.notApplied', 'Esta lista no se está aplicando: paga el precio público.')}</span>}
          </div>
        )}
        <div className="field">
          <label className="field-label">{t('common.status', 'Estado')}</label>
          <Autocomplete value={form.status}
            onChange={(id) => set('status', id == null ? 'active' : String(id))}
            options={Object.keys(STATUS_CLASS).map((id) => ({ id, name: STATUS_LABEL[id] }))}
            allowClear={false}
            emptyText={t('common.noMatches', 'Sin coincidencias')}
            aria-label={t('common.status', 'Estado')} />
          {form.status === 'blocked' && (
            <span className="muted body-small">{t('clients.form.blockedHint', 'No se le podrá vender. En Configuración se elige si aun así puede comprar de contado.')}</span>
          )}
        </div>
        <div className="field">
          <label className="field-label">{t('clients.form.birthDate', 'Fecha de nacimiento')}</label>
          <DatePicker value={form.birthDate} onChange={(v) => set('birthDate', v)} aria-label={t('clients.form.birthDate', 'Fecha de nacimiento')} />
        </div>
        <div className="field span-2">
          <label className="field-label">{t('clients.form.internalNotes', 'Notas internas')}</label>
          <textarea className="field-input" rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </div>
      </div>
      <div className="drawer-foot">
        <Button type="button" onClick={onCancel}>{t('common.cancel', 'Cancelar')}</Button>
        <Button icon="check" variant="accent" type="submit" data-tour="cli-save">{t('common.save', 'Guardar')}</Button>
      </div>
    </form>
  );
}

// ── Panel de detalle de cliente ──────────────────────────────────────────────
function ClientDetail({ client, payments, onClose, onEdit, onPayment, patientLink, onOpenPatient, onConvertPatient }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('info');
  const clientPayments = payments.filter(p => p.clientId === client.id);
  const available = client.creditLimit - client.balance;
  const usedPct = client.creditLimit > 0 ? Math.min(100, Math.max(0, client.balance / client.creditLimit) * 100) : 0;

  return (
    <div className="drawer" data-tour="cli-card">
      <div className="drawer-head">
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div className="avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0 }}>
            {userInitials(client.name)}
          </div>
          <div>
            <div className="drawer-title">{client.name}</div>
            <div className="muted mono" style={{ fontSize: 11 }}>
              NIT {client.nit} · <StatusBadge tone={STATUS_CLASS[client.status]}>{STATUS_LABEL[client.status]}</StatusBadge>
            </div>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
      </div>

      <div className="tabs" style={{ padding: '0 20px' }}>
        <div className={`tab ${tab === 'info' ? 'active' : ''}`} onClick={() => setTab('info')}>{t('clients.drawer.tabs.info', 'Información')}</div>
        <div className={`tab ${tab === 'cxc' ? 'active' : ''}`} onClick={() => setTab('cxc')}>
          {t('clients.drawer.tabs.cxc', 'CxC / Pagos')} <span className="count">{clientPayments.length}</span>
        </div>
        <SlideIndicator />
      </div>

      {tab === 'info' && (
        <div className="drawer-body" style={{ overflowY: 'auto' }}>
          {/* Crédito */}
          {client.creditLimit > 0 && (
            <div className="stat-card" style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="label"><Icon name="card" size={18} />{t('clients.drawer.availableCredit', 'Crédito disponible')}</span>
                <span className={`badge-m3 ${usedPct > 90 ? 'danger' : usedPct > 70 ? 'warning' : 'success'}`}>
                  {usedPct.toFixed(0)}{t('clients.usado', '% usado')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="mono" style={{ fontSize: 22, fontWeight: 400 }}>{fmt(available)}</span>
                <span className="muted mono" style={{ fontSize: 12 }}>{t('common.of', 'de')} {fmt(client.creditLimit)}</span>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${usedPct}%`, background: usedPct > 90 ? 'var(--danger)' : usedPct > 70 ? 'var(--warning)' : 'var(--accent)', borderRadius: 3, transition: 'width .3s' }} />
              </div>
              {client.paymentTerms > 0 && (
                <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>{t('clients.drawer.paymentTerms', 'Plazo: {{days}} días', { days: client.paymentTerms })}</div>
              )}
            </div>
          )}

          <div className="detail-grid">
            {client.address && (
              <div className="detail-row">
                <span className="detail-label">{t('clients.drawer.labels.address', 'Dirección')}</span>
                <span>{client.address}</span>
              </div>
            )}
            {client.phone && (
              <div className="detail-row">
                <span className="detail-label">{t('clients.drawer.labels.phone', 'Teléfono')}</span>
                <span className="mono">{client.phone}</span>
              </div>
            )}
            {client.email && (
              <div className="detail-row">
                <span className="detail-label">{t('clients.drawer.labels.email', 'Correo')}</span>
                <span>{client.email}</span>
              </div>
            )}
            <div className="detail-row">
              <span className="detail-label">{t('clients.drawer.labels.type', 'Tipo')}</span>
              <span>{TYPE_LABEL[client.clientType]}</span>
            </div>
            {client.priceList && (
              <div className="detail-row">
                <span className="detail-label">{t('priceLists.one', 'Lista de precios')}</span>
                <span>{client.priceList.name}{!client.priceList.applies && <span className="muted"> · {t('priceLists.notApplying', 'no se aplica')}</span>}</span>
              </div>
            )}
            <div className="detail-row">
              <span className="detail-label">{t('clients.drawer.labels.pendingBalance', 'Saldo pendiente')}</span>
              <span className="mono" style={{ color: client.balance > 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 500 }}>
                {fmt(client.balance)}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">{t('clients.drawer.labels.since', 'Cliente desde')}</span>
              <span className="mono">{client.createdAt ? fechaISO(client.createdAt) : '—'}</span>
            </div>
            {client.creditLimit > 0 ? null : (
              <div className="detail-row">
                <span className="detail-label">{t('clients.limiteCredito', 'Límite crédito')}</span>
                <span>{t('clients.noLimit', 'Sin límite')}</span>
              </div>
            )}
            {client.birthDate && (
              <div className="detail-row">
                <span className="detail-label">{t('clients.form.birthDate', 'Fecha de nacimiento')}</span>
                <span className="mono">{client.birthDate}</span>
              </div>
            )}
          </div>
          {client.notes && (
            <>
              <div className="detail-label" style={{ margin: '16px 0 6px' }}>{t('clients.form.internalNotes', 'Notas internas')}</div>
              <div className="body-medium" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{client.notes}</div>
            </>
          )}
        </div>
      )}

      {tab === 'cxc' && (
        <div className="drawer-body" style={{ overflowY: 'auto', padding: 0 }}>
          <DataTable
            columns={[
              { key: 'date', header: t('clients.drawer.paymentHeaders.date', 'Fecha'), mono: true, sortable: true, card: 'title' },
              { key: 'paymentMethod', header: t('clients.drawer.paymentHeaders.method', 'Forma de pago'), card: 'subtitle',
                render: (p) => etiquetaMetodoPago(p.paymentMethod) },
              { key: 'reference', header: t('clients.drawer.paymentHeaders.reference', 'Referencia'), mono: true,
                render: (p) => p.reference || '—' },
              { key: 'amount', header: t('clients.drawer.paymentHeaders.amount', 'Monto'),
                align: 'right', sortable: true, card: 'amount',
                render: (p) => <span className="num" style={{ color: 'var(--success)' }}>+{fmt(p.amount)}</span> },
            ]}
            rows={clientPayments}
            rowKey={(p) => p.id}
            density="compact"
            empty={t('clients.drawer.noPayments', 'Sin pagos registrados')}
            emptyIcon="cash"
            totals={{ amount: <span className="num">{fmt(clientPayments.reduce((a, p) => a + Number(p.amount || 0), 0))}</span> }}
          />
        </div>
      )}
      {/* En el pie y no junto al nombre: con un nombre largo quedaban fuera de la pantalla. */}
      <div className="drawer-foot">
        {/* Salud: el cliente que es paciente abre su expediente; el que no, se convierte. */}
        {patientLink && onOpenPatient && (
          <Button icon="health" onClick={onOpenPatient}>{t('clients.patient.open', 'Ver expediente')}</Button>
        )}
        {!patientLink && onConvertPatient && (
          <Button icon="health" onClick={onConvertPatient}>{t('clients.patient.convert', 'Convertir en paciente')}</Button>
        )}
        {client.balance > 0 && (
          <Button icon="cash" onClick={onPayment}>{t('clients.payment.button', 'Pago')}</Button>
        )}
        <Button icon="edit" variant="accent" onClick={onEdit}>{t('common.edit', 'Editar')}</Button>
      </div>
    </div>
  );
}

// ── Módulo principal ─────────────────────────────────────────────────────────
export default function Clients({ pushToast }) {
  const { t } = useTranslation();
  // Clientes y pagos desde el backend (con fallback automático al mock).
  const navigate = useNavigate();
  const { items: apiClients, reload: reloadClients } = useClients();
  const { items: paymentsRaw, reload: reloadPayments } = usePayments();
  const { items: leads, loading: cargandoLeads, error: errorLeads, reload: reloadLeads } = useLeads();
  const porAtender = prospectosAbiertos(leads).length;
  const CLIENT_PAYMENTS = useMemo(
    () => paymentsRaw.map(p => ({ ...p, date: p.paymentDate || p.date, paymentMethod: p.method || p.paymentMethod })),
    [paymentsRaw],
  );
  const [tab, setTab] = useState('lista');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(false);
  const [nuevo, setNuevo] = useState(null); // { lead, ficha } mientras se registra un cliente
  const [showPayment, setShowPayment] = useState(false);
  const [clients, setClients] = useState(apiClients);
  // Sincroniza la lista local cuando llegan los clientes del backend.
  useEffect(() => { setClients(apiClients); }, [apiClients]);

  // Stackline Salud: cuáles de estos clientes son pacientes. Solo si la
  // empresa tiene el módulo y el rol puede ver pacientes.
  const salud = useMemo(() => {
    const perms = sessionUser()?.perms || ['*'];
    return {
      ver: moduleEnabled('salud') && hasPerm(perms, 'patients', 'ver'),
      crear: moduleEnabled('salud') && hasPerm(perms, 'patients', 'crear'),
    };
  }, []);
  const [patientLinks, setPatientLinks] = useState({});
  useEffect(() => {
    if (!salud.ver || clients.length === 0) { setPatientLinks({}); return undefined; }
    let vigente = true;
    lookupPatients(clients.map((c) => c.id))
      .then((r) => { if (vigente) setPatientLinks(Object.fromEntries((r || []).map((l) => [l.clientId, l]))); })
      .catch(() => { if (vigente) setPatientLinks({}); });
    return () => { vigente = false; };
  }, [clients, salud.ver]);

  const filtered = useMemo(() => {
    let c = clients;
    if (typeFilter !== 'all') c = c.filter(x => x.clientType === typeFilter);
    if (statusFilter !== 'all') c = c.filter(x => x.status === statusFilter);
    if (search) {
      const q = search.toLowerCase();
      c = c.filter(x => x.name.toLowerCase().includes(q) || (x.nit || '').toLowerCase().includes(q));
    }
    return c;
  }, [clients, typeFilter, statusFilter, search]);

  const cxcClients = useMemo(() => clients.filter(c => c.balance > 0), [clients]);
  const totalBalance = clients.reduce((s, c) => s + c.balance, 0);
  const totalCreditLimit = clients.reduce((s, c) => s + c.creditLimit, 0);

  /** Abre la ficha de cliente nuevo; con un prospecto, ya rellena con sus datos. */
  const abrirNuevo = (lead = null) => setNuevo({ lead, ficha: lead ? fichaDeProspecto(lead, t) : {} });

  const handleSaveNew = async (form) => {
    let creado;
    try {
      creado = await createClient(datosDeCliente(form));
    } catch (err) {
      pushToast?.(t('clients.createFailed', 'No se pudo crear el cliente: ') + err.message, 'danger');
      return;
    }
    const { lead } = nuevo;
    setNuevo(null);
    pushToast?.(t('clients.created', 'Cliente creado correctamente'), 'success');
    if (lead) {
      // El cliente ya existe: si esto falla se avisa aparte, para que nadie lo
      // cree otra vez creyendo que no se guardó.
      try {
        await setLeadStatus(lead.id, 'convertido', creado.id);
      } catch (err) {
        pushToast?.(t('leads.convertFailed', 'El cliente se creó, pero el prospecto no quedó como convertido: ') + err.message, 'danger');
      }
      reloadLeads();
    }
    await reloadClients();
  };

  const handleSaveEdit = async (form) => {
    try {
      setSelected(await updateClient(selected.id, datosDeCliente(form)));
      setEditing(false);
      pushToast?.(t('clients.updated', 'Cliente actualizado'), 'success');
      await reloadClients();
    } catch (err) {
      pushToast?.(t('clients.updateFailed', 'No se pudo actualizar: ') + err.message, 'danger');
    }
  };

  // Cotizar a un cliente: navega a Cotizaciones llevando sus datos en el estado
  // de la ruta, y allí se abre el diálogo con el formulario ya relleno.
  const quoteClient = (c) => navigate('/quotes', {
    state: { newQuoteFor: { id: c.id, name: c.name, nit: c.nit, email: c.email, contact: c.phone } },
  });

  const selectedClient = selected ? clients.find(c => c.id === selected.id) || selected : null;

  useTourScreen({
    busy: Boolean(selected || nuevo || showPayment),
    creando: Boolean(nuevo && !nuevo.lead),
    convirtiendo: Boolean(nuevo?.lead),
    viendoCliente: Boolean(selected) && !editing,
    // La práctica trae una lista de ejemplo: el paso sale si aquí la podría elegir.
    conListas: moduleEnabled('commercial') && hasPerm(sessionUser()?.perms || ['*'], 'pricelists', 'editar'),
    verPestana: setTab,
    nuevoCliente: () => abrirNuevo(),
    cerrarNuevo: () => setNuevo(null),
    abrirCliente: () => { setSelected(clients[0] ?? null); setEditing(false); },
    cerrarCliente: () => setSelected(null),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('clients.title', 'Clientes')}</h1>
          <div className="page-subtitle">{t('clients.subtitle', '{{count}} clientes registrados · CxC total', { count: clients.length })} <span className="mono">{fmt(totalBalance)}</span></div>
        </div>
        <div className="page-head-actions">
          <Button icon="plus" variant="accent" onClick={() => abrirNuevo()} data-tour="cli-new">{t('clients.newClient', 'Nuevo cliente')}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="cli-figures">
        <StatCard
          icon="users" tone="pri"
          label={t('clients.kpis.total', 'Total clientes')}
          value={clients.length}
          foot={<>{clients.filter(c => c.status === 'active').length} {t('clients.activePlural', 'Activos').toLowerCase()}</>}
        />
        <StatCard
          icon="card" tone="ter"
          label={t('clients.kpis.balance', 'Saldo CxC total')}
          valueColor={totalBalance > 0 ? 'var(--danger)' : undefined}
          value={fmt(totalBalance)}
          foot={<>{cxcClients.length} {t('clients.clientesConSaldo', 'clientes con saldo')}</>}
        />
        <StatCard
          icon="chart" tone="sec"
          label={t('clients.creditoOtorgado', 'Crédito otorgado')}
          value={fmt(totalCreditLimit)}
          foot={<>{t('clients.entre', 'Entre')} {clients.filter(c => c.creditLimit > 0).length} {t('clients.clientes', 'clientes')}</>}
        />
        <StatCard
          icon="alert" tone="err"
          label={t('clients.clientesBloqueados', 'Clientes bloqueados')}
          valueColor={clients.filter(c => c.status === 'blocked').length > 0 ? 'var(--danger)' : undefined}
          value={clients.filter(c => c.status === 'blocked').length}
          foot={<>{clients.filter(c => c.status === 'inactive').length} {t('clients.inactivePlural', 'Inactivos').toLowerCase()}</>}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'lista' ? 'active' : ''}`} onClick={() => setTab('lista')}>
          {t('clients.listaDeClientes', 'Lista de clientes')} <span className="count">{clients.length}</span>
        </div>
        <div className={`tab ${tab === 'cxc' ? 'active' : ''}`} onClick={() => setTab('cxc')}>
          {t('clients.cuentasPorCobrar', 'Cuentas por cobrar')} <span className="count">{cxcClients.length}</span>
        </div>
        <div className={`tab ${tab === 'prospectos' ? 'active' : ''}`} onClick={() => setTab('prospectos')}>
          {t('leads.title', 'Prospectos')} <span className="count">{porAtender}</span>
        </div>
        <SlideIndicator />
      </div>

      {tab === 'lista' && (
        <>
          {/* Filtros */}
          <div className="toolbar">
            <div className="search-wrap filterbar-grow">
              <Icon name="search" className="icon" size={13} />
              <input
                className="search-input"
                placeholder={t('clients.searchPlaceholder', 'Buscar por nombre o NIT…')}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Autocomplete value={typeFilter}
              onChange={(id) => setTypeFilter(id == null || id === '' ? 'all' : String(id))}
              options={[{ id: 'all', name: t('clients.todosLosTipos', 'Todos los tipos') }, { id: 'CF', name: 'CF' }, { id: 'minorista', name: t('clients.minorista', 'Minorista') }, { id: 'mayorista', name: t('clients.mayorista', 'Mayorista') }, { id: 'exento', name: t('clients.exento', 'Exento') }]}
              allowClear={false}
              emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('clients.form.type', 'Tipo de cliente')} />
            <Autocomplete value={statusFilter}
              onChange={(id) => setStatusFilter(id == null || id === '' ? 'all' : String(id))}
              options={[{ id: 'all', name: t('clients.todosLosEstados', 'Todos los estados') }, { id: 'active', name: t('clients.activePlural', 'Activos') }, { id: 'inactive', name: t('clients.inactivePlural', 'Inactivos') }, { id: 'blocked', name: t('clients.bloqueados', 'Bloqueados') }]}
              allowClear={false}
              emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('common.status', 'Estado')} />
            <span className="muted" style={{ fontSize: 12 }}>{t('common.results', '{{count}} resultados', { count: filtered.length })}</span>
          </div>

          <div className="table-wrap">
            <DataTable data-tour="cli-list"
              columns={[
                { key: 'name', header: t('common.client', 'Cliente'), sortable: true, card: 'title',
                  render: (c) => (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="avatar" style={{ width: 28, height: 28, fontSize: 11, flexShrink: 0 }}>
                        {userInitials(c.name)}
                      </div>
                      <span style={{ fontWeight: 500 }}>{c.name}</span>
                      {patientLinks[c.id] && (
                        <span className="badge-m3 info" title={patientLinks[c.id].recordNumber}>
                          {t('clients.patient.badge', 'Paciente')}
                        </span>
                      )}
                    </div>
                  ) },
                { key: 'nit', header: 'NIT', mono: true, sortable: true, card: 'subtitle' },
                { key: 'clientType', header: t('common.type', 'Tipo'), sortable: true, hideOnTablet: true,
                  render: (c) => <span className="badge-m3 neutral">{TYPE_LABEL[c.clientType]}</span> },
                { key: 'contact', header: t('clients.contacto', 'Contacto'), hideOnTablet: true,
                  render: (c) => <span className="muted">{c.phone || c.email || '—'}</span> },
                { key: 'creditLimit', header: t('clients.limiteCredito', 'Límite crédito'), align: 'right', sortable: true, hideOnTablet: true,
                  render: (c) => <span className="num">{c.creditLimit > 0 ? fmt(c.creditLimit) : '—'}</span> },
                { key: 'balance', header: t('clients.drawer.labels.pendingBalance', 'Saldo pendiente'),
                  align: 'right', sortable: true, card: 'amount',
                  render: (c) => (
                    <span className="num" style={{ color: c.balance > 0 ? 'var(--danger)' : 'var(--muted)' }}>
                      {fmt(c.balance)}
                    </span>
                  ) },
                { key: 'status', header: t('common.status', 'Estado'), sortable: true, card: 'badge',
                  render: (c) => <StatusBadge tone={STATUS_CLASS[c.status]}>{STATUS_LABEL[c.status]}</StatusBadge> },
              ]}
              rows={filtered}
              rowKey={(c) => c.id}
              pageSize={15}
              onRowClick={(c) => { setSelected(c); setEditing(false); }}
              onRefresh={reloadClients}
              empty={t('common.noResults', 'Sin resultados')}
              emptyIcon="user"
              actions={(c) => (
                <Button variant="icon" icon="receipt"
                  title={t('clients.quote', 'Cotizar')}
                  onClick={() => quoteClient(c)} />
              )}
            />
          </div>
        </>
      )}

      {tab === 'cxc' && (
        <DataTable data-tour="cli-owing"
          columns={[
            { key: 'name', header: t('common.client', 'Cliente'), sortable: true, card: 'title',
              render: (c) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="avatar" style={{ width: 28, height: 28, fontSize: 11, flexShrink: 0 }}>
                    {userInitials(c.name)}
                  </div>
                  <span style={{ fontWeight: 500 }}>{c.name}</span>
                </div>
              ) },
            { key: 'clientType', header: t('common.type', 'Tipo'), sortable: true, hideOnTablet: true,
              render: (c) => <span className="badge-m3 neutral">{TYPE_LABEL[c.clientType]}</span> },
            { key: 'creditLimit', header: t('clients.limiteCredito', 'Límite crédito'), align: 'right', sortable: true,
              render: (c) => <span className="num">{c.creditLimit > 0 ? fmt(c.creditLimit) : '—'}</span> },
            { key: 'balance', header: t('clients.drawer.labels.pendingBalance', 'Saldo pendiente'),
              align: 'right', sortable: true,
              card: 'amount',
              render: (c) => <span className="num" style={{ color: 'var(--danger)' }}>{fmt(c.balance)}</span> },
            { key: 'pct', header: t('clients.utilizado', '% utilizado'), align: 'right', card: 'badge',
              sortValue: (c) => (c.creditLimit > 0 ? c.balance / c.creditLimit : 0),
              render: (c) => {
                const pct = c.creditLimit > 0 ? Math.max(0, c.balance / c.creditLimit) * 100 : 0;
                return (
                  <span className={`badge-m3 ${pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'success'}`}>
                    {pct.toFixed(0)}%
                  </span>
                );
              } },
            { key: 'paymentTerms', header: t('clients.plazo', 'Plazo'), sortable: true, hideOnTablet: true,
              render: (c) => <span className="muted">{c.paymentTerms > 0 ? t('clients.dias', '{{paymentTerms}} días', { paymentTerms: c.paymentTerms }) : t('clients.cashTerm', 'Contado')}</span> },
          ]}
          rows={cxcClients}
          rowKey={(c) => c.id}
          pageSize={15}
          onRowClick={(c) => { setSelected(c); setEditing(false); }}
          empty={t('clients.noReceivables', 'No hay cuentas por cobrar pendientes')}
          emptyIcon="check"
          totals={{ balance: <span className="num">{fmt(cxcClients.reduce((a, c) => a + Number(c.balance || 0), 0))}</span> }}
          actions={(c) => (
            <>
              <Button variant="icon" icon="cash"
                title={t('clients.payment.title', 'Registrar pago')}
                onClick={() => { setSelected(c); setShowPayment(true); }} />
              <Button variant="icon" icon="receipt"
                title={t('clients.quote', 'Cotizar')}
                onClick={() => quoteClient(c)} />
            </>
          )}
        />
      )}

      {tab === 'prospectos' && (
        <LeadsTab leads={leads} loading={cargandoLeads} error={errorLeads} reload={reloadLeads} pushToast={pushToast}
          onConvert={abrirNuevo}
          onOpenClient={(id) => { const c = clients.find((x) => x.id === id); if (c) { setSelected(c); setEditing(false); } }} />
      )}

      {/* Panel lateral — detalle o edición */}
      {selectedClient && !editing && (
        <div className="drawer-overlay"
          /* Solo cierra si el clic cayo en el fondo: sin esta guarda,
             un clic dentro del panel burbujea hasta aqui y lo cierra. */
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <ClientDetail
            client={selectedClient}
            payments={CLIENT_PAYMENTS}
            onClose={() => setSelected(null)}
            onEdit={() => setEditing(true)}
            onPayment={() => setShowPayment(true)}
            patientLink={salud.ver ? patientLinks[selectedClient.id] : null}
            onOpenPatient={salud.ver ? () => navigate('/patients', { state: { openPatientId: selectedClient.id } }) : null}
            onConvertPatient={salud.crear ? () => navigate('/patients', { state: { convertClient: selectedClient } }) : null}
          />
        </div>
      )}

      {selectedClient && editing && (
        <div className="drawer-overlay">
          <div className="drawer">
            <div className="drawer-head">
              <div className="drawer-title">{t('clients.editClient', 'Editar cliente')}</div>
              <button className="icon-btn" onClick={() => setEditing(false)}><Icon name="x" /></button>
            </div>
            <ClientForm
              initial={selectedClient}
              onSave={handleSaveEdit}
              onCancel={() => setEditing(false)}
            />
          </div>
        </div>
      )}

      {/* Modal nuevo cliente */}
      {nuevo && (
        // Un clic fuera no lo cierra: borraba todo lo escrito.
        <div className="modal-backdrop">
          <div className="modal" style={{ maxWidth: 560 }} data-tour="cli-form">
            <div className="modal-head">
              <h3>{nuevo.lead ? t('leads.convert', 'Convertir en cliente') : t('clients.newClient', 'Nuevo cliente')}</h3>
              <button type="button" className="icon-btn" onClick={() => setNuevo(null)} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
            </div>
            <ClientForm initial={nuevo.ficha} onSave={handleSaveNew} onCancel={() => setNuevo(null)} />
          </div>
        </div>
      )}

      {/* Modal pago */}
      {showPayment && selectedClient && (
        <ReceivablePaymentDialog
          cliente={selectedClient} pendiente={selectedClient.balance} pushToast={pushToast}
          onDone={() => { setShowPayment(false); reloadClients(); reloadPayments(); }}
          onClose={() => setShowPayment(false)}
        />
      )}
    </div>
  );
}
