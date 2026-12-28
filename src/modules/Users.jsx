// Stackline — Usuarios & Roles (ES module)
import React, { useState, useMemo, useEffect } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Switch from '../components/Switch.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import DataTable from '../components/DataTable.jsx';
import StatCard from '../components/StatCard.jsx';
import { userInitials } from '../lib/userInitials.js';
import { initPerms, permsToMatrix, matrixToPerms, normalizarMatriz } from '../lib/permissions.js';
import PermissionMatrix from '../components/PermissionMatrix.jsx';
import PasswordLinkDialog from '../components/PasswordLinkDialog.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { usePermissionCatalog } from '../hooks/usePermissionCatalog.js';
import { useUsers, useRoles, useBranches } from '../hooks/useMasters.js';
import { createUser, updateUser, createRole, updateRole } from '../api/security.js';
import { claveValida, statusPayload } from '../lib/users.js';
import { sessionUser } from '../api/auth.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { useAuthLevels } from '../hooks/useOperations.js';
import { filtroBusqueda } from '../lib/encabezado.js';
import { useTourScreen } from '../tours/TourContext.js';

// managerId/authLevelId/branchIds son el árbol de autorizaciones: jefe directo,
// nivel de autoridad y qué sucursales cubre como aprobador.
const initUserForm = () => ({ name: '', email: '', role: '', branch: '', password: '',
  managerId: '', authLevelId: '', branchIds: [], phone: '', whatsappStaff: false, whatsappAlerts: false });
const initRoleForm = () => ({ name: '', desc: '' });

export default function Users({ pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { items: authLevels } = useAuthLevels();
  const { items: usersData, reload: reloadUsers } = useUsers();
  const { items: rolesData, reload: reloadRoles } = useRoles();
  const { items: branchesData } = useBranches();

  const [tab, setTab] = useState('usuarios');

  // ── Usuarios state ───────────────────────────────────────────────────────
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState(initUserForm());
  const [userErrors, setUserErrors] = useState({});
  const [selected, setSelected] = useState([]);
  const [passwordFor, setPasswordFor] = useState(null);

  // ── Roles state ──────────────────────────────────────────────────────────
  const [roles, setRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState(null);

  // Sincroniza datos del servicio (con fallback a mock) al estado local editable.
  useEffect(() => { setUsers(usersData); }, [usersData]);
  useEffect(() => {
    setRoles(rolesData);
    setSelectedRole((cur) => cur || rolesData[0] || null);
  }, [rolesData]);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState(initRoleForm());
  const [rolePerms, setRolePerms] = useState(initPerms);
  // Las opciones de la matriz salen del catálogo del ERP.
  const permCatalog = usePermissionCatalog();

  // ── Usuarios: filtrado ───────────────────────────────────────────────────
  const filteredUsers = useMemo(() => {
    const q = search.toLowerCase();
    return users.filter(u =>
      (!q || u.name.toLowerCase().includes(q) || u.role.toLowerCase().includes(q)) &&
      (!filterRole   || u.role   === filterRole) &&
      (!filterBranch || u.branch === filterBranch) &&
      (!filterStatus || u.status === filterStatus)
    );
  }, [users, search, filterRole, filterBranch, filterStatus]);

  const stats = useMemo(() => ({
    total:    users.length,
    active:   users.filter(u => u.status === 'active').length,
    inactive: users.filter(u => u.status === 'inactive').length,
    online:   users.filter(u => u.online).length,
  }), [users]);

  // Sin vacíos: un usuario sin rol o sucursal (el asistente) metía una opción en
  // blanco que además coincidía con «todos» y dejaba el filtro vacío con su ×.
  const roleList   = [...new Set(users.map(u => u.role).filter(Boolean))].sort();
  const branchList = [...new Set(users.map(u => u.branch).filter(Boolean))].sort();

  // ── Usuarios: acciones ───────────────────────────────────────────────────
  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm(initUserForm());
    setUserErrors({});
    setShowUserModal(true);
  };

  const openEditUser = (u) => {
    setEditingUser(u);
    setUserForm({ name: u.name, email: u.email || '', role: u.role, branch: u.branch, password: '',
      managerId: u.managerId ?? '', authLevelId: u.authLevelId ?? '', branchIds: u.branchIds || [],
      phone: u.phone || '', whatsappStaff: Boolean(u.whatsappStaff), whatsappAlerts: Boolean(u.whatsappAlerts) });
    setUserErrors({});
    setShowUserModal(true);
  };

  const toggleUserStatus = async (u) => {
    const status = u.status === 'active' ? 'inactive' : 'active';
    try {
      // Conserva jefe, nivel y sucursales: el ERP aplica lo que recibe.
      await updateUser(u.id, statusPayload(u, status));
      await reloadUsers();
      pushToast(t('users.estadoDeUsuarioActualizado', 'Estado de usuario actualizado'), 'success');
    } catch (err) {
      pushToast(t('users.noSePudoActualizarElEstado', 'No se pudo actualizar el estado:') + ' ' + err.message, 'danger');
    }
  };

  // Quita la entrada a los marcados que la tienen, menos a quien lo hace:
  // desactivarse a uno mismo cierra la puerta por dentro.
  const [desactivando, setDesactivando] = useState(false);
  const desactivarMarcados = async () => {
    const yo = sessionUser()?.id;
    const marcados = users.filter((u) => selected.includes(u.id) && u.status === 'active');
    const van = marcados.filter((u) => u.id !== yo);
    if (!van.length) {
      pushToast(marcados.length ? t('users.notYourself', 'No puedes quitarte la entrada a ti.') : t('users.alreadyInactive', 'Los que marcaste ya están inactivos.'), 'danger');
      return;
    }
    const ok = await confirm({
      title: t('users.deactivateTitle', '¿Desactivar a {{n}}?', { n: van.length === 1 ? van[0].name : t('users.nUsers', '{{n}} usuarios', { n: van.length }) }),
      message: (van.length === 1 ? '' : `${van.map((u) => u.name).join(', ')}. `) + t('users.deactivateHint', 'No podrán entrar hasta que los actives otra vez. Lo que hicieron se conserva.'),
      confirmLabel: t('users.deactivate', 'Desactivar'), danger: true,
    });
    if (!ok) return;
    setDesactivando(true);
    const fallas = [];
    for (const u of van) {
      try { await updateUser(u.id, statusPayload(u, 'inactive')); } catch (err) { fallas.push(`${u.name}: ${err.message}`); }
    }
    await reloadUsers();
    setSelected([]);
    setDesactivando(false);
    if (fallas.length) pushToast(`${t('users.someNotDeactivated', 'No se pudo desactivar a todos.')} ${fallas.join(' · ')}`, 'danger');
    else pushToast(t('users.deactivatedCount', 'Usuarios desactivados: {{n}}', { n: van.length }), 'success');
  };

  const validateUserForm = () => {
    const e = {};
    if (!userForm.name.trim())  e.name  = t('users.form.required', 'Requerido');
    if (!userForm.email.trim()) e.email = t('users.form.required', 'Requerido');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userForm.email)) e.email = t('users.form.emailInvalid', 'Correo inválido');
    if (!userForm.role)   e.role   = t('users.form.roleRequired', 'Selecciona un rol');
    if (!editingUser && !userForm.password) e.password = t('users.form.passwordRequired', 'Requerida para usuarios nuevos');
    else if (!editingUser && !claveValida(userForm.password)) e.password = t('users.form.passwordRule', 'Mínimo 8 caracteres, con letras y números');
    const digitos = userForm.phone.replace(/\D/g, '');
    if (digitos && (digitos.length < 8 || digitos.length > 15)) e.phone = t('users.form.phoneInvalid', 'Entre 8 y 15 dígitos');
    else if (!digitos && (userForm.whatsappStaff || userForm.whatsappAlerts)) e.phone = t('users.form.phoneRequired', 'Necesario para WhatsApp');
    return e;
  };

  const saveUser = async () => {
    const e = validateUserForm();
    if (Object.keys(e).length) { setUserErrors(e); return; }
    const roleId = roles.find(r => r.name === userForm.role)?.id ?? null;
    const branchId = branchesData.find(b => b.name === userForm.branch)?.id ?? null;
    const payload = {
      name: userForm.name,
      email: userForm.email,
      password: userForm.password || null,
      roleId,
      branchId,
      status: editingUser ? editingUser.status : 'active',
      managerId: userForm.managerId ? Number(userForm.managerId) : null,
      authLevelId: userForm.authLevelId ? Number(userForm.authLevelId) : null,
      branchIds: userForm.branchIds.map(Number),
      // "" borra el teléfono; el ERP lo guarda solo con dígitos.
      phone: userForm.phone.trim(),
      whatsappStaff: userForm.whatsappStaff,
      whatsappAlerts: userForm.whatsappAlerts,
    };
    try {
      if (editingUser) await updateUser(editingUser.id, payload);
      else await createUser(payload);
      await reloadUsers();
      pushToast(editingUser ? t('users.usuarioActualizado', 'Usuario actualizado') : t('users.usuarioCreado', 'Usuario creado'), 'success');
      setShowUserModal(false);
    } catch (err) {
      pushToast(t('users.noSePudoGuardarElUsuario', 'No se pudo guardar el usuario:') + ' ' + err.message, 'danger');
    }
  };

  const setUF = (field, val) => {
    setUserForm(f => ({ ...f, [field]: val }));
    if (userErrors[field]) setUserErrors(e => ({ ...e, [field]: '' }));
  };

  const toggleSelect = (id) =>
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleAll = () =>
    setSelected(prev => prev.length === filteredUsers.length ? [] : filteredUsers.map(u => u.id));

  // ── Roles: acciones ──────────────────────────────────────────────────────
  const openCreateRole = () => {
    setEditingRole(null);
    setRoleForm(initRoleForm());
    setRolePerms(initPerms(permCatalog.ids));
    setShowRoleModal(true);
  };

  const openEditRole = (r) => {
    setEditingRole(r);
    setRoleForm({ name: r.name, desc: r.desc });
    setRolePerms(permsToMatrix(r.perms, permCatalog.ids));
    setShowRoleModal(true);
  };

  const saveRole = async () => {
    if (!roleForm.name.trim()) return;
    const payload = {
      name: roleForm.name,
      description: roleForm.desc,
      // Se normaliza antes de persistir: un rol con «crear» pero sin «ver»
      // no se puede cumplir y solo confunde a quien lo lea después.
      permissions: matrixToPerms(normalizarMatriz(rolePerms, permCatalog.ids), permCatalog.ids),
    };
    try {
      if (editingRole) await updateRole(editingRole.id, payload);
      else await createRole(payload);
      await reloadRoles();
      pushToast(editingRole ? t('users.rolActualizado', 'Rol actualizado') : t('users.rolCreado', 'Rol creado'), 'success');
      setShowRoleModal(false);
    } catch (err) {
      pushToast(t('users.noSePudoGuardarElRol', 'No se pudo guardar el rol:') + ' ' + err.message, 'danger');
    }
  };

  // Los usuarios que dejan los filtros.
  const estadoUsuario = (s) => (s === 'active' ? t('common.active', 'Activo') : t('common.inactive', 'Inactivo'));
  const bloques = () => [{
    titulo: t('users.tabs.users', 'Usuarios'),
    cabeceras: [t('common.name', 'Nombre'), t('common.email', 'Correo electrónico'), t('common.phone', 'Teléfono'), t('users.role', 'Rol'),
      t('common.branch', 'Sucursal'), t('users.lastAccess', 'Último acceso'), t('common.status', 'Estado')],
    filas: filteredUsers.map((u) => [u.name, u.email, u.phone, u.role, u.branch, u.online ? t('users.enLinea', 'En línea') : u.last, estadoUsuario(u.status)]),
  }];
  const filtrosUsuarios = [
    [t('users.role', 'Rol'), filterRole || t('common.all', 'Todos')],
    [t('common.branch', 'Sucursal'), filterBranch || t('common.allFem', 'Todas')],
    [t('common.status', 'Estado'), filterStatus ? estadoUsuario(filterStatus) : t('common.all', 'Todos')],
    filtroBusqueda(search),
  ];

  // Para el recorrido guiado: por dónde va y qué puede hacer por la persona.
  const creandoUsuario = showUserModal && !editingUser;
  useTourScreen({
    busy: Boolean(showUserModal || showRoleModal || passwordFor || selected.length),
    pestanaUsuarios: tab,
    creandoUsuario,
    conPersona: Boolean(creandoUsuario && userForm.branch && !['name', 'email', 'role'].some((k) => validateUserForm()[k])),
    conClave: claveValida(userForm.password),
    verPestanaUsuarios: setTab,
    nuevoUsuario: openCreateUser,
    cerrarUsuario: () => setShowUserModal(false),
    // Lo que ya escribió bien se queda; el correo a medias se cambia.
    ponerPersona: ({ name, email }) => setUserForm((f) => ({
      ...f,
      name: f.name.trim() ? f.name : name,
      email: validateUserForm().email ? email : f.email,
      role: f.role || roles.find((r) => !r.perms.includes('*'))?.name || '',
      branch: f.branch || branchesData[0]?.name || '',
    })),
    ponerClave: () => setUF('password', `practica-${Math.floor(1000 + Math.random() * 9000)}`),
    guardarUsuario: saveUser,
    verRol: (nombre) => setSelectedRole((r) => roles.find((x) => x.name === nombre) ?? r),
  });

  const matrixForRole = selectedRole ? permsToMatrix(selectedRole.perms, permCatalog.ids) : initPerms(permCatalog.ids);

  return (
    <div className="page">
      {/* Cabecera */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('users.title', 'Usuarios & Roles')}</h1>
          <div className="page-subtitle">{t('users.subtitle', 'Gestión de accesos · Roles y permisos del sistema')}</div>
        </div>
        <div className="page-head-actions">
          {tab === 'usuarios' && (
            <>
              <ExportMenu nombre={`usuarios-${hoyISO()}`} titulo={t('users.tabs.users', 'Usuarios')} filtros={filtrosUsuarios}
                bloques={bloques} pushToast={pushToast} />
              <Button icon="plus" variant="accent" onClick={openCreateUser} data-tour="usr-new">{t('users.newUser', 'Nuevo usuario')}
              </Button>
            </>
          )}
          {tab === 'roles' && (
            <Button icon="plus" variant="accent" onClick={openCreateRole}>{t('users.newRole', 'Nuevo rol')}
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'usuarios' ? 'active' : ''}`} onClick={() => setTab('usuarios')}>
          {t('users.tabs.users', 'Usuarios')} <span className="count">{users.length}</span>
        </div>
        <div className={`tab ${tab === 'roles' ? 'active' : ''}`} data-tour="usr-roles-tab" onClick={() => setTab('roles')}>
          {t('users.tabs.roles', 'Roles & permisos')} <span className="count">{roles.length}</span>
        </div>
        <SlideIndicator />
      </div>

      {/* ── TAB: USUARIOS ─────────────────────────────────────────────────── */}
      {tab === 'usuarios' && (
        <>
          {/* Stats: la misma tarjeta de indicador del resto de módulos */}
          <div className="stat-grid" style={{ marginBottom: 16 }}>
            <StatCard icon="users" label={t('users.stats.total', 'Total usuarios')} value={stats.total} />
            <StatCard icon="check" label={t('users.stats.active', 'Activos')} value={stats.active} valueColor="var(--success)" />
            <StatCard icon="lock" label={t('users.stats.inactive', 'Inactivos')} value={stats.inactive} valueColor="var(--muted)" />
            <StatCard icon="online" label={t('users.stats.online', 'En línea ahora')} value={stats.online} valueColor="var(--accent)" />
          </div>

          {/* Filtros */}
          <div className="filterbar">
            <div className="filterbar-search">
              <Icon name="search" size={12} />
              <input
                className="input"
                placeholder={t('users.searchPlaceholder', 'Buscar usuario o rol…')}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Autocomplete value={filterRole} onChange={(id) => setFilterRole(id == null ? '' : String(id))}
              options={roleList.map((r) => ({ id: r, name: r }))}
              placeholder={t('users.allRoles', 'Todos los roles')}
              emptyText={t('users.noRoles', 'Sin roles')}
              aria-label={t('users.role', 'Rol')} />
            <Autocomplete value={filterBranch} onChange={(id) => setFilterBranch(id == null ? '' : String(id))}
              options={branchList.map((b) => ({ id: b, name: b }))}
              placeholder={t('users.allBranches', 'Todas las sucursales')}
              emptyText={t('common.noBranches', 'Sin sucursales')}
              aria-label={t('common.branch', 'Sucursal')} />
            <Autocomplete value={filterStatus}
              onChange={(id) => setFilterStatus(id == null ? '' : String(id))}
              options={[{ id: 'active', name: t('users.activeOnly', 'Activos') }, { id: 'inactive', name: t('users.inactiveOnly', 'Inactivos') }]}
              placeholder={t('users.allStatuses', 'Todos los estados')}
              emptyText={t('common.noResults', 'Sin coincidencias')}
              aria-label={t('common.status', 'Estado')} />
            <div className="grow"></div>
            <span className="muted mono" style={{ fontSize: 11 }}>{filteredUsers.length} {t('users.results', 'resultados')}</span>
            {(search || filterRole || filterBranch || filterStatus) && (
              <Button icon="x" size="sm" onClick={() => { setSearch(''); setFilterRole(''); setFilterBranch(''); setFilterStatus(''); }}>{t('users.clearFilters', 'Limpiar')}
              </Button>
            )}
          </div>

          {/* Bulk actions */}
          {selected.length > 0 && (
            <div className="tbl-toolbar" style={{ borderRadius: 'var(--shape-md)', border: '1px solid var(--md-sys-color-outline-variant)', background: 'var(--md-sys-color-secondary-container)' }}>
              <span className="label-large" style={{ color: 'var(--md-sys-color-on-secondary-container)' }}>
                {t('users.selectedCount', '{{count}} seleccionados', { count: selected.length })}
              </span>
              <Button variant="ghost" onClick={() => setSelected([])}>{t('users.deselect', 'Deseleccionar')}</Button>
              <Button icon="trash" variant="ghost" style={{ marginLeft: 'auto', color: 'var(--md-sys-color-error)' }}
                disabled={desactivando} onClick={desactivarMarcados}>{t('users.deactivateSelected', 'Desactivar seleccionados')}
              </Button>
            </div>
          )}
          <div data-tour="usr-list">
          <DataTable
            rowKey={(u) => u.id}
            rows={filteredUsers}
            selectable
            selected={selected}
            onSelectedChange={setSelected}
            density="compact"
            pageSize={15}
            onRefresh={reloadUsers}
            emptyIcon="users"
            empty={t('users.noMatch', 'Sin usuarios que coincidan con los filtros')}
            columns={[
              { key: 'name', header: t('common.user', 'Usuario'), sortable: true, card: 'title', render: (u) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="avatar" style={{ width: 32, height: 32, fontSize: 12, background: u.status === 'active' ? 'var(--md-sys-color-primary-container)' : 'var(--surface-3)', color: u.status === 'active' ? 'var(--md-sys-color-on-primary-container)' : 'var(--muted)' }}>
                    {userInitials(u.name)}
                  </div>
                  <div className="cell-stack">
                    <span className="nm">{u.name}</span>
                    <span className="sku">{u.email || t('users.noEmail', 'Sin correo')}</span>
                  </div>
                </div>
              ) },
              { key: 'role', header: t('users.role', 'Rol'), sortable: true, card: 'subtitle', render: (u) => <RolePill role={u.role} /> },
              { key: 'branch', header: t('common.branch', 'Sucursal'), sortable: true, hideOnTablet: true,
                render: (u) => u.branch || <span className="muted">—</span> },
              { key: 'last', header: t('users.lastAccess', 'Último acceso'), hideOnTablet: true, render: (u) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {u.online && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--success)', flexShrink: 0 }} />}
                  <span className="sku">{u.online ? t('users.enLinea', 'En línea') : u.last}</span>
                </div>
              ) },
              { key: 'status', header: t('common.status', 'Estado'), sortable: true, card: 'badge', render: (u) => u.status === 'active'
                ? <StatusBadge tone="success">{t('common.active', 'Activo')}</StatusBadge>
                : <StatusBadge>{t('common.inactive', 'Inactivo')}</StatusBadge> },
            ]}
            actions={(u) => (
              <>
                <button className="icon-btn" style={{ width: 32, height: 32 }} disabled={u.status !== 'active'}
                  title={t('users.resetPassword', 'Restablecer contraseña')}
                  aria-label={t('users.resetPassword', 'Restablecer contraseña')}
                  onClick={() => setPasswordFor(u)}><Icon name="lock" size={18} /></button>
                <button className="icon-btn" style={{ width: 32, height: 32 }} title={t('users.editUser', 'Editar usuario')} onClick={() => openEditUser(u)}><Icon name="edit" size={18} /></button>
                <button className="icon-btn" style={{ width: 32, height: 32 }} title={u.status === 'active' ? t('users.deactivateUser', 'Desactivar usuario') : t('users.activateUser', 'Activar usuario')} onClick={() => toggleUserStatus(u)}><Icon name={u.status === 'active' ? 'x' : 'check'} size={18} /></button>
              </>
            )}
          />
          </div>
        </>
      )}

      {passwordFor && <PasswordLinkDialog user={passwordFor} onClose={() => setPasswordFor(null)} pushToast={pushToast} />}

      {/* ── TAB: ROLES & PERMISOS ─────────────────────────────────────────── */}
      {tab === 'roles' && (
        <div className="grid-2" data-tour="usr-roles">
          {/* Lista de roles */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="card">
              <div className="card-head">
                <h3>{t('users.definedRoles', 'Roles definidos')}</h3>
                <Button icon="plus" variant="accent" size="sm" onClick={openCreateRole}>{t('users.newRole', 'Nuevo rol')}
                </Button>
              </div>
              <div className="card-body flush">
                <table className="mtable tbl-stack">
                  <thead>
                    <tr>
                      <th>{t('users.role', 'Rol')}</th>
                      <th>{t('common.description', 'Descripción')}</th>
                      <th className="num">{t('users.usersCount', 'Usuarios')}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {roles.map(r => (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedRole(r)}
                        style={{
                          cursor: 'pointer',
                          background: selectedRole?.id === r.id ? 'var(--accent-soft)' : undefined,
                        }}
                      >
                        <td>
                          <div className="row gap-8">
                            <Icon name="shield" size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                            <span style={{ fontWeight: 500 }}>{r.name}</span>
                            {r.assistant && (
                              <span className="badge-m3 info" title={t('users.assistantRoleHint', 'Lo que TINO puede hacer cuando atiende a clientes por WhatsApp o la web')}>
                                {t('users.assistantRole', 'TINO')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="muted">{r.desc}</td>
                        <td className="num"><span className="badge-m3">{users.filter((u) => u.role === r.name).length}</span></td>
                        <td>
                          <button
                            className="icon-btn"
                            title={t('users.editRole', 'Editar rol')}
                            onClick={e => { e.stopPropagation(); openEditRole(r); }}
                          >
                            <Icon name="edit" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Usuarios con el rol seleccionado */}
            {selectedRole && (
              <div className="card">
                <div className="card-head">
                  <h3>{t('users.usersWithRole', 'Usuarios con rol')} · {selectedRole.name}</h3>
                </div>
                <div className="card-body flush">
                  {users.filter(u => u.role === selectedRole.name).length === 0 ? (
                    <div className="empty" style={{ padding: 20 }}>{t('users.noAssignedUsers', 'Sin usuarios asignados')}</div>
                  ) : (
                    <table className="mtable tbl-stack">
                      <tbody>
                        {users.filter(u => u.role === selectedRole.name).map(u => (
                          <tr key={u.id}>
                            <td>
                              <div className="row gap-8">
                                <div className="avatar" style={{ width: 24, height: 24, fontSize: 11 }}>
                                  {userInitials(u.name)}
                                </div>
                                <span style={{ fontWeight: 500, fontSize: 12 }}>{u.name}</span>
                              </div>
                            </td>
                            <td className="muted">{u.branch}</td>
                            <td>
                              {u.status === 'active'
                                ? <StatusBadge tone="success">{t('common.active', 'Activo')}</StatusBadge>
                                : <StatusBadge>{t('common.inactive', 'Inactivo')}</StatusBadge>
                              }
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Matriz de permisos del rol seleccionado */}
          <div className="card" style={{ alignSelf: 'start' }}>
            <div className="card-head">
              <h3>
                {t('users.permissions', 'Permisos')} · {selectedRole?.name || '—'}
                {selectedRole?.perms.includes('*') && (
                  <span className="badge-m3 accent" style={{ marginLeft: 8 }}>{t('users.fullAccess', 'Acceso total')}</span>
                )}
              </h3>
            </div>
            {selectedRole ? (
              <div className="card-body">
                <PermissionMatrix matriz={matrixForRole} onChange={() => {}} readOnly sections={permCatalog.sections} />
              </div>
            ) : (
              <div className="empty card-body">{t('users.selectRoleToView', 'Selecciona un rol para ver sus permisos')}</div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: Crear / Editar Usuario ────────────────────────────────── */}
      {showUserModal && (
        <div className="modal-overlay" onClick={() => setShowUserModal(false)}>
          <div className="modal" style={{ width: 620 }} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editingUser ? `${t('common.edit', 'Editar')} · ${editingUser.name}` : t('users.newUser', 'Nuevo usuario')}</h3>
              <button className="icon-btn" onClick={() => setShowUserModal(false)}>
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field" data-tour="usr-name">
                  <label>{t('users.form.fullName', 'Nombre completo *')}</label>
                  <input
                    type="text"
                    placeholder={t('users.form.fullNamePlaceholder', 'Ej. María García')}
                    value={userForm.name}
                    onChange={e => setUF('name', e.target.value)}
                    autoFocus
                  />
                  {userErrors.name && <span className="login-error">{userErrors.name}</span>}
                </div>
                <div className="field">
                  <label>{t('users.emailRequired', 'Correo electrónico *')}</label>
                  <input
                    type="email"
                    placeholder={t('users.form.emailPlaceholder', 'usuario@empresa.com')}
                    autoComplete="off"
                    value={userForm.email}
                    onChange={e => setUF('email', e.target.value)}
                  />
                  {userErrors.email && <span className="login-error">{userErrors.email}</span>}
                </div>
                <div className="field">
                  <label>{t('users.roleRequired', 'Rol *')}</label>
                  <Autocomplete value={userForm.role} onChange={(id) => setUF('role', id == null ? '' : String(id))}
                    options={roles.map((r) => ({ id: r.name, name: r.name }))}
                    placeholder={t('users.form.selectRole', 'Seleccionar…')}
                    emptyText={t('users.noRoles', 'Sin roles')}
                    aria-label={t('users.role', 'Rol')} />
                  {userErrors.role && <span className="login-error">{userErrors.role}</span>}
                </div>
                <div className="field" data-tour="usr-branch">
                  <label>{t('common.branch', 'Sucursal')}</label>
                  <Autocomplete value={userForm.branch} onChange={(id) => setUF('branch', id == null ? '' : String(id))}
                    options={branchesData.map((b) => ({ id: b.name, name: b.name }))}
                    placeholder={t('users.form.noBranch', 'Sin sucursal fija')}
                    emptyText={t('common.noBranches', 'Sin sucursales')}
                    aria-label={t('common.branch', 'Sucursal')} />
                </div>
                <div className="field">
                  <label>{t('users.form.manager', 'Jefe directo')}</label>
                  <Autocomplete value={userForm.managerId} onChange={(id) => setUF('managerId', id == null ? '' : String(id))}
                    options={users.filter((u) => !editingUser || u.id !== editingUser.id).map((u) => ({ id: u.id, name: u.name }))}
                    placeholder={t('users.form.noManager', 'Sin jefe (raíz)')}
                    emptyText={t('users.noUsers', 'Sin usuarios')}
                    aria-label={t('users.manager', 'Jefe')} />
                </div>
                <div className="field" data-tour="usr-level">
                  <label>{t('users.form.authLevel', 'Nivel de autoridad')}</label>
                  <Autocomplete value={userForm.authLevelId} onChange={(id) => setUF('authLevelId', id == null ? '' : String(id))}
                    options={authLevels.map((l) => ({ id: l.id, name: l.name }))}
                    placeholder={t('users.form.noLevel', 'Operativo (no aprueba)')}
                    emptyText={t('users.noLevels', 'Sin niveles')}
                    aria-label={t('users.authLevel', 'Nivel de autorización')} />
                </div>
                {/* Solo tiene sentido para quien aprueba: a un operativo le
                    ocupaba media pantalla sin decidir nada. */}
                {userForm.authLevelId && (
                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label>{t('users.form.scope', 'Sucursales que cubre como aprobador')}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                    {branchesData.map(b => {
                      const on = userForm.branchIds.includes(b.id);
                      return (
                        <Button
                          key={b.id} type="button" size="sm"
                          variant={on ? 'accent' : 'outlined'}
                          icon={on ? 'check' : undefined}
                          onClick={() => setUF('branchIds', on
                            ? userForm.branchIds.filter(x => x !== b.id)
                            : [...userForm.branchIds, b.id])}
                        >{b.name}</Button>
                      );
                    })}
                  </div>
                  <span className="cfg-hint">
                    {t('users.form.scopeHint', 'Sin sucursales marcadas no podrá autorizar nada.')}
                  </span>
                </div>
                )}
                <div className="field">
                  <label>{t('users.form.phone', 'Teléfono (WhatsApp)')}</label>
                  <input type="tel" inputMode="tel" value={userForm.phone}
                    placeholder={t('users.form.phonePlaceholder', '5555 1234')}
                    aria-label={t('users.form.phone', 'Teléfono (WhatsApp)')}
                    onChange={e => setUF('phone', e.target.value)} />
                  {userErrors.phone && <span className="login-error">{userErrors.phone}</span>}
                </div>
                <div className="field users-wa">
                  <Switch checked={userForm.whatsappStaff} onChange={(v) => setUF('whatsappStaff', v)}>
                    {t('users.form.whatsappStaff', 'Atenderme por WhatsApp')}
                  </Switch>
                  <Switch checked={userForm.whatsappAlerts} onChange={(v) => setUF('whatsappAlerts', v)}>
                    {t('users.form.whatsappAlerts', 'Recibir avisos de inventario por WhatsApp')}
                  </Switch>
                </div>
                <span className="cfg-hint" style={{ gridColumn: '1 / -1' }}>
                  {t('users.form.whatsappHint', 'Si escribe al WhatsApp de la empresa, TINO lo reconoce por este número y lo atiende con sus propios permisos (si la empresa tiene un agente del personal). Los avisos de inventario salen según Configuración → Inventario.')}
                </span>
                {!editingUser && (
                  <div className="field" style={{ gridColumn: '1 / -1' }} data-tour="usr-password">
                    <label>{t('users.form.tempPassword', 'Contraseña temporal *')}</label>
                    <input
                      type="password"
                      placeholder={t('users.form.passwordRule', 'Mínimo 8 caracteres, con letras y números')}
                      autoComplete="new-password"
                      value={userForm.password}
                      onChange={e => setUF('password', e.target.value)}
                    />
                    {userErrors.password && <span className="login-error">{userErrors.password}</span>}
                  </div>
                )}
              </div>
              {userForm.role && (
                <div style={{
                  marginTop: 14, padding: '10px 14px',
                  background: 'var(--surface-2)', borderRadius: 'var(--r-md)',
                  border: '1px solid var(--border)',
                  display: 'flex', alignItems: 'center', gap: 10,
                }}>
                  <Icon name="shield" size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 500 }}>{userForm.role}</div>
                    <div className="muted" style={{ fontSize: 11 }}>
                      {roles.find(r => r.name === userForm.role)?.desc || ''}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <Button onClick={() => setShowUserModal(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" onClick={saveUser} data-tour="usr-save">{editingUser ? t('users.saveChanges', 'Guardar cambios') : t('users.createUser', 'Crear usuario')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Crear / Editar Rol ─────────────────────────────────────── */}
      {showRoleModal && (
        <div className="modal-overlay" onClick={() => setShowRoleModal(false)}>
          <div className="modal" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{editingRole ? `${t('users.editRole', 'Editar rol')} · ${editingRole.name}` : t('users.newRole', 'Nuevo rol')}</h3>
              <button className="icon-btn" onClick={() => setShowRoleModal(false)}>
                <Icon name="x" />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div className="field">
                  <label>{t('users.form.roleName', 'Nombre del rol *')}</label>
                  <input
                    type="text"
                    value={roleForm.name}
                    onChange={e => setRoleForm(f => ({ ...f, name: e.target.value }))}
                    placeholder={t('users.form.roleNamePlaceholder', 'Ej. Supervisor de ventas')}
                    autoFocus
                  />
                </div>
                <div className="field">
                  <label>{t('common.description', 'Descripción')}</label>
                  <input
                    type="text"
                    value={roleForm.desc}
                    onChange={e => setRoleForm(f => ({ ...f, desc: e.target.value }))}
                    placeholder={t('users.form.roleDescPlaceholder', 'Resumen de responsabilidades')}
                  />
                </div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10, fontFamily: 'var(--font-mono)' }}>
                {t('users.permissionsMatrix', 'Matriz de permisos')}
              </div>
              <PermissionMatrix matriz={rolePerms} onChange={setRolePerms} sections={permCatalog.sections} />
            </div>
            <div className="modal-foot">
              <Button onClick={() => setShowRoleModal(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" disabled={!roleForm.name.trim()} onClick={saveRole}>{editingRole ? t('users.saveChanges', 'Guardar cambios') : t('users.createRole', 'Crear rol')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RolePill({ role }) {
  const map = {
    'Administrador': 'danger',
    'Encargado':     'warning',
    'Cajero':        'accent',
    'Inventario':    'info',
    'Contador':      '',
  };
  if (!role) return <span className="muted">—</span>;
  const cls = map[role] || '';
  return <span className={`badge-m3 ${cls}`}>{role}</span>;
}
