// Stackline — Panel lateral de notificaciones
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import { getNotifications } from '../api/notifications.js';
import { cuandoFue, podarLeidos, recienLlegados, textoAviso, tipoDe, visibleNotifications } from '../lib/notifications.js';
import { useTranslation } from 'react-i18next';

const READ_KEY = 'maya_notif_read';
const CADA_MS = 60_000;
const ALERTA_MS = 6_000;
const SALIDA_MS = 200;

const loadRead = () => { try { return JSON.parse(localStorage.getItem(READ_KEY)) || {}; } catch { return {}; } };

// Notificaciones derivadas del backend (alertas en tiempo real). El estado leído/no
// leído se guarda en localStorage (el endpoint no persiste). `canOpen` es la
// regla del menú: solo quedan los avisos de pantallas que el usuario puede abrir.
//
// Se piden como los contadores del menú: al entrar, al cambiar de pantalla y
// cada minuto. Si una consulta falla se conservan los que había.
//
// `arrived` son los que llegaron desde la consulta anterior, para la alerta. Lo
// que ya estaba al entrar no cuenta: para eso está el número de la campana.
export function useNotifications(canOpen, route) {
  const [todos, setItems] = useState([]);
  const items = visibleNotifications(todos, canOpen);
  const [read, setRead] = useState(loadRead);
  const [llegados, setLlegados] = useState([]);
  const vivo = useRef(true);
  const turno = useRef(0);
  const previos = useRef(null);

  const reload = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const rows = await getNotifications();
      // Una respuesta lenta no debe pisar a otra más reciente.
      if (!vivo.current || mio !== turno.current) return;
      const lista = Array.isArray(rows) ? rows : (rows?.content ?? []);
      const nuevos = previos.current ? recienLlegados(previos.current, lista).map((n) => n.id) : [];
      if (nuevos.length) setLlegados((l) => [...l, ...nuevos]);
      previos.current = lista;
      setItems(lista);
    } catch {
      // se quedan los últimos
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    const id = setInterval(reload, CADA_MS);
    return () => { vivo.current = false; clearInterval(id); };
  }, [reload]);

  useEffect(() => { reload(); }, [route, reload]);

  const notifications = items.map(n => ({ ...n, readAt: read[n.id] || n.readAt || null }));
  const unreadCount = notifications.filter(n => !n.readAt).length;

  const persist = (todosLeidos) => {
    const next = podarLeidos(todosLeidos, todos.map((n) => n.id));
    setRead(next);
    try { localStorage.setItem(READ_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const markRead = (id) => persist({ ...read, [id]: new Date().toISOString() });
  const markAllRead = () => {
    const next = { ...read };
    items.forEach(n => { if (!next[n.id]) next[n.id] = new Date().toISOString(); });
    persist(next);
  };

  const arrived = notifications.filter((n) => !n.readAt && llegados.includes(n.id));
  const clearArrived = useCallback(() => setLlegados([]), []);

  return { notifications, unreadCount, markRead, markAllRead, arrived, clearArrived };
}

/** Tarjeta junto a la campana. Se va sola, salvo que la estén mirando o la pestaña esté de fondo. */
function AlertaNueva({ avisos, idioma, onOpen, onClose }) {
  const { t } = useTranslation();
  const [pausa, setPausa] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const cuantos = avisos.length;

  useEffect(() => {
    if (pausa || saliendo) return undefined;
    let id;
    const contar = () => {
      clearTimeout(id);
      if (!document.hidden) id = setTimeout(() => setSaliendo(true), ALERTA_MS);
    };
    contar();
    document.addEventListener('visibilitychange', contar);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', contar); };
  }, [cuantos, pausa, saliendo]);

  useEffect(() => {
    if (!saliendo) return undefined;
    const id = setTimeout(onClose, SALIDA_MS);
    return () => clearTimeout(id);
  }, [saliendo, onClose]);

  const primero = textoAviso(avisos[0], t, idioma);
  const tipo = tipoDe(avisos[0]);
  const texto = cuantos === 1 ? primero
    : { title: t('notifications.arrived', '{{count}} avisos nuevos', { count: cuantos }), body: primero.title };

  return (
    <div
      className={`notif-alert${saliendo ? ' out' : ''}`}
      onMouseEnter={() => setPausa(true)}
      onMouseLeave={() => setPausa(false)}
      onFocus={() => setPausa(true)}
      onBlur={() => setPausa(false)}
    >
      <button type="button" className="notif-alert-main" onClick={onOpen}>
        <span className="notif-alert-ico" style={{ '--tono': `var(--${cuantos === 1 ? tipo.tone : 'info'})` }}>
          <Icon name={cuantos === 1 ? tipo.icon : 'bell'} size={16} />
        </span>
        <span className="notif-alert-text">
          <span className="notif-alert-title">{texto.title}</span>
          {texto.body && <span className="notif-alert-body">{texto.body}</span>}
        </span>
      </button>
      <button type="button" className="icon-btn sm" aria-label={t('common.close', 'Cerrar')} onClick={onClose}>
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

export function NotificationsPanel({ notifications, unreadCount, onMarkRead, onMarkAllRead, arrived = [], onClearArrived }) {
  const { t, i18n } = useTranslation();
  const idioma = i18n.language?.startsWith('en') ? 'en' : 'es';
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Con la lista abierta ya los está viendo.
  useEffect(() => { if (open && arrived.length) onClearArrived?.(); }, [open, arrived.length, onClearArrived]);

  const abrir = (n) => { onMarkRead(n.id); navigate('/' + n.route); setOpen(false); };

  const filtered = filter === 'unread'
    ? notifications.filter(n => !n.readAt)
    : notifications;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        className="icon-btn"
        title={t('notifications.notificaciones', 'Notificaciones')}
        onClick={() => setOpen(o => !o)}
        style={{ position: 'relative' }}
      >
        <Icon name="bell" size={24} />
        {unreadCount > 0 && (
          <span className="icon-btn-badge">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Siempre montado: un lector de pantalla solo anuncia lo que entra en una región que ya existía. */}
      <div role="status">
        {!open && arrived.length > 0 && (
          <AlertaNueva
            avisos={arrived}
            idioma={idioma}
            onOpen={() => { if (arrived.length === 1) abrir(arrived[0]); else setOpen(true); onClearArrived?.(); }}
            onClose={onClearArrived}
          />
        )}
      </div>

      {open && (
        <div className="notif-panel">
          {/* Cabecera */}
          <div style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
            <div style={{ fontWeight: 500, fontSize: 14 }}>
              {t('notifications.notificaciones', 'Notificaciones')} {unreadCount > 0 && <span className="badge-m3 danger" style={{ marginLeft: 6 }}>{unreadCount}</span>}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {unreadCount > 0 && (
                <Button size="sm" onClick={onMarkAllRead}>
                  {t('notifications.marcarTodasLeidas', 'Marcar todas leídas')}
                </Button>
              )}
            </div>
          </div>

          {/* Filtros */}
          <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, flexShrink: 0 }}>
            {['all', 'unread'].map(f => (
              <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? t('common.allFem', 'Todas') : t('notifications.noLeidas', 'No leídas ({{unreadCount}})', { unreadCount })}
              </button>
            ))}
          </div>

          {/* Lista */}
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {filtered.length === 0 ? (
              <div className="empty" style={{ padding: '32px 16px' }}>
                <Icon name="check" size={20} style={{ opacity: 0.3, marginBottom: 8 }} />
                <div>{t('notifications.sinNotificaciones', 'Sin notificaciones')} {filter === 'unread' ? t('notifications.pendientes', 'pendientes') : ''}</div>
              </div>
            ) : filtered.map(n => {
              const tipo = tipoDe(n);
              const { title, body } = textoAviso(n, t, idioma);
              const cuando = cuandoFue(n.createdAt, t, idioma);
              return (
              <div
                key={n.id}
                onClick={() => abrir(n)}
                style={{
                  padding: '12px 16px',
                  borderBottom: '1px solid var(--border)',
                  cursor: 'pointer',
                  background: n.readAt ? 'transparent' : 'rgba(var(--accent-rgb,20,184,166),.04)',
                  display: 'flex', gap: 12, alignItems: 'flex-start',
                  transition: 'background .15s',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg)'}
                onMouseLeave={e => e.currentTarget.style.background = n.readAt ? 'transparent' : 'rgba(var(--accent-rgb,20,184,166),.04)'}
              >
                <div style={{
                  width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                  background: `color-mix(in oklab, var(--${tipo.tone}) 12%, transparent)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  marginTop: 2,
                }}>
                  <Icon name={tipo.icon} size={14} style={{ color: `var(--${tipo.tone})` }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ fontWeight: n.readAt ? 400 : 600, fontSize: 14, lineHeight: 1.3 }}>{title}</div>
                    {!n.readAt && <div style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0, marginTop: 4 }} />}
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.3 }}>{body}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <span className={`badge-m3 ${tipo.tone}`}>{t(...tipo.area)}</span>
                    {cuando && <span className="muted" style={{ fontSize: 11 }}>{cuando}</span>}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
