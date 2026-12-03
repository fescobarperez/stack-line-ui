// Visor de PDF a pantalla completa, con la misma barra que el de imágenes
// (ImageViewer.jsx). El PDF se muestra con el visor del navegador dentro de un
// marco; «Abrir en otra pestaña» sirve donde el marco no lo muestra (Chrome en
// Android) o para imprimirlo y descargarlo. Va en un portal sobre el body.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';

export default function PdfViewer({ src, title, onClose }) {
  const { t } = useTranslation();
  const closeRef = useRef(null);
  const barRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCloseRef.current?.(); }
      else if (e.key === 'Tab') {
        // El foco no sale de la barra mientras está abierto.
        const destinos = [...barRef.current.querySelectorAll('button, a')];
        const i = destinos.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        destinos[(i + (e.shiftKey ? destinos.length - 1 : 1) + destinos.length) % destinos.length].focus();
      }
    };
    document.addEventListener('keydown', tecla, true);
    // Sin scroll de la página mientras está abierto; el foco vuelve a quien lo abrió.
    const origen = document.activeElement;
    const overflowPrevio = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', tecla, true);
      document.documentElement.style.overflow = overflowPrevio;
      if (origen && origen.isConnected && typeof origen.focus === 'function') {
        try { origen.focus(); } catch { /* nada */ }
      }
    };
  }, []);

  const etiqueta = title || t('pdfViewer.title', 'Documento PDF');
  return createPortal(
    <div className="img-viewer" role="dialog" aria-modal="true" aria-label={etiqueta}>
      <div className="img-viewer-bar" ref={barRef}>
        <span className="img-viewer-title">{title || ''}</span>
        <div className="img-viewer-tools">
          <a href={src} target="_blank" rel="noopener noreferrer"
            title={t('pdfViewer.open', 'Abrir en otra pestaña')} aria-label={t('pdfViewer.open', 'Abrir en otra pestaña')}>
            <Icon name="open_in_new" size={20} />
          </a>
          <button type="button" ref={closeRef} title={t('imageViewer.close', 'Cerrar')} aria-label={t('imageViewer.close', 'Cerrar')}
            onClick={() => onCloseRef.current?.()}>✕</button>
        </div>
      </div>
      <iframe className="img-viewer-pdf" src={src} title={etiqueta} />
    </div>,
    document.body,
  );
}
