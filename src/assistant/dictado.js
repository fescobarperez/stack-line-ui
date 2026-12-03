// Stackline — Asistente: lógica pura del dictado por voz.
//
// El hook (useVoiceDictation) habla con el navegador; aquí queda lo que se
// puede probar sin micrófono: unir el texto dictado con el que ya había, armar
// el texto de los resultados, elegir el idioma y traducir los errores.

/** Clave en company_settings (Configuración → Asistente). Ausente = activo. */
export const CLAVE_AJUSTE_DICTADO = 'assistant.voice_dictation.enabled';

/** Sin oír palabras durante este tiempo, el dictado se apaga solo. */
export const SILENCIO_MS = 8000;

/** Tras pedir que pare, cuánto se espera el aviso de fin del navegador. */
export const ESPERA_CIERRE_MS = 2000;

/** Cortes seguidos del navegador sin ningún resultado antes de rendirse. */
export const MAX_REINICIOS_VACIOS = 3;

// Errores que no son del usuario ni del equipo: el navegador cortó por su
// cuenta (no oyó nada a tiempo, o se canceló la sesión anterior).
const ERRORES_PASAJEROS = new Set(['no-speech', 'aborted']);

/** El ajuste guardado como texto: solo 'false' lo apaga. */
export function dictadoActivo(valor) {
  return String(valor ?? '').trim().toLowerCase() !== 'false';
}

/** Constructor del reconocimiento de voz del navegador, o null si no hay. */
export function reconocedorDisponible(win = typeof window === 'undefined' ? undefined : window) {
  return win?.SpeechRecognition || win?.webkitSpeechRecognition || null;
}

/**
 * El navegador puede dictar: tiene reconocimiento de voz y la página es un
 * contexto seguro (HTTPS o localhost). En HTTP el micrófono está vedado y el
 * botón solo llevaría a un error.
 */
export function dictadoSoportado(win = typeof window === 'undefined' ? undefined : window) {
  return Boolean(reconocedorDisponible(win)) && win?.isSecureContext !== false;
}

/**
 * Idiomas a probar, en orden, según el idioma activo de la interfaz. Si el
 * navegador no reconoce el primero (error `language-not-supported`), se pasa
 * al siguiente.
 */
export function idiomasDictado(lng) {
  const base = String(lng || 'es').toLowerCase();
  if (base.startsWith('en')) return ['en-US', 'en'];
  return ['es-GT', 'es-MX', 'es-ES'];
}

const normal = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Texto de la sesión de dictado a partir de `event.results`: lo definitivo y
 * lo provisional, en orden. Se rearma completo en cada evento porque los
 * navegadores reemplazan resultados provisionales ya entregados.
 *
 * Chrome en Android, en modo continuo, entrega cada frase acumulada como un
 * resultado nuevo («hola», «hola cómo», «hola cómo está»): si un resultado
 * repite el anterior y lo amplía, lo reemplaza en vez de sumarse.
 *
 * @returns {{ texto: string, final: boolean }} final: ya no hay nada provisional
 */
export function textoDeResultados(results) {
  const lista = Array.from(results ?? []);
  const partes = [];
  for (const r of lista) {
    const actual = normal(r?.[0]?.transcript);
    if (!actual) continue;
    const previa = partes[partes.length - 1];
    if (previa && actual.toLocaleLowerCase().startsWith(previa.toLocaleLowerCase())) {
      partes[partes.length - 1] = actual;
    } else {
      partes.push(actual);
    }
  }
  return { texto: partes.join(' '), final: lista.length > 0 && lista.every((r) => r?.isFinal) };
}

/** Lo dicho antes de que el navegador cortara, más lo del tramo en curso. */
export function juntarDictado(acumulado, tramo) {
  return [normal(acumulado), normal(tramo)].filter(Boolean).join(' ');
}

/**
 * El navegador terminó la escucha: ¿se reconecta? Sí, salvo que el usuario
 * (o el silencio) la haya detenido, que haya un error de verdad, o que ya
 * van varios cortes seguidos sin oír nada.
 */
export function debeReanudar({ error = null, detenido = false, vacios = 0 } = {}) {
  if (detenido) return false;
  if (error && !ERRORES_PASAJEROS.has(error)) return false;
  return vacios < MAX_REINICIOS_VACIOS;
}

/**
 * Une lo que el usuario ya había escrito con lo dictado. Nunca pisa lo
 * escrito: lo dictado va al final, separado por un espacio si hace falta.
 * Tras un punto, signo de cierre o salto de línea, lo dictado empieza con
 * mayúscula.
 */
export function unirDictado(base, dictado) {
  const previo = base ?? '';
  const nuevo = (dictado ?? '').replace(/\s+/g, ' ').trim();
  if (!nuevo) return previo;
  if (!previo.trim()) return mayusculaInicial(nuevo);
  const fin = previo.replace(/[ \t]+$/, '');
  const tras = /[.!?…]$|\n$/.test(fin) ? mayusculaInicial(nuevo) : nuevo;
  return fin.endsWith('\n') ? `${fin}${tras}` : `${fin} ${tras}`;
}

function mayusculaInicial(s) {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

/**
 * Qué decirle al usuario ante un error del reconocimiento (o del micrófono).
 * null = no se avisa: el usuario canceló o simplemente no habló.
 *
 * @returns {null | { clave: string, texto: string }}
 */
export function errorDictado(codigo) {
  switch (codigo) {
    case 'not-allowed':
    case 'NotAllowedError':
    case 'SecurityError':
      return { clave: 'assistant.voiceDenied', texto: 'El navegador no tiene permiso para usar el micrófono. Actívelo en la configuración del sitio y vuelva a intentar.' };
    case 'service-not-allowed':
      return { clave: 'assistant.voiceService', texto: 'El dictado por voz está desactivado en este navegador o dispositivo.' };
    case 'audio-capture':
    case 'NotFoundError':
    case 'NotReadableError':
    case 'OverconstrainedError':
      return { clave: 'assistant.voiceNoMic', texto: 'No se encontró un micrófono disponible.' };
    case 'network':
      return { clave: 'assistant.voiceNetwork', texto: 'El dictado necesita conexión a internet. Revise la conexión y vuelva a intentar.' };
    case 'language-not-supported':
      return { clave: 'assistant.voiceLanguage', texto: 'Este navegador no reconoce voz en este idioma.' };
    case 'unsupported':
      return { clave: 'assistant.voiceUnsupported', texto: 'Este navegador no permite dictar por voz.' };
    case 'aborted':
    case 'no-speech':
      return null;
    default:
      return { clave: 'assistant.voiceFailed', texto: 'No se pudo escuchar. Vuelva a intentar.' };
  }
}

/**
 * Volumen de la voz de 0 a 1 a partir de las muestras de forma de onda de
 * un AnalyserNode (getByteTimeDomainData: 128 = silencio). Raíz cuadrática
 * media, amplificada para que el habla normal llene el rango.
 */
export function nivelDeMuestras(muestras, ganancia = 4) {
  const n = muestras?.length ?? 0;
  if (!n) return 0;
  let suma = 0;
  for (let i = 0; i < n; i += 1) {
    const v = (muestras[i] - 128) / 128;
    suma += v * v;
  }
  return Math.min(1, Math.sqrt(suma / n) * ganancia);
}

/** Suaviza el nivel: sube rápido con la voz y baja despacio al callar. */
export function suavizarNivel(anterior, actual, subida = 0.5, bajada = 0.12) {
  const k = actual > anterior ? subida : bajada;
  return anterior + (actual - anterior) * k;
}
