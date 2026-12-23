// Stackline — Asistente comercial: estado de la conversación y envío de turnos.
//
// Une el reductor (lógica pura) con el cliente del agente. La conversación
// sobrevive a la navegación entre módulos y a un refresco: se guarda en
// sessionStorage, igual que la sesión del ERP, y muere con la pestaña.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { agentClient, armarTurno } from '../api/agent.js';
import { uuid } from '../lib/uuid.js';
import { MIME_PDF, imagenesDelTurno } from './adjuntos.js';
import {
  agentReducer, estadoInicial, hayBorradorSinEnviar, hayCompraEnRevision, hayEsperandoAutorizacion,
} from './agentReducer.js';

export const CLAVE_CONVERSACION = 'maya_assistant_conversation';

const nuevaClave = () => uuid();

function leerGuardado() {
  try {
    const crudo = sessionStorage.getItem(CLAVE_CONVERSACION);
    return crudo ? JSON.parse(crudo) : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} opts
 * @param {object} opts.cliente  agentClient; inyectable para tests
 */
export function useAgentConversation({ cliente = agentClient } = {}) {
  const { t } = useTranslation();

  const crearInicial = useCallback(() => estadoInicial({
    conversationKey: nuevaClave(),
    saludo: t('assistant.greeting', 'Buen día, soy Tino. Puedo consultar productos, stock y precios, registrar clientes y generar cotizaciones. ¿Qué le gustaría cotizar hoy?'),
    sugerencias: [
      { id: 'sug-stock', label: t('assistant.suggestStock', 'Consultar stock y precio de un producto') },
      { id: 'sug-cliente', label: t('assistant.suggestCustomer', 'Buscar un cliente') },
      { id: 'sug-cotizacion', label: t('assistant.suggestQuote', 'Preparar una cotización') },
    ],
  }), [t]);

  const [state, dispatch] = useReducer(agentReducer, undefined, () => {
    const guardado = leerGuardado();
    if (!guardado) return crearInicial();
    // Conversaciones guardadas antes de existir la clave: se les asigna una.
    const estado = guardado.conversationKey ? guardado : { ...guardado, conversationKey: nuevaClave() };
    return agentReducer(estado, { type: 'restaurar', estado });
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE_CONVERSACION, JSON.stringify({ ...state, pending: false }));
    } catch {
      // Sin almacenamiento (modo privado estricto): la conversación vive solo en memoria.
    }
  }, [state]);

  // El reductor ya rechaza un segundo envío, pero entre el clic y el render
  // hay una ventana: esta bandera la cierra.
  const enVuelo = useRef(false);
  const conversacion = useRef(state.conversationKey);
  conversacion.current = state.conversationKey;

  const ejecutar = useCallback(async (request, textoUsuario, imagenesUsuario) => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    dispatch({ type: 'enviar', request, textoUsuario, imagenesUsuario });
    try {
      const response = await cliente.turn(request);
      dispatch({ type: 'respuesta', response });
    } catch (e) {
      dispatch({ type: 'fallo', status: e?.status ?? 0 });
    } finally {
      enVuelo.current = false;
    }
  }, [cliente]);

  /**
   * Texto y, si hay, archivos ya subidos al ERP ({ id, mimeType, miniatura,
   * nombre, pdf }). Al agente van por referencia; en la burbuja, la miniatura
   * (o, de un PDF, su nombre).
   */
  const enviarTexto = useCallback((texto, adjuntos = []) => {
    const limpio = (texto ?? '').trim();
    const images = imagenesDelTurno(adjuntos);
    if (!limpio && !images.length) return;
    const input = { type: 'text', ...(limpio ? { text: limpio } : {}), ...(images.length ? { images } : {}) };
    const enBurbuja = adjuntos.filter((a) => a?.id != null).map((a) => ({
      miniatura: a.miniatura, nombre: a.nombre, ...(a.pdf || a.mimeType === MIME_PDF ? { pdf: true } : {}),
    }));
    ejecutar(armarTurno({ conversationKey: conversacion.current, input }), limpio, enBurbuja);
  }, [ejecutar]);

  /** Acción del panel: viaja como acción, nunca como texto inventado. */
  const enviarAccion = useCallback((actionId, payload = {}) => {
    ejecutar(armarTurno({
      conversationKey: conversacion.current,
      input: { type: 'action', action_id: actionId, payload },
    }));
  }, [ejecutar]);

  /** Reenvía la última petición con la MISMA idempotency_key. */
  const reintentar = useCallback(() => {
    if (state.lastRequest) ejecutar(state.lastRequest);
  }, [ejecutar, state.lastRequest]);

  const nueva = useCallback(() => {
    cliente.reset();
    dispatch({ type: 'nueva', inicial: crearInicial() });
  }, [cliente, crearInicial]);

  return {
    state,
    enviarTexto,
    enviarAccion,
    reintentar,
    nueva,
    pedirConfirmacion: () => dispatch({ type: 'pedirConfirmacion' }),
    cancelarConfirmacion: () => dispatch({ type: 'cancelarConfirmacion' }),
    hayBorrador: hayBorradorSinEnviar(state),
    hayCompra: hayCompraEnRevision(state),
    hayEnEspera: hayEsperandoAutorizacion(state),
  };
}
