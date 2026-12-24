// Stackline — Asistente comercial de IA (diseño B · chat + panel).
//
// Widget flotante abajo a la derecha, sobre cualquier pantalla del ERP. No
// decide nada de negocio: pinta los eventos del agente y le manda acciones.
// Abierto/cerrado y la conversación sobreviven a la navegación entre módulos.
//
// No es modal: no atrapa el foco del resto del ERP. Esc lo colapsa.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import TinoCharacter from './TinoCharacter.jsx';
import SlideIndicator from '../components/SlideIndicator.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import ChatColumn from './ChatColumn.jsx';
import WorkPanel from './WorkPanel.jsx';
import { vistaPanel } from './agentReducer.js';
import { tipoArrastre } from './adjuntos.js';
import { useAgentConversation } from './useAgentConversation.js';
import { useDraggableLauncher } from './useDraggableLauncher.js';

const CLAVE_ABIERTO = 'maya_assistant_open';
const CLAVE_PANEL = 'maya_assistant_panel';

function leerBandera(clave) {
  try { return sessionStorage.getItem(clave) === '1'; } catch { return false; }
}

function guardarBandera(clave, valor) {
  try { sessionStorage.setItem(clave, valor ? '1' : '0'); } catch { /* sin almacenamiento */ }
}

/**
 * @param {object}   props
 * @param {object}   [props.cliente]        cliente del agente; inyectable en tests
 * @param {Function} [props.pushToast]      avisos del ERP (errores del dictado)
 * @param {Function} [props.cargarAjustes]  lee company_settings; inyectable en tests
 * @param {Function} [props.subirImagen]    sube un adjunto al ERP; inyectable en tests
 * @param {Function} [props.prepararArchivo] reduce la imagen; inyectable en tests
 */
/** El chat ya atendió el arrastre (lo adjunta); en el resto del widget no se suelta nada. */
function sinSoltarFueraDelChat(e) {
  if (e.isDefaultPrevented() || !tipoArrastre(e.dataTransfer)) return;
  e.preventDefault();
  if (e.type === 'dragover') e.dataTransfer.dropEffect = 'none';
}

export default function AssistantWidget({ cliente, pushToast, cargarAjustes, subirImagen, prepararArchivo }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const conversacion = useAgentConversation(cliente ? { cliente } : undefined);
  const [abierto, setAbierto] = useState(() => leerBandera(CLAVE_ABIERTO));
  const [panelVisible, setPanelVisible] = useState(() => leerBandera(CLAVE_PANEL));
  // Tino saluda cuando el puntero o el foco llegan al lanzador.
  const [saluda, setSaluda] = useState(false);
  const lanzador = useRef(null);
  const widget = useRef(null);
  const recienAbierto = useRef(false);
  const arrastre = useDraggableLauncher();
  // Teléfono: no caben chat y panel lado a lado; se ve uno y se cambia con pestañas.
  const [vistaMovil, setVistaMovil] = useState('chat');

  useEffect(() => guardarBandera(CLAVE_ABIERTO, abierto), [abierto]);
  useEffect(() => guardarBandera(CLAVE_PANEL, panelVisible), [panelVisible]);

  // El panel se abre solo cuando llega la primera tarjeta que lo alimenta, o
  // cuando cambia de contenido (de productos a cotización). Después el
  // usuario lo puede ocultar.
  const vista = vistaPanel(conversacion.state.panel);
  const vistaAnterior = useRef(vista);
  useEffect(() => {
    if (vista !== vistaAnterior.current && vista !== 'vacio') { setPanelVisible(true); setVistaMovil('panel'); }
    if (vista === 'vacio') { setPanelVisible(false); setVistaMovil('chat'); }
    vistaAnterior.current = vista;
  }, [vista]);

  // Al abrir, el foco va al campo de texto; al colapsar, vuelve al lanzador.
  useEffect(() => {
    if (!recienAbierto.current) return;
    recienAbierto.current = false;
    if (abierto) widget.current?.querySelector('textarea')?.focus();
    else lanzador.current?.focus();
  }, [abierto]);

  // Clic fuera del widget: se cierra. Sin mover el foco, porque el usuario
  // acaba de ponerlo en otra parte del ERP. No cuentan el lanzador (tiene su
  // propio toggle) ni un diálogo modal abierto encima, como la confirmación
  // de "nueva conversación".
  useEffect(() => {
    if (!abierto) return undefined;
    const alPresionar = (e) => {
      const destino = e.target;
      if (widget.current?.contains(destino) || lanzador.current?.contains(destino)) return;
      if (destino instanceof Element && destino.closest('.confirm-overlay, [aria-modal="true"]')) return;
      setAbierto(false);
    };
    document.addEventListener('pointerdown', alPresionar);
    return () => document.removeEventListener('pointerdown', alPresionar);
  }, [abierto]);

  const abrir = () => { recienAbierto.current = true; setAbierto(true); };
  const colapsar = () => { recienAbierto.current = true; setAbierto(false); };

  const nueva = async () => {
    if (conversacion.hayCompra) {
      const ok = await confirm({
        title: t('assistant.discardTitle', '¿Empezar una nueva conversación?'),
        message: t('assistant.discardPurchaseMessage', 'Hay una compra en revisión sin registrar. Si continúa, se pierde de esta conversación (la factura no se registra).'),
        confirmLabel: t('assistant.discardConfirm', 'Descartar y empezar'),
      });
      if (!ok) return;
    } else if (conversacion.hayBorrador) {
      const ok = await confirm({
        title: t('assistant.discardTitle', '¿Empezar una nueva conversación?'),
        message: t('assistant.discardMessage', 'Hay una cotización en prospecto sin enviar. Si continúa, se descarta de esta conversación.'),
        confirmLabel: t('assistant.discardConfirm', 'Descartar y empezar'),
      });
      if (!ok) return;
    } else if (conversacion.hayEnEspera) {
      const ok = await confirm({
        title: t('assistant.discardTitle', '¿Empezar una nueva conversación?'),
        message: t('assistant.discardAwaitingMessage', 'Hay operaciones esperando autorización y solo se registran desde esta conversación. Si ya no las necesita, cancele antes la solicitud en su tarjeta.'),
        confirmLabel: t('assistant.discardAwaitingConfirm', 'Empezar de todos modos'),
      });
      if (!ok) return;
    }
    conversacion.nueva();
  };

  // El lanzador siempre está: abre con Tino y, abierto, se vuelve una X.
  const lanzadorBoton = (
    <button
      ref={lanzador}
      type="button"
      className={`assistant-launcher${abierto ? ' open' : ''}${arrastre.arrastrando ? ' dragging' : ''}`}
      style={arrastre.estiloLanzador}
      {...arrastre.handlers}
      onClick={() => {
        // Soltar después de arrastrar no es un clic: solo reubica.
        if (arrastre.consumirArrastre()) return;
        if (abierto) colapsar(); else abrir();
      }}
      onMouseEnter={() => setSaluda(true)}
      onMouseLeave={() => setSaluda(false)}
      onFocus={() => setSaluda(true)}
      onBlur={() => setSaluda(false)}
      title={t('assistant.dragHint', 'Arrastre para moverlo')}
      aria-expanded={abierto}
      aria-label={abierto ? t('assistant.close', 'Cerrar asistente') : t('assistant.open', 'Abrir asistente comercial')}
    >
      {abierto ? (
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
          <path d="M7 7l10 10M17 7L7 17" fill="none" stroke="var(--agent-paper)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : (
        // Tino asomado por la ventanilla: la cabeza sale del círculo y el
        // cuerpo se corta en la mitad inferior (clip-path en el CSS).
        <span className="assistant-launcher-tino" aria-hidden="true">
          <span className="assistant-launcher-tino-fig">
            <TinoCharacter
              pose={arrastre.arrastrando ? 'done' : saluda ? 'hello' : conversacion.state.pending ? 'thinking' : 'idle'}
              size={82}
              halo
              shadow={false}
            />
          </span>
        </span>
      )}
    </button>
  );

  if (!abierto) return lanzadorBoton;

  const pestanas = arrastre.compacto && panelVisible;
  const verVista = (v) => { setVistaMovil(v); if (v === 'panel') setPanelVisible(true); };

  return (
    <>
      <div
        ref={widget}
        className="assistant"
        data-movil={pestanas ? vistaMovil : undefined}
        style={arrastre.compacto ? undefined : arrastre.estiloWidget}
        role="complementary"
        aria-label={t('assistant.title', 'Asistente comercial')}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); colapsar(); } }}
        // Un archivo soltado fuera del chat (sobre el panel) no se adjunta, pero
        // tampoco debe abrirlo el navegador: se perdería la conversación.
        onDragOver={sinSoltarFueraDelChat}
        onDrop={sinSoltarFueraDelChat}
      >
        {pestanas && (
          <div className="assistant-tabs" role="tablist">
            {[['chat', t('assistant.tabChat', 'Chat')], ['panel', t('assistant.tabPanel', 'Trabajo')]].map(([v, etiqueta]) => (
              <button key={v} type="button" role="tab" aria-selected={vistaMovil === v}
                className={`assistant-tab${vistaMovil === v ? ' active' : ''}`} onClick={() => verVista(v)}>
                {etiqueta}
              </button>
            ))}
            <SlideIndicator />
          </div>
        )}
        <ChatColumn
          conversacion={conversacion}
          onNueva={nueva}
          panelVisible={panelVisible}
          onMostrarPanel={vista !== 'vacio' ? () => verVista('panel') : null}
          onAviso={pushToast}
          compacto={arrastre.compacto}
          {...(cargarAjustes ? { cargarAjustes } : {})}
          {...(subirImagen ? { subirImagen } : {})}
          {...(prepararArchivo ? { prepararArchivo } : {})}
        />
        {panelVisible && (
          <WorkPanel
            conversacion={conversacion}
            onAviso={pushToast}
            onColapsar={() => { setPanelVisible(false); setVistaMovil('chat'); }}
          />
        )}
      </div>
      {lanzadorBoton}
    </>
  );
}
