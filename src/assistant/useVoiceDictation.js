// Stackline — Hook: dictado por voz con la Web Speech API.
//
// Escucha en modo continuo y entrega el texto en vivo (provisional y
// definitivo). Las pausas para pensar no lo cortan: se apaga solo cuando pasan
// SILENCIO_MS sin oír palabras, cuando el usuario lo detiene o cuando el
// widget se cierra. Nunca envía nada: el texto lo revisa y lo envía el usuario.
//
// Los navegadores terminan la escucha continua por su cuenta (por tiempo, por
// un corte de red, porque no oyeron nada). Si eso pasa antes de tiempo, se
// reconecta sin que se note y sin perder lo ya dictado: cada reconexión es un
// «tramo» y la sesión junta los tramos.
//
// Para el orbe abre además el micrófono con getUserMedia y un AnalyserNode
// que da el volumen de la voz. Si eso falla, el dictado sigue sin orbe
// reactivo. En algunos teléfonos el micrófono no se comparte entre los dos:
// si el reconocimiento no logra capturar audio, se reintenta una vez sin el
// analizador.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ESPERA_CIERRE_MS, SILENCIO_MS,
  debeReanudar, dictadoSoportado, juntarDictado, reconocedorDisponible, textoDeResultados,
} from './dictado.js';

// Errores de getUserMedia que también impiden el dictado: se avisan y no se
// intenta reconocer (el reconocimiento fallaría igual, con peor mensaje).
const BLOQUEANTES = new Set(['NotAllowedError', 'SecurityError', 'NotFoundError']);

/**
 * @param {object}   p
 * @param {string[]} p.idiomas  códigos BCP-47 a probar en orden
 * @param {(texto: string, final: boolean) => void} p.onTexto  texto de toda la sesión
 * @param {(codigo: string) => void} p.onError  código del error (ver errorDictado)
 * @param {() => void} [p.onFin]  la sesión terminó (con o sin texto)
 * @param {boolean}  [p.conNivel]  abrir el analizador de volumen para el orbe
 */
export function useVoiceDictation({ idiomas, onTexto, onError, onFin, conNivel = true }) {
  const [soportado] = useState(() => dictadoSoportado());
  // inactivo → preparando (pidiendo el micrófono) → escuchando → inactivo
  const [estado, setEstado] = useState('inactivo');
  const [analizador, setAnalizador] = useState(null);
  const estadoActual = useRef(estado);
  estadoActual.current = estado;

  // Las funciones del llamador cambian en cada render: se leen de refs.
  const cb = useRef({ onTexto, onError, onFin });
  cb.current = { onTexto, onError, onFin };
  const lista = useRef(idiomas);
  lista.current = idiomas;
  // Último índice de `idiomas` que el navegador aceptó; vuelve a 0 si cambia
  // el idioma de la interfaz.
  const idiomaBueno = useRef(0);
  const primerIdioma = useRef(idiomas?.[0]);
  if (primerIdioma.current !== idiomas?.[0]) {
    primerIdioma.current = idiomas?.[0];
    idiomaBueno.current = 0;
  }

  const sesion = useRef(0);        // cada inicio invalida los eventos de la anterior
  const reconocedor = useRef(null);
  const audio = useRef(null);      // { stream, contexto }
  // Datos de la sesión en curso, a través de las reconexiones:
  // { acumulado, detenido, vacios, reloj, respaldo }
  const datos = useRef(null);

  const soltarAudio = useCallback(() => {
    const a = audio.current;
    audio.current = null;
    setAnalizador(null);
    if (!a) return;
    a.stream?.getTracks().forEach((pista) => pista.stop());
    a.contexto?.close?.().catch?.(() => {});
  }, []);

  const pararRelojes = () => {
    clearTimeout(datos.current?.reloj);
    clearTimeout(datos.current?.respaldo);
  };

  const terminar = useCallback((codigoError) => {
    pararRelojes();
    datos.current = null;
    reconocedor.current = null;
    soltarAudio();
    setEstado('inactivo');
    if (codigoError) cb.current.onError?.(codigoError);
    cb.current.onFin?.();
  }, [soltarAudio]);

  /**
   * Pide al navegador que deje de escuchar: lo último que se dijo todavía
   * llega como definitivo. Si el aviso de fin no llega, se corta igual.
   */
  const cerrar = useCallback(() => {
    const rec = reconocedor.current;
    const d = datos.current;
    if (!rec || !d) return;
    d.detenido = true;
    clearTimeout(d.reloj);
    try { rec.stop(); } catch { /* ya terminó */ }
    clearTimeout(d.respaldo);
    d.respaldo = setTimeout(() => {
      if (reconocedor.current !== rec) return;
      reconocedor.current = null;
      try { rec.abort(); } catch { /* ya terminó */ }
      terminar(null);
    }, ESPERA_CIERRE_MS);
  }, [terminar]);

  /** Reinicia la cuenta de silencio: se llama al empezar y con cada palabra. */
  const contarSilencio = useCallback(() => {
    const d = datos.current;
    if (!d || d.detenido) return;
    clearTimeout(d.reloj);
    d.reloj = setTimeout(cerrar, SILENCIO_MS);
  }, [cerrar]);

  const reconocer = useCallback((id, indiceIdioma, sinNivelYa) => {
    const Reconocedor = reconocedorDisponible();
    const idiomasLista = lista.current?.length ? lista.current : ['es-GT'];
    const rec = new Reconocedor();
    rec.lang = idiomasLista[Math.min(indiceIdioma, idiomasLista.length - 1)];
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    reconocedor.current = rec;

    let error = null;
    let reintento = null; // { idioma } | { sinNivel: true }
    let textoTramo = '';
    let oyo = false;
    const vigente = () => sesion.current === id && reconocedor.current === rec && Boolean(datos.current);

    rec.onstart = () => {
      if (!vigente()) return;
      setEstado('escuchando');
      // La cuenta corre desde la primera conexión; reconectar no la reinicia.
      if (datos.current.reloj == null) contarSilencio();
    };
    rec.onresult = (e) => {
      if (!vigente()) return;
      idiomaBueno.current = indiceIdioma;
      const { texto, final } = textoDeResultados(e.results);
      textoTramo = texto;
      if (texto) { oyo = true; datos.current.vacios = 0; contarSilencio(); }
      cb.current.onTexto?.(juntarDictado(datos.current.acumulado, texto), final);
    };
    rec.onerror = (e) => {
      if (!vigente()) return;
      const codigo = e?.error || 'unknown';
      if (codigo === 'language-not-supported' && indiceIdioma + 1 < idiomasLista.length) {
        reintento = { idioma: indiceIdioma + 1 };
      } else if (codigo === 'audio-capture' && audio.current && !sinNivelYa) {
        reintento = { sinNivel: true };
      } else {
        error = codigo;
      }
    };
    rec.onend = () => {
      if (!vigente()) return;
      const d = datos.current;
      d.acumulado = juntarDictado(d.acumulado, textoTramo);
      if (reintento?.idioma != null) {
        idiomaBueno.current = reintento.idioma;
        reconocer(id, reintento.idioma, sinNivelYa);
        return;
      }
      if (reintento?.sinNivel) {
        soltarAudio();
        reconocer(id, indiceIdioma, true);
        return;
      }
      if (!oyo) d.vacios += 1;
      if (debeReanudar({ error, detenido: d.detenido, vacios: d.vacios })) {
        reconocer(id, indiceIdioma, sinNivelYa);
        return;
      }
      terminar(error);
    };

    try {
      rec.start();
    } catch {
      // start() lanza si el navegador ya está escuchando en otra parte.
      reconocedor.current = null;
      terminar('start-failed');
    }
  }, [soltarAudio, terminar, contarSilencio]);

  const abrirNivel = useCallback(async (id) => {
    const md = typeof navigator === 'undefined' ? null : navigator.mediaDevices;
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!md?.getUserMedia || !Contexto) return { ok: true };
    let stream;
    try {
      stream = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      return BLOQUEANTES.has(e?.name) ? { ok: false, codigo: e.name } : { ok: true };
    }
    if (sesion.current !== id) {
      stream.getTracks().forEach((pista) => pista.stop());
      return { ok: false };
    }
    try {
      const contexto = new Contexto();
      // Creado tras un await, el navegador puede dejarlo suspendido.
      contexto.resume?.().catch?.(() => {});
      const fuente = contexto.createMediaStreamSource(stream);
      const nodo = contexto.createAnalyser();
      nodo.fftSize = 512;
      nodo.smoothingTimeConstant = 0.6;
      fuente.connect(nodo);
      audio.current = { stream, contexto };
      setAnalizador(nodo);
    } catch {
      stream.getTracks().forEach((pista) => pista.stop());
    }
    return { ok: true };
  }, []);

  const iniciar = useCallback(async () => {
    if (!soportado) { cb.current.onError?.('unsupported'); return; }
    if (reconocedor.current || audio.current || datos.current) return;
    sesion.current += 1;
    const id = sesion.current;
    datos.current = { acumulado: '', detenido: false, vacios: 0, reloj: null, respaldo: null };
    setEstado('preparando');
    if (conNivel) {
      const r = await abrirNivel(id);
      if (sesion.current !== id) return; // se canceló mientras se pedía el permiso
      if (!r.ok) { terminar(r.codigo); return; }
    }
    reconocer(id, idiomaBueno.current, !conNivel);
  }, [soportado, conNivel, abrirNivel, reconocer, terminar]);

  /** Deja de escuchar; lo último que se dijo todavía llega como definitivo. */
  const detener = useCallback(() => {
    if (reconocedor.current) { cerrar(); return; }
    // Aún pidiendo el micrófono: no hay nada que esperar.
    sesion.current += 1;
    terminar(null);
  }, [cerrar, terminar]);

  /** Corta ya, sin esperar el resultado pendiente. */
  const cancelar = useCallback(() => {
    const rec = reconocedor.current;
    const activo = Boolean(rec || audio.current || datos.current) || estadoActual.current !== 'inactivo';
    sesion.current += 1;
    reconocedor.current = null;
    if (rec) { try { rec.abort(); } catch { /* ya terminó */ } }
    if (activo) terminar(null);
  }, [terminar]);

  // Al desmontar (el widget se cierra) no queda el micrófono abierto.
  useEffect(() => () => {
    sesion.current += 1;
    pararRelojes();
    datos.current = null;
    const rec = reconocedor.current;
    reconocedor.current = null;
    if (rec) { try { rec.abort(); } catch { /* ya terminó */ } }
    const a = audio.current;
    audio.current = null;
    a?.stream?.getTracks().forEach((pista) => pista.stop());
    a?.contexto?.close?.().catch?.(() => {});
  }, []);

  return {
    soportado,
    estado,
    activo: estado !== 'inactivo',
    escuchando: estado === 'escuchando',
    analizador,
    iniciar,
    detener,
    cancelar,
  };
}
