// HistorialParcial — avisa que la pantalla solo tiene lo más reciente de un
// historial largo, y trae el tramo anterior. Con todo cargado no pinta nada.
import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';

export default function HistorialParcial({ mostrados, total, loading = false, onMas }) {
  const { t } = useTranslation();
  if (!(total > mostrados)) return null;
  return (
    <div className="cfg-note info historial-parcial" role="status">
      <span>
        {t('common.partialHistory', 'Se muestran los {{n}} más recientes de {{total}}. Los totales, filtros y búsquedas solo cuentan esos.',
          { n: mostrados.toLocaleString('es-GT'), total: total.toLocaleString('es-GT') })}
      </span>
      <Button size="sm" disabled={loading} onClick={onMas}>
        {loading ? t('common.loading', 'Cargando...') : t('common.loadMore', 'Cargar más')}
      </Button>
    </div>
  );
}
