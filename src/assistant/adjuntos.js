// Stackline — Asistente: archivos adjuntos al chat de Tino (imágenes y PDF).
//
// La foto se reduce en el navegador antes de subirla (una factura no necesita
// más de 2000 px por lado para leerse); un PDF sube tal cual. Se guardan en el
// ERP, que los borra solos pasados unos días si no se registró nada con ellos.
// Al agente le llega solo el id: el modelo nunca los ve; los lee la
// herramienta que aplique (p. ej. registrar una compra desde la factura).

/** Clave en company_settings (Configuración → Asistente). Ausente = activo. */
export const CLAVE_AJUSTE_ADJUNTOS = 'assistant.attachments.enabled';

/** Lo que el ERP acepta (lo valida por los bytes, no por el nombre). */
export const TIPOS_ACEPTADOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const MIME_PDF = 'application/pdf';

/** Para el selector de archivos: cualquier imagen (se convierte a JPEG) o un PDF. */
export const SELECTOR_ARCHIVOS = 'image/*,application/pdf,.pdf';

/** Lado mayor con el que se sube: el mismo con el que el agente lee documentos. */
export const LADO_MAXIMO = 2000;
/** Si aun así pesa demasiado, se intenta una vez más con esto. */
export const LADO_RESPALDO = 1600;
/** Miniatura que se queda en la conversación (sessionStorage): pequeña a propósito. */
export const LADO_MINIATURA = 160;

/** Lo que se acepta del teléfono antes de reducir (las fotos de cámara pesan). */
export const MAX_ORIGINAL = 25 * 1024 * 1024;
/** Tope del ERP por archivo. Un PDF no se puede reducir: este es su límite. */
export const MAX_SUBIDA = 5 * 1024 * 1024;

const CALIDAD = 0.85;
const CALIDAD_RESPALDO = 0.72;

/** El ajuste guardado como texto: solo 'false' lo apaga. */
export function adjuntosActivos(valor) {
  return String(valor ?? '').trim().toLowerCase() !== 'false';
}

/** Medidas para que el lado mayor no pase de `lado`, sin agrandar nunca. */
export function medidasReducidas(ancho, alto, lado) {
  const mayor = Math.max(ancho, alto);
  if (!mayor || mayor <= lado) return { ancho, alto };
  const f = lado / mayor;
  return { ancho: Math.max(1, Math.round(ancho * f)), alto: Math.max(1, Math.round(alto * f)) };
}

/** Bytes que ocupa un base64 (sin el prefijo data:). */
export function bytesDeBase64(b64) {
  const s = String(b64 ?? '');
  const relleno = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  return Math.floor((s.length * 3) / 4) - relleno;
}

/** «data:image/jpeg;base64,AAAA» → «AAAA». */
export function base64DeDataUrl(dataUrl) {
  const s = String(dataUrl ?? '');
  const i = s.indexOf(',');
  return i >= 0 ? s.slice(i + 1) : '';
}

/** Un PDF por su tipo o, si el sistema no lo dice, por la extensión. */
export function esPdf(archivo) {
  if (!archivo) return false;
  if (archivo.type) return archivo.type === MIME_PDF;
  return /\.pdf$/i.test(archivo.name ?? '');
}

/** Si un tipo MIME es de los que se pueden adjuntar (las imágenes se convierten a JPEG). */
export function tipoAdmitido(tipo) {
  const t = String(tipo ?? '').toLowerCase();
  return t.startsWith('image/') || t === MIME_PDF;
}

/** Si el archivo se puede adjuntar; sin tipo (algunos sistemas no lo dan) decide la extensión. */
export function archivoAdmitido(archivo) {
  if (!archivo) return false;
  if (archivo.type) return tipoAdmitido(archivo.type);
  return /\.(pdf|jpe?g|png|webp|gif|heic|heif)$/i.test(archivo.name ?? '');
}

/**
 * Qué se está arrastrando sobre el chat: 'valido' (una imagen o un PDF),
 * 'invalido' (archivos que no se pueden adjuntar) o null si no son archivos
 * (texto, un enlace…). Mientras se arrastra el navegador solo deja ver el tipo;
 * si no lo da, se acepta y el archivo se revisa al soltarlo.
 */
export function tipoArrastre(dataTransfer) {
  const tipos = Array.from(dataTransfer?.types ?? []);
  if (!tipos.includes('Files')) return null;
  const items = Array.from(dataTransfer.items ?? []).filter((i) => i.kind === 'file');
  if (!items.length) return 'valido';
  return items.some((i) => !i.type || tipoAdmitido(i.type)) ? 'valido' : 'invalido';
}

/** De lo que se soltó o pegó, el primer archivo que se puede adjuntar (o el primero, para avisar por qué no). */
export function archivoDeLista(archivos) {
  const lista = Array.from(archivos ?? []);
  return lista.find(archivoAdmitido) ?? lista[0] ?? null;
}

/**
 * Primer filtro, antes de abrir el archivo: que sea una imagen o un PDF y
 * que no sea enorme. Devuelve el aviso a mostrar o null.
 */
export function revisarArchivo(archivo) {
  if (!archivo) return null;
  if (!archivoAdmitido(archivo)) {
    return { clave: 'assistant.attachNotSupported', texto: 'Solo se pueden adjuntar imágenes (JPG, PNG o WebP) o un PDF.' };
  }
  if (esPdf(archivo) && archivo.size > MAX_SUBIDA) {
    return { clave: 'assistant.attachPdfTooBig', texto: 'El PDF pesa más de 5 MB. Adjunte uno más liviano o una foto de la factura.' };
  }
  if (archivo.size > MAX_ORIGINAL) {
    return { clave: 'assistant.attachTooBig', texto: 'La imagen pesa demasiado. Use una foto de menos de 25 MB.' };
  }
  return null;
}

/** Abre el archivo como algo dibujable, respetando la orientación de la cámara. */
async function abrir(archivo, win) {
  if (typeof win.createImageBitmap === 'function') {
    try {
      return await win.createImageBitmap(archivo, { imageOrientation: 'from-image' });
    } catch {
      // Algunos navegadores no aceptan opciones: se intenta con la imagen.
    }
  }
  const url = win.URL.createObjectURL(archivo);
  try {
    const img = new win.Image();
    img.decoding = 'async';
    await new Promise((ok, mal) => {
      img.onload = ok;
      img.onerror = () => mal(new Error('decode'));
      img.src = url;
    });
    return img;
  } finally {
    win.URL.revokeObjectURL(url);
  }
}

function dibujar(fuente, lado, calidad, doc) {
  const ancho = fuente.width ?? fuente.naturalWidth;
  const alto = fuente.height ?? fuente.naturalHeight;
  const m = medidasReducidas(ancho, alto, lado);
  const lienzo = doc.createElement('canvas');
  lienzo.width = m.ancho;
  lienzo.height = m.alto;
  const ctx = lienzo.getContext('2d');
  // JPEG no tiene transparencia: un PNG recortado queda sobre blanco, no negro.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, m.ancho, m.alto);
  ctx.drawImage(fuente, 0, 0, m.ancho, m.alto);
  return lienzo.toDataURL('image/jpeg', calidad);
}

/**
 * Reduce la foto y la deja lista para subir: JPEG de hasta 2000 px por lado,
 * más una miniatura para la burbuja del chat.
 *
 * @returns {Promise<{contentBase64: string, mimeType: string, fileName: string, miniatura: string, bytes: number}>}
 * @throws Error('decode') si el navegador no puede abrirla (p. ej. HEIC en Chrome)
 *         Error('too_big') si ni reducida cabe en el tope del ERP
 */
export async function prepararImagen(archivo, { win = window, doc = document } = {}) {
  const fuente = await abrir(archivo, win);
  try {
    let contentBase64 = base64DeDataUrl(dibujar(fuente, LADO_MAXIMO, CALIDAD, doc));
    if (bytesDeBase64(contentBase64) > MAX_SUBIDA) {
      contentBase64 = base64DeDataUrl(dibujar(fuente, LADO_RESPALDO, CALIDAD_RESPALDO, doc));
    }
    const bytes = bytesDeBase64(contentBase64);
    if (!contentBase64 || bytes > MAX_SUBIDA) throw new Error('too_big');
    const miniatura = dibujar(fuente, LADO_MINIATURA, 0.7, doc);
    const nombre = String(archivo.name || 'imagen').replace(/\.[^.]+$/, '') || 'imagen';
    return { contentBase64, mimeType: 'image/jpeg', fileName: `${nombre}.jpg`, miniatura, bytes };
  } finally {
    fuente.close?.();
  }
}

/** Base64 de bytes, por partes para no reventar la pila con un PDF de varios MB. */
export function base64DeBytes(bytes, win = globalThis) {
  let binario = '';
  const PARTE = 0x8000;
  for (let i = 0; i < bytes.length; i += PARTE) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + PARTE));
  }
  return win.btoa(binario);
}

/** «%PDF-» al inicio; la norma lo admite dentro del primer KB. */
export function firmaPdf(bytes) {
  const limite = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limite; i += 1) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) {
      return true;
    }
  }
  return false;
}

async function bytesDe(archivo) {
  if (typeof archivo.arrayBuffer === 'function') return new Uint8Array(await archivo.arrayBuffer());
  // Navegadores viejos: FileReader.
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(new Uint8Array(lector.result));
    lector.onerror = () => mal(new Error('pdf_decode'));
    lector.readAsArrayBuffer(archivo);
  });
}

/**
 * Un PDF sube tal cual (no se puede reducir): solo se revisa que de verdad
 * sea un PDF y que quepa en el tope del ERP.
 *
 * @throws Error('pdf_decode') si no es un PDF; Error('pdf_too_big') si pesa más del tope
 */
export async function prepararPdf(archivo, { win = window } = {}) {
  if (archivo.size > MAX_SUBIDA) throw new Error('pdf_too_big');
  const bytes = await bytesDe(archivo);
  if (bytes.length > MAX_SUBIDA) throw new Error('pdf_too_big');
  if (!firmaPdf(bytes)) throw new Error('pdf_decode');
  const nombre = String(archivo.name || 'factura').replace(/\.pdf$/i, '') || 'factura';
  return {
    contentBase64: base64DeBytes(bytes, win),
    mimeType: MIME_PDF,
    fileName: `${nombre}.pdf`,
    miniatura: null,
    bytes: bytes.length,
    pdf: true,
  };
}

/** Lo que haga falta según el archivo: una foto se reduce, un PDF sube tal cual. */
export function prepararAdjunto(archivo, opciones) {
  return esPdf(archivo) ? prepararPdf(archivo, opciones) : prepararImagen(archivo, opciones);
}

/** El aviso para un fallo al preparar o subir el archivo. */
export function errorAdjunto(error) {
  const m = error?.message;
  if (m === 'pdf_decode') {
    return { clave: 'assistant.attachPdfDecode', texto: 'No se pudo abrir el PDF. Revise que no esté dañado.' };
  }
  if (m === 'pdf_too_big') {
    return { clave: 'assistant.attachPdfTooBig', texto: 'El PDF pesa más de 5 MB. Adjunte uno más liviano o una foto de la factura.' };
  }
  if (m === 'decode') {
    return { clave: 'assistant.attachDecode', texto: 'No se pudo abrir la imagen. Use una foto JPG o PNG.' };
  }
  if (m === 'too_big' || error?.status === 413) {
    return { clave: 'assistant.attachTooBig', texto: 'La imagen pesa demasiado. Use una foto de menos de 25 MB.' };
  }
  return { clave: 'assistant.attachFailed', texto: 'No se pudo adjuntar el archivo. Intente de nuevo.' };
}

/** Lo que viaja en el turno: la referencia en el ERP, nunca los bytes. */
export function imagenesDelTurno(adjuntos = []) {
  return adjuntos
    .filter((a) => a?.id != null)
    .map((a) => ({ source: 'erp', ref: String(a.id), mime_type: a.mimeType ?? 'image/jpeg' }));
}
