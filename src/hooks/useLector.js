// Reconoce un lector de códigos: es un teclado que escribe el código completo de
// golpe, mucho más rápido que una persona. Casi todos mandan Enter al final; si
// el lector no lo manda, el código se da por terminado cuando deja de escribir.
import { useCallback, useEffect, useRef } from 'react';

/** Lo más que tarda un lector entre un carácter y otro. Una persona rápida ronda los 80 ms. */
const ENTRE_TECLAS = 50;
const SILENCIO = 120;
const MINIMO = 6;

/**
 * @param {(codigo: string, conEnter: boolean) => void} onCodigo
 * @returns {(e: KeyboardEvent) => boolean} para `onKeyDown`; verdadero si ese Enter lo mandó el lector
 */
export function useLector(onCodigo) {
  const avisar = useRef(onCodigo);
  useEffect(() => { avisar.current = onCodigo; });
  const rafaga = useRef({ texto: '', ultima: 0, reloj: 0 });
  useEffect(() => () => clearTimeout(rafaga.current.reloj), []);

  return useCallback((e) => {
    const r = rafaga.current;
    // Para las mayúsculas el lector también «presiona» Shift.
    if (e.key === 'Shift') return false;
    clearTimeout(r.reloj);
    const seguida = e.timeStamp - r.ultima <= ENTRE_TECLAS;
    if (e.key === 'Enter' && seguida && r.texto.length >= MINIMO) {
      const codigo = r.texto;
      r.texto = '';
      avisar.current(codigo, true);
      return true;
    }
    // Dejar una tecla presionada también va rápido, y no es un lector.
    if (e.key?.length !== 1 || e.repeat || e.ctrlKey || e.metaKey || e.altKey) { r.texto = ''; return false; }
    r.texto = seguida ? r.texto + e.key : e.key;
    r.ultima = e.timeStamp;
    if (r.texto.length >= MINIMO) {
      r.reloj = setTimeout(() => {
        const codigo = r.texto;
        r.texto = '';
        avisar.current(codigo, false);
      }, SILENCIO);
    }
    return false;
  }, []);
}
