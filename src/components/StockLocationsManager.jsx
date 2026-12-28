// Configuración → Inventario → Ubicaciones: consultorios (u otros puntos) con
// existencias propias dentro de cada sucursal. La bodega de la sucursal no se
// lista: es donde queda todo lo que no tiene ubicación. Se guarda al momento,
// sin el botón general de la configuración.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import DataTable from './DataTable.jsx';
import StatusBadge from './StatusBadge.jsx';
import { createLocation, updateLocation } from '../api/inventory.js';
import { useStockLocations } from '../hooks/useOperations.js';
import { useBranches } from '../hooks/useMasters.js';
import { useTourScreen } from '../tours/TourContext.js';

const KINDS = ['consultorio', 'bodega', 'otro'];

export default function StockLocationsManager({ pushToast }) {
  const { t } = useTranslation();
  const { items: locations, loading, reload } = useStockLocations();
  const { items: branches } = useBranches();
  const [f, setF] = useState({ branchId: '', name: '', kind: 'consultorio' });
  const [busy, setBusy] = useState(false);
  // Para el recorrido guiado: lo escrito se perdería al empezarlo.
  useTourScreen({ agregandoUbicacion: Boolean(f.name.trim()) });

  const kindLabel = (k) => ({
    consultorio: t('locations.kind.consultorio', 'Consultorio'),
    bodega: t('locations.kind.bodega', 'Bodega auxiliar'),
    otro: t('locations.kind.otro', 'Otro'),
  }[k] || k);

  const agregar = async () => {
    const branchId = f.branchId || branches[0]?.id;
    if (!branchId || !f.name.trim()) {
      pushToast?.(t('locations.err.required', 'Indica la sucursal y el nombre'), 'danger');
      return;
    }
    setBusy(true);
    try {
      await createLocation({ branchId: Number(branchId), name: f.name.trim(), kind: f.kind });
      pushToast?.(t('locations.created', '«{{name}}» agregado', { name: f.name.trim() }), 'success');
      setF((x) => ({ ...x, name: '' }));
      await reload();
      useStockLocations.refresh();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const alternar = async (l) => {
    setBusy(true);
    try {
      await updateLocation(l.id, { branchId: l.branchId, name: l.name, kind: l.kind, saludResourceId: l.saludResourceId, active: !l.active });
      await reload();
      useStockLocations.refresh();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'name', header: t('locations.name', 'Nombre'), card: 'title', sortable: true },
    { key: 'branchName', header: t('inventory.headers.branch', 'Sucursal'), sortable: true },
    { key: 'kind', header: t('common.type', 'Tipo'), hideOnLaptop: true, render: (l) => kindLabel(l.kind) },
    { key: 'active', header: t('inventory.headers.status', 'Estado'), card: 'badge',
      render: (l) => (l.active
        ? <StatusBadge tone="success">{t('locations.active', 'Activo')}</StatusBadge>
        : <StatusBadge tone="neutral">{t('locations.inactive', 'Inactivo')}</StatusBadge>) },
  ];

  return (
    <div className="locations-manager">
      <p className="cfg-hint">
        {t('locations.hint', 'Cada consultorio tiene sus propias existencias, mínimos y alertas. Se reabastece desde la bodega de la sucursal en Inventario → Ajustes. Los consultorios de la agenda de Salud se agregaron solos.')}
      </p>
      <div className="form-grid">
        <div className="field">
          <label>{t('inventory.headers.branch', 'Sucursal')}</label>
          <Autocomplete value={f.branchId || branches[0]?.id || ''} onChange={(id) => setF((x) => ({ ...x, branchId: id == null ? '' : id }))}
            options={branches.map((b) => ({ id: b.id, name: b.name }))} allowClear={false}
            emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('inventory.headers.branch', 'Sucursal')} />
        </div>
        <div className="field">
          <label>{t('common.type', 'Tipo')}</label>
          <Autocomplete value={f.kind} onChange={(id) => setF((x) => ({ ...x, kind: id == null ? 'consultorio' : String(id) }))}
            options={KINDS.map((k) => ({ id: k, name: kindLabel(k) }))} allowClear={false}
            emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('common.type', 'Tipo')} />
        </div>
        <div className="field span-2">
          <label>{t('locations.name', 'Nombre')}</label>
          <div className="row gap-8">
            <input className="field-input grow" maxLength={80} value={f.name} placeholder={t('locations.namePlaceholder', 'Consultorio 3')}
              onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter') agregar(); }} />
            <Button icon="plus" variant="tonal" onClick={agregar} disabled={busy}>{t('locations.add', 'Agregar')}</Button>
          </div>
        </div>
      </div>
      <DataTable
        rowKey={(l) => l.id}
        columns={columns}
        rows={locations}
        loading={loading}
        density="compact"
        actions={(l) => (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => alternar(l)}>
            {l.active ? t('locations.deactivate', 'Desactivar') : t('locations.activate', 'Activar')}
          </Button>
        )}
        empty={t('locations.empty', 'Sin consultorios: todo está en la bodega de cada sucursal.')}
        emptyIcon="box"
      />
    </div>
  );
}
