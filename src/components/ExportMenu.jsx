// Stackline — Botón «Exportar»: Excel o PDF
//
//   <ExportMenu nombre={`usuarios-${hoyISO()}`} titulo="Usuarios" pushToast={pushToast}
//     filtros={[['Rol', 'Todos'], ['Sucursal', 'Central']]}
//     bloques={() => [{ titulo, cabeceras, filas, moneda, totales }]} />
//
// `titulo`, `filtros` y `nota` van en el encabezado, igual en todos los reportes
// (lib/encabezado.js); la empresa, la fecha y quién lo sacó se ponen solos.
// `bloques` es una función: las tablas se arman al exportar, con lo que la
// pantalla está mostrando en ese momento. Su forma está en lib/exportar.js.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { exportar } from '../lib/exportar.js';

const ANCHO = 200;
const ALTO = 106;   // dos opciones de 44 px, el margen y el borde del panel

export default function ExportMenu({ nombre, titulo, nota = '', filtros = [], firma = null, bloques, pushToast, ...boton }) {
  const { t, i18n } = useTranslation();
  const [caja, setCaja] = useState(null);     // dónde se pinta el menú; null = cerrado
  const [ocupado, setOcupado] = useState(false);
  const raiz = useRef(null);
  const panel = useRef(null);
  const abierto = caja != null;

  const alternar = () => {
    if (abierto) { setCaja(null); return; }
    const r = raiz.current.getBoundingClientRect();
    // Cuelga del botón, sin salirse de la pantalla; si abajo no cabe, abre hacia arriba.
    const cabe = window.innerHeight - r.bottom > ALTO + 8;
    const izquierda = r.left + ANCHO <= window.innerWidth - 8 ? r.left : r.right - ANCHO;
    setCaja({
      left: Math.max(8, Math.min(izquierda, window.innerWidth - ANCHO - 8)),
      top: cabe ? r.bottom + 4 : r.top - ALTO - 4,
      width: ANCHO,
    });
  };
  const enfocarBoton = () => raiz.current?.querySelector('button')?.focus();

  useEffect(() => {
    if (!abierto) return undefined;
    panel.current?.querySelector('button')?.focus();
    const cerrar = () => setCaja(null);
    const fuera = (e) => { if (!raiz.current?.contains(e.target) && !panel.current?.contains(e.target)) cerrar(); };
    document.addEventListener('pointerdown', fuera);
    // Va fijo en la pantalla: si lo de atrás se mueve, quedaría suelto.
    window.addEventListener('scroll', cerrar, true);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      window.removeEventListener('scroll', cerrar, true);
      window.removeEventListener('resize', cerrar);
    };
  }, [abierto]);

  const alTeclear = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setCaja(null); enfocarBoton(); return; }
    if (e.key === 'Tab') { setCaja(null); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const opciones = [...panel.current.querySelectorAll('button')];
    const paso = e.key === 'ArrowDown' ? 1 : -1;
    opciones[(opciones.indexOf(document.activeElement) + paso + opciones.length) % opciones.length].focus();
  };

  const elegir = async (formato) => {
    setCaja(null);
    enfocarBoton();
    setOcupado(true);
    try {
      const n = await exportar(formato, { nombre, titulo, nota, filtros, firma, idioma: i18n.language, bloques: bloques() });
      if (n) pushToast?.(t('exportar.listo', '{{n}} filas exportadas', { n: n.toLocaleString('es-GT') }), 'success');
      else pushToast?.(t('exportar.vacio', 'No hay datos que exportar'), '');
    } catch (err) {
      pushToast?.(`${t('exportar.fallo', 'No se pudo exportar:')} ${err.message}`, 'danger');
    } finally { setOcupado(false); }
  };

  return (
    <span className="export-menu" ref={raiz}>
      <Button icon="download" iconRight="expand_more" {...boton} disabled={boton.disabled || ocupado}
        aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>
        {t('common.export', 'Exportar')}
      </Button>
      {abierto && createPortal(
        <div ref={panel} className="export-menu-panel" role="menu" aria-label={t('common.export', 'Exportar')}
          style={caja} onKeyDown={alTeclear}
          // El portal sigue dentro del árbol de React: sin esto, el clic llegaría a la fila o al fondo del diálogo.
          onClick={(e) => e.stopPropagation()}>
          <button type="button" role="menuitem" className="export-menu-item" onClick={() => elegir('excel')}>
            <Icon name="table_view" size={20} />{t('exportar.excel', 'Excel (.xlsx)')}
          </button>
          <button type="button" role="menuitem" className="export-menu-item" onClick={() => elegir('pdf')}>
            <Icon name="picture_as_pdf" size={20} />{t('exportar.pdf', 'PDF (.pdf)')}
          </button>
        </div>,
        document.body,
      )}
    </span>
  );
}
