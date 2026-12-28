// Stackline — Auditoría · Log de actividad
import React, { useState, useMemo } from 'react';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import StatCard from '../components/StatCard.jsx';
import HistorialParcial from '../components/HistorialParcial.jsx';
import { listAuditLog } from '../api/wave2.js';
import { useHistorial } from '../hooks/useHistorial.js';
import { useTranslation } from 'react-i18next';
import { fechaHoraISO, fechaISO, hoyISO } from '../lib/fechas.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';

const Q = v => `Q ${v.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// (bitácora viene del backend; sin datos precargados)

// ── Display maps ─────────────────────────────────────────────────────────────
const MODULE_LABEL = {
  get pos() { return i18n.t('audit.puntoDeVenta', 'Punto de Venta'); }, get billing() { return i18n.t('audit.facturacion', 'Facturación'); }, get inventory() { return i18n.t('audit.inventario', 'Inventario'); },
  get purchases() { return i18n.t('audit.compras', 'Compras'); }, get cash() { return i18n.t('audit.caja', 'Caja'); }, get clients() { return i18n.t('audit.clientes', 'Clientes'); },
  get users() { return i18n.t('audit.usuarios', 'Usuarios'); }, get config() { return i18n.t('audit.configuracion', 'Configuración'); }, get accounting() { return i18n.t('audit.contabilidad', 'Contabilidad'); },
  get transfers() { return i18n.t('audit.transferencias', 'Transferencias'); }, get cxc() { return i18n.t('audit.cxc', 'CxC'); }, get cxp() { return i18n.t('audit.cxp', 'CxP'); }, get auth() { return i18n.t('audit.sistema', 'Sistema'); },
  get quotes() { return i18n.t('audit.cotizaciones', 'Cotizaciones'); }, get patients() { return i18n.t('audit.pacientes', 'Pacientes'); }, get agenda() { return i18n.t('audit.agenda', 'Agenda'); }, get projects() { return i18n.t('audit.proyectos', 'Proyectos'); }, get salud() { return i18n.t('audit.salud', 'Salud'); },
  get authorizations() { return i18n.t('audit.autorizaciones', 'Autorizaciones'); },
};
const MODULE_ICON = {
  pos: 'pos', billing: 'receipt', inventory: 'box', purchases: 'truck',
  cash: 'cash', clients: 'user', users: 'users', config: 'bolt',
  accounting: 'receipt', transfers: 'transfer', cxc: 'card', cxp: 'card', auth: 'lock',
  authorizations: 'shield',
};
const ACTION_LABEL = {
  get login() { return i18n.t('audit.inicioDeSesion', 'Inicio de sesión'); }, get logout() { return i18n.t('audit.cierreDeSesion', 'Cierre de sesión'); }, get login_failed() { return i18n.t('audit.accesoFallido', 'Acceso fallido'); },
  get sale_created() { return i18n.t('audit.ventaRegistrada', 'Venta registrada'); }, get sale_cancelled() { return i18n.t('audit.ventaAnulada', 'Venta anulada'); },
  get stock_adjusted() { return i18n.t('audit.ajusteDeInventario', 'Ajuste de inventario'); }, get product_updated() { return i18n.t('audit.productoActualizado', 'Producto actualizado'); },
  get purchase_received() { return i18n.t('audit.ocRecibida', 'OC recibida'); }, get cash_opened() { return i18n.t('audit.aperturaDeCaja', 'Apertura de caja'); },
  get cash_closed() { return i18n.t('audit.cierreDeCaja', 'Cierre de caja'); }, get client_created() { return i18n.t('audit.clienteCreado', 'Cliente creado'); },
  get client_updated() { return i18n.t('audit.clienteActualizado', 'Cliente actualizado'); }, get user_created() { return i18n.t('audit.usuarioCreado', 'Usuario creado'); },
  get password_reset_requested() { return i18n.t('audit.passwordResetRequested', 'Recuperación de contraseña'); }, get password_link_created() { return i18n.t('audit.passwordLinkCreated', 'Enlace de contraseña'); },
  get password_changed() { return i18n.t('audit.passwordChanged', 'Contraseña cambiada'); },
  get user_updated() { return i18n.t('audit.usuarioModificado', 'Usuario modificado'); }, get config_changed() { return i18n.t('audit.configuracionModificada', 'Configuración modificada'); },
  get transfer_created() { return i18n.t('audit.trasladoCreado', 'Traslado creado'); }, get journal_created() { return i18n.t('audit.partidaContable', 'Partida contable'); },
  get period_closed() { return i18n.t('audit.periodClosed', 'Cierre contable'); }, get period_reopened() { return i18n.t('audit.periodReopened', 'Período reabierto'); },
  get cxc_payment() { return i18n.t('audit.cobroCxc', 'Cobro CxC'); }, get cxp_payment() { return i18n.t('audit.pagoCxp', 'Pago CxP'); },
  // Lo que anota el ERP de las escrituras de TINO: la acción del permiso.
  get crear() { return i18n.t('audit.creacion', 'Creación'); }, get editar() { return i18n.t('audit.modificacion', 'Modificación'); }, get eliminar() { return i18n.t('audit.eliminacion', 'Eliminación'); },
  get solicitar() { return i18n.t('audit.solicitudDeAutorizacion', 'Solicitud de autorización'); }, get retirar() { return i18n.t('audit.solicitudRetirada', 'Solicitud retirada'); },
};
const SEVERITY_CLASS = { info: 'info', success: 'success', warning: 'warning', danger: 'danger' };
const SEVERITY_LABEL = { info: 'Info', success: 'OK', get warning() { return i18n.t('audit.warning', 'Aviso'); }, get danger() { return i18n.t('audit.critical', 'Crítico'); } };

// Backend AuditLog → forma que usa el componente.
function mapEntry(r) {
  const ts = r.occurredAt ? fechaHoraISO(r.occurredAt) : '';
  return {
    id: r.id, ts, userId: r.userId, user: r.userName || i18n.t('audit.sistema', 'Sistema'), role: '',
    module: r.module, action: r.action, severity: r.severity || 'info',
    description: r.description, entity: r.entityRef,
    branch: r.branchId ? `#${r.branchId}` : '—', ip: r.ipAddress || '—',
    // Lo hizo TINO (con el token de la persona) y en qué conversación.
    viaAgent: Boolean(r.viaAgent), conversation: r.agentConversation || null, tool: r.agentTool || null,
  };
}

export default function Audit() {
  const { t } = useTranslation();
  const [search,        setSearch]        = useState('');
  const [filterModule,  setFilterModule]  = useState('all');
  const [filterUser,    setFilterUser]    = useState('all');
  const [filterSeverity,setFilterSeverity]= useState('all');
  const [filterOrigin,  setFilterOrigin]  = useState('all');
  const [selected,      setSelected]      = useState(null);
  const { items: log, total, loading, error, cargarMas } = useHistorial(listAuditLog, { mapa: mapEntry });

  // Stats
  const hoy             = hoyISO();
  const todayEntries    = log.filter(e => e.ts.startsWith(hoy));
  const todayCount      = todayEntries.length;
  const activeUsers     = new Set(todayEntries.filter(e => e.userId).map(e => e.userId)).size;
  const hace7dias       = fechaISO(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const weekEntries     = log.filter(e => e.ts.slice(0, 10) >= hace7dias);
  const alertCount      = weekEntries.filter(e => e.severity === 'danger').length;
  const weekCount       = weekEntries.length;

  const moduleFreq = useMemo(() => {
    const freq = {};
    todayEntries.forEach(e => { freq[e.module] = (freq[e.module] || 0) + 1; });
    return Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [todayEntries]);

  const filtered = useMemo(() => log.filter(e => {
    if (filterModule   !== 'all' && e.module   !== filterModule)   return false;
    if (filterUser     !== 'all' && e.userId    !== filterUser)     return false;
    if (filterSeverity !== 'all' && e.severity  !== filterSeverity) return false;
    if (filterOrigin === 'tino' && !e.viaAgent) return false;
    if (filterOrigin === 'manual' && e.viaAgent) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!e.user.toLowerCase().includes(q) && !e.description.toLowerCase().includes(q) && !(e.entity || '').toLowerCase().includes(q)) return false;
    }
    return true;
  }), [log, search, filterModule, filterUser, filterSeverity, filterOrigin]);

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  useTourScreen({
    busy: Boolean(selected),
    sinDatos: !loading && !error && log.length === 0,
    viendoRegistro: Boolean(selected),
    verRegistro: () => setSelected(filtered[0] ?? log[0] ?? null),
    cerrarRegistro: () => setSelected(null),
  });

  const uniqueUsers   = useMemo(() => [...new Set(log.filter(e => e.userId).map(e => ({ id: e.userId, name: e.user })).map(JSON.stringify))].map(JSON.parse), [log]);
  const uniqueModules = useMemo(() => [...new Set(log.map(e => e.module))], [log]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('audit.title', 'Auditoría')}</h1>
          <div className="page-subtitle">
            {t('audit.subtitle', 'Log de actividad del sistema · trazabilidad de acciones')}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="aud-figures">
        <StatCard
          icon="clock" tone="pri"
          label={t('audit.actionsToday', 'Acciones hoy')}
          value={todayCount}
          foot={<>{weekCount} {t('audit.thisWeek', 'esta semana')}</>}
        />
        <StatCard
          icon="users" tone="ter"
          label={t('audit.activeUsers', 'Usuarios activos')}
          value={activeUsers}
          foot={t('audit.uniqueSessions', 'Sesiones únicas hoy')}
        />
        <StatCard
          icon="alert" tone="sec"
          label={t('audit.alertsCritical', 'Alertas / críticos')}
          valueColor={alertCount > 0 ? 'var(--danger)' : undefined}
          value={alertCount}
          foot={t('audit.criticalActionsWeek', 'Acciones críticas esta semana')}
        />
        <StatCard
          icon="dashboard" tone="err"
          label={t('audit.mostActiveModule', 'Módulo más activo')}
          value={MODULE_LABEL[moduleFreq] || '—'}
          foot={t('audit.mostActivityToday', 'Mayor actividad hoy')}
        />
      </div>

      <HistorialParcial mostrados={log.length} total={total} loading={loading} onMas={cargarMas} />

      {/* Filtros */}
      <div className="filterbar" data-tour="aud-filters">
        <div className="search-wrap" style={{ flex: 1, maxWidth: 320 }}>
          <Icon name="search" className="icon" size={13} />
          <input
            className="search-input"
            placeholder={t('audit.searchPlaceholder', 'Buscar usuario, acción, entidad…')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Autocomplete value={filterModule} onChange={(id) => setFilterModule(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('audit.allModules', 'Todos los módulos') },
            ...uniqueModules.map((m) => ({ id: m, name: MODULE_LABEL[m] || m }))]}
          allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
          aria-label={t('audit.module', 'Módulo')} />
        <Autocomplete value={filterUser} onChange={(id) => setFilterUser(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('audit.allUsers', 'Todos los usuarios') },
            ...uniqueUsers.map((u) => ({ id: u.id, name: u.name }))]}
          allowClear={false} emptyText={t('users.noUsers', 'Sin usuarios')}
          aria-label={t('common.user', 'Usuario')} />
        <Autocomplete value={filterSeverity}
          onChange={(id) => setFilterSeverity(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('audit.allSeverity', 'Toda la severidad') }, { id: 'success', name: 'OK' }, { id: 'info', name: 'Info' }, { id: 'warning', name: t('audit.warning', 'Aviso') }, { id: 'danger', name: t('audit.critical', 'Crítico') }]}
          allowClear={false}
          emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('audit.severity', 'Severidad')} />
        <Autocomplete value={filterOrigin}
          onChange={(id) => setFilterOrigin(id == null || id === '' ? 'all' : String(id))}
          options={[{ id: 'all', name: t('audit.allOrigins', 'Todo origen') },
            { id: 'tino', name: t('audit.onlyTino', 'Solo TINO') },
            { id: 'manual', name: t('audit.manual', 'En pantalla') }]}
          allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')}
          aria-label={t('audit.origin', 'Origen')} />
      </div>

      {/* Tabla de log */}
      <div className="card" data-tour="aud-list" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap"><table className="tbl tbl-stack">
          <thead>
            <tr>
              <th style={{ width: 140 }}>{t('audit.dateTime', 'Fecha y hora')}</th>
              <th>{t('common.user', 'Usuario')}</th>
              <th className="hide-tablet">{t('audit.module', 'Módulo')}</th>
              <th>{t('audit.action', 'Acción')}</th>
              <th>{t('common.description', 'Descripción')}</th>
              <th className="hide-tablet">{t('common.branch', 'Sucursal')}</th>
              <th style={{ width: 70 }}>{t('audit.severity', 'Severidad')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="empty">{t('audit.noRecords', 'Sin registros con los filtros aplicados')}</td></tr>
            ) : filtered.map(entry => (
              <tr
                key={entry.id}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelected(entry)}
              >
                <td>
                  <div className="mono muted" style={{ fontSize: 11 }}>{entry.ts.split(' ')[0]}</div>
                  <div className="mono" style={{ fontSize: 12, fontWeight: 600 }}>{entry.ts.split(' ')[1]}</div>
                </td>
                <td>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{entry.user}</div>
                  {entry.viaAgent
                    ? <span className="badge-m3 info" title={t('audit.viaTino', 'Vía TINO')}>{t('audit.viaTino', 'Vía TINO')}</span>
                    : <div className="muted" style={{ fontSize: 11 }}>{entry.role}</div>}
                </td>
                <td className="hide-tablet">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon name={MODULE_ICON[entry.module] || 'dashboard'} size={12} style={{ color: 'var(--muted)' }} />
                    <span style={{ fontSize: 12 }}>{MODULE_LABEL[entry.module] || entry.module}</span>
                  </div>
                </td>
                <td style={{ fontSize: 12 }}>{ACTION_LABEL[entry.action] || entry.action}</td>
                <td className="muted" style={{ fontSize: 12, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {entry.description}
                </td>
                <td className="hide-tablet" style={{ fontSize: 12 }}>{entry.branch}</td>
                <td>
                  <span className={`pill ${SEVERITY_CLASS[entry.severity]}`} style={{ fontSize: 9 }}>
                    {SEVERITY_LABEL[entry.severity]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>

      {/* Drawer de detalle */}
      {selected && (
        <div className="drawer-overlay" onClick={() => setSelected(null)}>
          <div className="drawer" data-tour="aud-detail" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{ACTION_LABEL[selected.action] || selected.action}</div>
                <div className="muted" style={{ fontSize: 12 }}>{selected.ts}</div>
              </div>
              <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={() => setSelected(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body detail-grid">
              <DetailRow label={t('common.user', 'Usuario')}    value={selected.role ? `${selected.user} · ${selected.role}` : selected.user} />
              <DetailRow label={t('audit.origin', 'Origen')}
                value={selected.viaAgent ? t('audit.viaTino', 'Vía TINO') : t('audit.manual', 'En pantalla')} />
              {selected.conversation && <DetailRow label={t('audit.tinoConversation', 'Conversación de TINO')} value={`#${selected.conversation}`} mono />}
              {selected.tool && <DetailRow label={t('audit.tinoTool', 'Herramienta de TINO')} value={selected.tool} mono />}
              <DetailRow label={t('audit.module', 'Módulo')}     value={MODULE_LABEL[selected.module] || selected.module} />
              <DetailRow label={t('audit.action', 'Acción')}     value={ACTION_LABEL[selected.action] || selected.action} />
              <DetailRow label={t('common.description', 'Descripción')} value={selected.description} />
              {selected.entity && <DetailRow label={t('audit.affectedEntity', 'Entidad afectada')} value={selected.entity} mono />}
              <DetailRow label={t('common.branch', 'Sucursal')}   value={selected.branch} />
              <DetailRow label="IP"         value={selected.ip} mono />
              <DetailRow label={t('audit.dateTimeShort', 'Fecha/hora')} value={selected.ts} mono />
              <div style={{ paddingTop: 4 }}>
                <span className={`pill ${SEVERITY_CLASS[selected.severity]}`}>
                  {SEVERITY_LABEL[selected.severity]}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value, mono }) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={mono ? 'mono' : ''} style={{ fontSize: 13, textAlign: 'right' }}>{value}</span>
    </div>
  );
}
