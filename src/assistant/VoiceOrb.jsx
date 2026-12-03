// Stackline — Asistente: orbe que escucha mientras se dicta.
//
// Un círculo oscuro con tres luces (azul, verde y rosa) que giran y se mezclan.
// Con el analizador del micrófono, crece y brilla con la voz: el volumen se
// escribe en la variable CSS --nivel (0 a 1) en cada cuadro, sin pasar por el
// estado de React. Sin analizador, o con «reducir movimiento», queda quieto.
//
// Es un atajo táctil para detener: el control accesible es el botón del
// micrófono (aria-pressed), así que el orbe no entra en el orden de tabulación.
import React, { useEffect, useRef } from 'react';
import { nivelDeMuestras, suavizarNivel } from './dictado.js';

export function prefiereMenosMovimiento() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export default function VoiceOrb({ analizador = null, estado = 'escuchando', quieto = false, onClick, titulo }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    el.style.setProperty('--nivel', '0');
    if (!analizador || quieto) return undefined;
    const muestras = new Uint8Array(analizador.fftSize);
    let nivel = 0;
    let cuadro = 0;
    const paso = () => {
      analizador.getByteTimeDomainData(muestras);
      nivel = suavizarNivel(nivel, nivelDeMuestras(muestras));
      el.style.setProperty('--nivel', nivel.toFixed(3));
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [analizador, quieto]);

  return (
    <button
      ref={ref}
      type="button"
      className="voice-orb"
      data-estado={estado}
      data-reactivo={analizador && !quieto ? 'true' : 'false'}
      onClick={onClick}
      title={titulo}
      tabIndex={-1}
      aria-hidden="true"
    >
      <span className="voice-orb-core">
        <span className="voice-orb-light l1" />
        <span className="voice-orb-light l2" />
        <span className="voice-orb-light l3" />
        <span className="voice-orb-shine" />
      </span>
    </button>
  );
}
