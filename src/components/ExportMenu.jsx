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
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ActionMenu from './ActionMenu.jsx';
import { exportar } from '../lib/exportar.js';

export default function ExportMenu({ nombre, titulo, nota = '', filtros = [], firma = null, bloques, pushToast, ...boton }) {
  const { t, i18n } = useTranslation();
  const [ocupado, setOcupado] = useState(false);

  const elegir = async (formato) => {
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
    <ActionMenu className="export-menu" width={200} icon="download" iconRight="expand_more" {...boton} disabled={boton.disabled || ocupado}
      items={[
        { icon: 'table_view', label: t('exportar.excel', 'Excel (.xlsx)'), onClick: () => elegir('excel') },
        { icon: 'picture_as_pdf', label: t('exportar.pdf', 'PDF (.pdf)'), onClick: () => elegir('pdf') },
      ]}>
      {t('common.export', 'Exportar')}
    </ActionMenu>
  );
}
