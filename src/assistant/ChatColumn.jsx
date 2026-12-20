// Stackline — Asistente: columna del chat (encabezado, conversación y pie).
//
// En el diseño B el chat solo lleva texto, sugerencias y confirmaciones: las
// tarjetas de productos, cliente y cotización van al panel de trabajo.
//
// Dictado por voz: el micrófono junto a «Enviar» escribe en el campo lo que
// oye, en vivo y al final de lo ya escrito. Mientras escucha, el orbe toma el
// lugar de las sugerencias. No envía nada: el usuario revisa y envía. Se
// apaga por empresa en Configuración → Asistente.
//
// Adjuntos (imagen o PDF): el clip, pegarlo en el campo o arrastrarlo sobre el
// chat lo sube al ERP (la foto, reducida) y lo deja como ficha sobre el campo;
// viaja con el siguiente mensaje. Tino no lo ve: lo lee la herramienta que
// aplique, como registrar una compra desde la factura. También se apaga en
// Configuración → Asistente.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import { listSettings } from '../api/wave2.js';
import { subirAdjunto } from '../api/agent.js';
import {
  CLAVE_AJUSTE_ADJUNTOS, SELECTOR_ARCHIVOS, adjuntosActivos, archivoAdmitido, archivoDeLista, errorAdjunto, esPdf,
  prepararAdjunto, revisarArchivo, tipoArrastre,
} from './adjuntos.js';
import MessageBubble, { ErrorBubble, TypingBubble } from './MessageBubble.jsx';
import SuggestionChips from './SuggestionChips.jsx';
import TinoMark from './TinoMark.jsx';
import VoiceOrb, { prefiereMenosMovimiento } from './VoiceOrb.jsx';
import { CLAVE_AJUSTE_DICTADO, dictadoActivo, errorDictado, idiomasDictado, unirDictado } from './dictado.js';
import { useTinoState } from './useTinoState.js';
import { useVoiceDictation } from './useVoiceDictation.js';

/** Los ajustes de la empresa; mientras cargan (o si fallan) dictado e imágenes quedan activos. */
function useAjustesChat(cargar) {
  const [ajustes, setAjustes] = useState({ dictado: true, adjuntos: true });
  useEffect(() => {
    let vigente = true;
    Promise.resolve()
      .then(() => cargar({ silent: true }))
      .then((filas) => {
        if (!vigente || !Array.isArray(filas)) return;
        const valor = (clave) => filas.find((f) => f.settingKey === clave)?.settingValue;
        setAjustes({
          dictado: dictadoActivo(valor(CLAVE_AJUSTE_DICTADO)),
          adjuntos: adjuntosActivos(valor(CLAVE_AJUSTE_ADJUNTOS)),
        });
      })
      .catch(() => { /* sin ajustes: quedan activos */ });
    return () => { vigente = false; };
  }, [cargar]);
  return ajustes;
}

// Barras de voz (la onda de un audio): el ícono del botón de dictar.
function IconoVoz() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M5 10v4" />
        <path d="M8.5 5.5v13" />
        <path d="M12 8.5v7" />
        <path d="M15.5 6.5v11" />
        <path d="M19 10v4" />
      </g>
    </svg>
  );
}

const punteroFino = () => {
  try { return !window.matchMedia?.('(pointer: coarse)').matches; } catch { return true; }
};

export default function ChatColumn({
  conversacion, onNueva, panelVisible, onMostrarPanel,
  onAviso, cargarAjustes = listSettings, compacto = false,
  subirImagen = subirAdjunto, prepararArchivo = prepararAdjunto,
}) {
  const { t, i18n } = useTranslation();
  const { state, enviarTexto, enviarAccion, reintentar } = conversacion;
  const [texto, setTexto] = useState('');
  const lista = useRef(null);
  const campo = useRef(null);

  // Dictado: lo dicho se une a lo que había en el campo al empezar.
  const ajustes = useAjustesChat(cargarAjustes);
  const dictadoPermitido = ajustes.dictado;
  const [quieto] = useState(prefiereMenosMovimiento);
  const baseDictado = useRef('');
  const dictado = useVoiceDictation({
    idiomas: idiomasDictado(i18n.resolvedLanguage || i18n.language),
    conNivel: !quieto,
    onTexto: (dicho) => setTexto(unirDictado(baseDictado.current, dicho)),
    onError: (codigo) => {
      const aviso = errorDictado(codigo);
      if (aviso) onAviso?.(t(aviso.clave, aviso.texto), 'danger');
    },
  });
  const verMicrofono = dictado.soportado && dictadoPermitido;

  // Archivo adjunto: { estado: 'subiendo' | 'lista', nombre, pdf, miniatura?, id?, mimeType? }.
  const [adjunto, setAdjunto] = useState(null);
  const selector = useRef(null);
  // Quitar o cambiar el archivo a media subida deja sin efecto el anterior.
  const subida = useRef(0);
  const verAdjuntar = ajustes.adjuntos;
  const subiendo = adjunto?.estado === 'subiendo';
  const adjuntoListo = adjunto?.estado === 'lista' ? adjunto : null;

  const adjuntar = async (archivo) => {
    if (!archivo) return;
    const aviso = revisarArchivo(archivo);
    if (aviso) { onAviso?.(t(aviso.clave, aviso.texto), 'danger'); return; }
    const esta = ++subida.current;
    const pdf = esPdf(archivo);
    const nombre = archivo.name || (pdf ? t('assistant.attachedPdf', 'PDF adjunto') : t('assistant.attachedImage', 'Imagen adjunta'));
    setAdjunto({ estado: 'subiendo', nombre, pdf });
    try {
      const lista = await prepararArchivo(archivo);
      if (esta !== subida.current) return;
      setAdjunto({ estado: 'subiendo', nombre, pdf, miniatura: lista.miniatura });
      const r = await subirImagen({ contentBase64: lista.contentBase64, mimeType: lista.mimeType, fileName: lista.fileName });
      if (esta !== subida.current) return;
      setAdjunto({ estado: 'lista', nombre, pdf, miniatura: lista.miniatura, id: r?.id, mimeType: r?.mimeType ?? lista.mimeType });
    } catch (e) {
      if (esta !== subida.current) return;
      setAdjunto(null);
      const fallo = errorAdjunto(e);
      onAviso?.(t(fallo.clave, fallo.texto), 'danger');
    }
  };

  const quitarAdjunto = () => { subida.current += 1; setAdjunto(null); };

  // Si el ajuste se apaga a media sesión, el archivo pendiente se quita.
  useEffect(() => { if (!verAdjuntar) { subida.current += 1; setAdjunto(null); } }, [verAdjuntar]);

  // Arrastrar un archivo sobre el chat: si se puede adjuntar, se marca la zona
  // donde soltarlo. Cualquier archivo soltado aquí se queda en el chat: el
  // navegador no lo abre (se perdería la conversación).
  const [soltando, setSoltando] = useState(false);
  const capaSoltar = useRef(null);
  const puedeSoltar = verAdjuntar && !state.pending && !dictado.activo && !subiendo;
  const alArrastrar = (e) => {
    const tipo = tipoArrastre(e.dataTransfer);
    if (!tipo) return;
    e.preventDefault();
    const valido = tipo === 'valido' && puedeSoltar;
    e.dataTransfer.dropEffect = valido ? 'copy' : 'none';
    if (valido !== soltando) setSoltando(valido);
  };
  // La capa tapa todo el chat y sus hijos no reciben eventos: solo sale de ella
  // quien sale del chat (o cancela con Esc).
  const alSalirArrastre = (e) => {
    if (e.target === capaSoltar.current && !capaSoltar.current.contains(e.relatedTarget)) setSoltando(false);
  };
  const alSoltar = (e) => {
    if (!tipoArrastre(e.dataTransfer)) return;
    e.preventDefault();
    setSoltando(false);
    if (puedeSoltar) adjuntar(archivoDeLista(e.dataTransfer.files));
  };
  useEffect(() => {
    if (!soltando) return undefined;
    const quitar = () => setSoltando(false);
    window.addEventListener('drop', quitar);
    window.addEventListener('dragend', quitar);
    return () => { window.removeEventListener('drop', quitar); window.removeEventListener('dragend', quitar); };
  }, [soltando]);
  // Si a media arrastre Tino empieza a pensar, la zona se apaga.
  useEffect(() => { if (!puedeSoltar) setSoltando(false); }, [puedeSoltar]);

  const tino = useTinoState(state, texto.trim().length > 0 || dictado.activo || Boolean(adjunto));
  // El último mensaje del asistente lleva la expresión del momento.
  const ultimoBot = [...state.messages].reverse().find((m) => m.role === 'bot')?.id;

  // Se pega al final cuando llega algo nuevo o cambia el indicador.
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages.length, state.pending, state.error]);

  // El campo crece con el texto hasta su alto máximo (lo fija el CSS). Vacío
  // vuelve al alto de una línea: el placeholder no cuenta.
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    if (texto) el.style.height = `${el.scrollHeight}px`;
  }, [texto]);

  // Al terminar de dictar, el cursor queda al final del texto para revisarlo
  // y enviarlo con Enter. En pantallas táctiles no: abriría el teclado.
  const dictabaAntes = useRef(false);
  useEffect(() => {
    const termino = dictabaAntes.current && !dictado.activo;
    dictabaAntes.current = dictado.activo;
    const el = campo.current;
    if (!termino || !el || !punteroFino()) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [dictado.activo]);

  // Si el ajuste se apaga a media sesión, el micrófono se cierra.
  const { cancelar: cancelarDictado } = dictado;
  useEffect(() => { if (!verMicrofono) cancelarDictado(); }, [verMicrofono, cancelarDictado]);

  const alternarDictado = () => {
    if (dictado.activo) { dictado.detener(); return; }
    baseDictado.current = texto;
    dictado.iniciar();
  };

  const hayQueEnviar = Boolean(texto.trim() || adjuntoListo);

  const enviar = (e) => {
    e?.preventDefault();
    if (state.pending || subiendo || !hayQueEnviar) return;
    // Enviar a media frase manda lo que se ve y deja de escuchar.
    if (dictado.activo) dictado.cancelar();
    enviarTexto(texto, adjuntoListo ? [adjuntoListo] : []);
    setTexto('');
    setAdjunto(null);
  };

  // Pegar una imagen (captura de pantalla) o un PDF lo adjunta en vez de pegar nada.
  const alPegar = (e) => {
    if (!verAdjuntar) return;
    const archivo = Array.from(e.clipboardData?.files ?? []).find(archivoAdmitido);
    if (!archivo) return;
    e.preventDefault();
    adjuntar(archivo);
  };

  const alTeclear = (e) => {
    // Enter envía; Shift+Enter es salto de línea.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      enviar();
    }
  };

  return (
    <section
      className="assistant-chat"
      aria-label={t('assistant.chatLabel', 'Chat del asistente')}
      onDragEnter={alArrastrar}
      onDragOver={alArrastrar}
      onDragLeave={alSalirArrastre}
      onDrop={alSoltar}
    >
      {soltando && (
        <div className="assistant-drop" ref={capaSoltar} aria-hidden="true">
          <Icon name="upload_file" size={40} className="assistant-drop-icon" />
          <div className="title-medium">{t('assistant.dropTitle', 'Suelte el archivo para adjuntarlo')}</div>
          <div className="body-small">{t('assistant.dropHint', 'Imagen (JPG, PNG o WebP) o PDF de la factura')}</div>
        </div>
      )}
      <header className="assistant-head">
        <TinoMark state={tino} size={36} container className="assistant-avatar" />
        <div className="assistant-head-text">
          <div className="title-small">{t('assistant.name', 'Tino')}</div>
          <div className="assistant-sub body-small">
            {t('assistant.subtitle', 'Conectado a Productos · Clientes · Cotizaciones')}
          </div>
        </div>
        <span className="badge-m3">{t('assistant.internal', 'Interno')}</span>
        {!panelVisible && onMostrarPanel && (
          <Button variant="icon" icon="right_panel_open" title={t('assistant.showPanel', 'Mostrar panel de trabajo')} onClick={onMostrarPanel} />
        )}
        <Button variant="icon" icon="add_comment" title={t('assistant.newConversation', 'Nueva conversación')} onClick={onNueva} disabled={state.pending} />
      </header>

      <div className="assistant-messages" ref={lista} role="log" aria-live="polite">
        {state.messages.map((m) => (
          <MessageBubble key={m.id} mensaje={m} estadoAvatar={m.id === ultimoBot && !state.pending ? tino : 'idle'}
            onAccion={enviarAccion} deshabilitado={state.pending} />
        ))}
        {state.pending && <TypingBubble />}
        {state.error && <ErrorBubble tipo={state.error} onReintentar={reintentar} />}
      </div>

      <footer
        className="assistant-foot"
        onKeyDown={(e) => {
          // Esc mientras dicta solo deja de escuchar; no cierra el asistente.
          if (e.key === 'Escape' && dictado.activo) { e.stopPropagation(); dictado.detener(); }
        }}
      >
        {dictado.activo ? (
          <div className="assistant-voice">
            <VoiceOrb
              analizador={dictado.analizador}
              estado={dictado.estado}
              quieto={quieto}
              onClick={dictado.detener}
              titulo={t('assistant.voiceStop', 'Detener dictado')}
            />
            <div className="assistant-voice-label body-small" role="status">
              {dictado.escuchando
                ? t('assistant.voiceListening', 'Escuchando… Toque para terminar')
                : t('assistant.voicePreparing', 'Preparando el micrófono…')}
            </div>
          </div>
        ) : (
          <SuggestionChips
            opciones={state.choices}
            deshabilitado={state.pending}
            onElegir={(o) => enviarTexto(o.label)}
          />
        )}
        {adjunto && (
          <div className="assistant-attach" role="status">
            {adjunto.pdf
              ? <span className="assistant-attach-thumb assistant-attach-pdf" aria-hidden="true"><Icon name="picture_as_pdf" size={24} /></span>
              : adjunto.miniatura
                ? <img className="assistant-attach-thumb" src={adjunto.miniatura} alt="" />
                : <span className="assistant-attach-thumb" aria-hidden="true" />}
            <div className="assistant-grow">
              <div className="body-medium assistant-attach-name">{adjunto.nombre}</div>
              <div className="assistant-code">
                {subiendo ? t('assistant.attachUploading', 'Subiendo archivo…') : t('assistant.attachReady', 'Se enviará con su mensaje')}
              </div>
            </div>
            <Button variant="icon" size="sm" icon="close" title={t('assistant.attachRemove', 'Quitar adjunto')}
              aria-label={t('assistant.attachRemove', 'Quitar adjunto')} onClick={quitarAdjunto} />
          </div>
        )}
        <form
          className="assistant-composer"
          data-dictando={dictado.activo || undefined}
          data-adjuntar={verAdjuntar || undefined}
          onSubmit={enviar}
        >
          {verAdjuntar && (
            <>
              <input
                ref={selector}
                type="file"
                accept={SELECTOR_ARCHIVOS}
                hidden
                onChange={(e) => { adjuntar(e.target.files?.[0]); e.target.value = ''; }}
              />
              <Button
                type="button"
                variant="icon"
                icon="attach_file"
                title={t('assistant.attach', 'Adjuntar imagen o PDF (p. ej. una factura de compra)')}
                aria-label={t('assistant.attachShort', 'Adjuntar archivo')}
                onClick={() => selector.current?.click()}
                disabled={state.pending || dictado.activo || subiendo}
              />
            </>
          )}
          <textarea
            ref={campo}
            rows={1}
            className="body-medium"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTeclear}
            onPaste={alPegar}
            // En el teléfono el campo es angosto: el placeholder largo se cortaría.
            placeholder={dictado.activo
              ? t('assistant.voicePlaceholder', 'Hable ahora…')
              : adjunto
                ? (compacto
                  ? t('assistant.attachPlaceholderShort', 'Comentario opcional…')
                  : t('assistant.attachPlaceholder', 'Agregue un comentario (opcional)…'))
              : compacto
                ? t('assistant.placeholderShort', 'Escriba su consulta…')
                : t('assistant.placeholder', 'Escriba una consulta o instrucción…')}
            aria-label={t('assistant.messageLabel', 'Mensaje para el asistente')}
            disabled={state.pending}
            // Mientras dicta, el texto lo escribe la voz: editarlo a la vez
            // haría que la siguiente palabra pisara el cambio.
            readOnly={dictado.activo}
          />
          {verMicrofono && (
            // Con el campo vacío dictar es la acción principal (relleno); con
            // texto, la principal es «Enviar» y dictar baja a tonal.
            <Button
              type="button"
              variant={hayQueEnviar && !dictado.activo ? 'tonal' : 'accent'}
              iconOnly
              icon={dictado.activo ? 'stop' : null}
              title={dictado.activo ? t('assistant.voiceStop', 'Detener dictado') : t('assistant.voiceStart', 'Dictar por voz')}
              aria-label={t('assistant.voiceStart', 'Dictar por voz')}
              aria-pressed={dictado.activo}
              onClick={alternarDictado}
              disabled={state.pending}
            >
              {!dictado.activo && <IconoVoz />}
            </Button>
          )}
          <Button
            type="submit"
            variant="accent"
            iconOnly
            icon="send"
            title={t('assistant.send', 'Enviar')}
            aria-label={t('assistant.send', 'Enviar')}
            disabled={state.pending || subiendo || !hayQueEnviar}
          />
        </form>
      </footer>
    </section>
  );
}
