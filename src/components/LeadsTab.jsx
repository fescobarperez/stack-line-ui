// LeadsTab — los prospectos que captan TINO, WhatsApp y el formulario web.
//
// Se guardaban y se avisaba por correo, pero ninguna pantalla los mostraba: si
// el correo no llegaba, el prospecto se perdía. Aquí se les da seguimiento y se
// convierten en cliente.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DataTable from './DataTable.jsx';
import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';
import { setLeadStatus } from '../api/leads.js';
import { enlaceWhatsApp } from '../lib/clients.js';
import { fechaHoraISO } from '../lib/fechas.js';
import { useTourScreen } from '../tours/TourContext.js';

const CLASE = { nuevo: 'info', contactado: 'warning', convertido: 'success', descartado: 'neutral' };
const ABIERTOS = ['nuevo', 'contactado'];

const estados = (t) => ({
  nuevo: t('leads.status.new', 'Nuevo'),
  contactado: t('leads.status.contacted', 'Contactado'),
  convertido: t('leads.status.converted', 'Convertido'),
  descartado: t('leads.status.discarded', 'Descartado'),
});
const origenes = (t) => ({
  tino_web: t('leads.source.tinoWeb', 'TINO en la web'),
  tino_whatsapp: t('leads.source.tinoWhatsapp', 'TINO en WhatsApp'),
  web_form: t('leads.source.webForm', 'Formulario web'),
  manual: t('leads.source.manual', 'Manual'),
});
const cuando = (l) => fechaHoraISO(l.createdAt).slice(0, 16);

export const prospectosAbiertos = (leads) => leads.filter((l) => ABIERTOS.includes(l.status));

/**
 * @param leads     todos los prospectos de la empresa
 * @param onConvert abre la ficha de cliente nuevo con los datos del prospecto
 * @param onOpenClient abre el cliente en que se convirtió
 */
export default function LeadsTab({ leads, loading, error, reload, onConvert, onOpenClient, pushToast }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [estado, setEstado] = useState('abiertos');
  const [abiertoId, setAbiertoId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const ESTADO = estados(t);
  const ORIGEN = origenes(t);

  const filas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (estado === 'abiertos' ? !ABIERTOS.includes(l.status) : estado !== 'todos' && l.status !== estado) return false;
      return !q || [l.name, l.companyName, l.phone, l.email, l.interest, l.message]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [leads, estado, search]);

  const abierto = leads.find((l) => l.id === abiertoId) || null;

  const convertir = (lead) => { setAbiertoId(null); onConvert(lead); };

  useTourScreen({
    viendoProspecto: Boolean(abierto),
    abrirProspecto: () => setAbiertoId(filas[0]?.id ?? null),
    cerrarProspecto: () => setAbiertoId(null),
    convertirProspecto: () => { if (abierto) convertir(abierto); },
  });

  const cambiar = async (lead, status) => {
    setGuardando(true);
    try {
      await setLeadStatus(lead.id, status);
      await reload();
      pushToast?.(t('leads.updated', '{{name}}: {{status}}', { name: lead.name, status: ESTADO[status] }), 'success');
    } catch (err) {
      pushToast?.(t('leads.updateFailed', 'No se pudo cambiar el estado: ') + err.message, 'danger');
    } finally { setGuardando(false); }
  };

  return (
    <>
      <div className="toolbar">
        <div className="search-wrap filterbar-grow">
          <Icon name="search" className="icon" size={13} />
          <input className="search-input" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder={t('leads.search', 'Buscar por nombre, empresa, teléfono o mensaje…')} />
        </div>
        <Autocomplete value={estado} onChange={(id) => setEstado(id ? String(id) : 'todos')}
          options={[
            { id: 'abiertos', name: t('leads.open', 'Por atender') },
            { id: 'todos', name: t('leads.all', 'Todos') },
            ...Object.entries(ESTADO).map(([id, name]) => ({ id, name })),
          ]}
          allowClear={false} emptyText={t('common.noMatches', 'Sin coincidencias')}
          aria-label={t('common.status', 'Estado')} />
        <span className="muted body-small">{t('common.results', '{{count}} resultados', { count: filas.length })}</span>
      </div>

      {error && (
        <div className="alert" role="alert" style={{ marginBottom: 12 }}>
          <Icon name="alert" size={16} /> {t('leads.loadFailed', 'No se pudieron cargar los prospectos: ')}{error.message}
        </div>
      )}

      <div className="table-wrap">
        <DataTable data-tour="cli-leads"
          columns={[
            { key: 'name', header: t('leads.name', 'Prospecto'), sortable: true, card: 'title',
              render: (l) => (
                <div className="cell-stack">
                  <span className="nm">{l.name}</span>
                  {l.companyName && <span className="sku">{l.companyName}</span>}
                </div>
              ) },
            { key: 'phone', header: t('clients.contacto', 'Contacto'), card: 'subtitle',
              render: (l) => <span className="muted">{l.phone || l.email || '—'}</span> },
            { key: 'interest', header: t('leads.interest', 'Interés'), sortable: true, hideOnTablet: true,
              render: (l) => (
                <>
                  {l.interest || '—'}
                  {l.wantsDemo && <span className="badge-m3 primary" style={{ marginLeft: 6 }}>{t('leads.demo', 'Pide demo')}</span>}
                </>
              ) },
            { key: 'source', header: t('leads.origin', 'Origen'), sortable: true, hideOnTablet: true,
              render: (l) => <span className="muted">{ORIGEN[l.source] || l.source}</span> },
            { key: 'createdAt', header: t('common.date', 'Fecha'), mono: true, sortable: true, render: cuando },
            { key: 'status', header: t('common.status', 'Estado'), sortable: true, card: 'badge',
              render: (l) => <StatusBadge tone={CLASE[l.status] || 'neutral'}>{ESTADO[l.status] || l.status}</StatusBadge> },
          ]}
          rows={filas}
          rowKey={(l) => l.id}
          pageSize={15}
          loading={loading && leads.length === 0}
          onRowClick={(l) => setAbiertoId(l.id)}
          onRefresh={reload}
          empty={leads.length === 0
            ? t('leads.none', 'Aún no hay prospectos. Aparecen aquí cuando alguien deja sus datos con TINO, por WhatsApp o en el formulario de la web.')
            : t('leads.noneFiltered', 'Ningún prospecto con ese filtro')}
          emptyIcon="users"
        />
      </div>

      {abierto && (
        <div className="drawer-overlay" onClick={(e) => { if (e.target === e.currentTarget) setAbiertoId(null); }}>
          <div className="drawer">
            <div className="drawer-head">
              <div>
                <div className="drawer-title">{abierto.name}</div>
                <StatusBadge tone={CLASE[abierto.status] || 'neutral'}>{ESTADO[abierto.status] || abierto.status}</StatusBadge>
              </div>
              <button type="button" className="icon-btn" onClick={() => setAbiertoId(null)} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
            </div>
            <div className="drawer-body" style={{ overflowY: 'auto' }}>
              <div className="detail-grid">
                {[
                  [t('leads.company', 'Empresa'), abierto.companyName],
                  [t('clients.drawer.labels.phone', 'Teléfono'), abierto.phone && (
                    enlaceWhatsApp(abierto.phone)
                      ? <a className="lead-link" href={enlaceWhatsApp(abierto.phone)} target="_blank" rel="noreferrer">{abierto.phone} · WhatsApp</a>
                      : abierto.phone)],
                  [t('clients.drawer.labels.email', 'Correo'), abierto.email && <a className="lead-link" href={`mailto:${abierto.email}`}>{abierto.email}</a>],
                  [t('leads.interest', 'Interés'), abierto.interest],
                  [t('leads.demo', 'Pide demo'), abierto.wantsDemo && t('common.yes', 'Sí')],
                  [t('leads.origin', 'Origen'), ORIGEN[abierto.source] || abierto.source],
                  [t('leads.received', 'Recibido'), cuando(abierto)],
                  [t('leads.client', 'Cliente'), abierto.clientId && (
                    <Button variant="ghost" size="sm" onClick={() => onOpenClient(abierto.clientId)}>{abierto.clientName}</Button>)],
                ].filter(([, v]) => v).map(([label, v]) => (
                  <div className="detail-row" key={label}><span className="detail-label">{label}</span><span>{v}</span></div>
                ))}
              </div>
              {abierto.message && (
                <>
                  <div className="detail-label" style={{ margin: '16px 0 6px' }}>{t('leads.message', 'Mensaje')}</div>
                  <div className="body-medium" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{abierto.message}</div>
                </>
              )}
            </div>
            <div className="drawer-foot">
              {abierto.status === 'nuevo' && (
                <Button icon="check" disabled={guardando} onClick={() => cambiar(abierto, 'contactado')}>{t('leads.markContacted', 'Ya lo contacté')}</Button>
              )}
              {ABIERTOS.includes(abierto.status) && (
                <Button disabled={guardando} onClick={() => cambiar(abierto, 'descartado')}>{t('leads.discard', 'Descartar')}</Button>
              )}
              {abierto.status === 'descartado' && (
                <Button disabled={guardando} onClick={() => cambiar(abierto, 'nuevo')}>{t('leads.reopen', 'Volver a abrir')}</Button>
              )}
              {!abierto.clientId && (
                <Button icon="user" variant="accent" onClick={() => convertir(abierto)} data-tour="cli-convert">{t('leads.convert', 'Convertir en cliente')}</Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
