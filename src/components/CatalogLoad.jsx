// Inventario → Cargar catálogo: miles de productos desde un Excel o CSV.
//
// Se lee aquí, lo revisa el ERP y hasta que se acepta no cambia nada. Se guarda por
// bloques: si se corta (se cerró la pestaña, se fue la luz), la carga queda a medias
// en la lista de abajo y «Continuar» sigue donde iba.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DataTable from './DataTable.jsx';
import Icon from './Icon.jsx';
import SlideIndicator from './SlideIndicator.jsx';
import StatCard from './StatCard.jsx';
import { catalogLoadRows, discardCatalogLoad, listCatalogLoads, reviewCatalogLoad, saveCatalogLoad } from '../api/catalogLoad.js';
import { MAX_FILAS, descargarErrores, descargarPlantilla, leerCatalogo, tituloDe } from '../lib/cargaCatalogo.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const N = (v) => Number(v || 0).toLocaleString('es-GT');
const cuando = (v) => new Date(v).toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' });
const COLOR = { create: 'success', update: 'info', same: 'neutral', error: 'danger', review: 'warning', saving: 'warning', done: 'success' };

/** @param {{branches: object[], pushToast: Function, onBack: () => void, onLoaded: () => void}} props */
export default function CatalogLoad({ branches, pushToast, onBack, onLoaded }) {
  const { t } = useTranslation();
  const [archivo, setArchivo] = useState(null);   // lo que se leyó, para revisarlo otra vez con otra sucursal
  const [sucursal, setSucursal] = useState(null);
  const [carga, setCarga] = useState(null);
  const [previas, setPrevias] = useState([]);
  const [trabajo, setTrabajo] = useState('');      // '' | 'reading' | 'reviewing' | 'saving' | 'discarding'
  const [falla, setFalla] = useState('');
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const activas = branches.filter((b) => b.status === 'active');
  const destino = sucursal ?? activas[0]?.id ?? null;
  const verPrevias = useCallback(() => {
    listCatalogLoads().then((r) => { if (vivo.current) setPrevias(Array.isArray(r) ? r : []); }).catch(() => {});
  }, []);
  useEffect(() => { if (!carga) verPrevias(); }, [carga, verPrevias]);

  /** Hace algo largo diciendo qué; lo que falle se queda escrito en la pantalla. */
  const hacer = async (que, trabajoDe) => {
    setTrabajo(que);
    setFalla('');
    try { await trabajoDe(); } catch (e) {
      if (vivo.current) setFalla(e.message);
    } finally {
      if (vivo.current) setTrabajo('');
    }
  };
  const revisar = async (leido, branchId) => {
    setTrabajo('reviewing');
    const r = await reviewCatalogLoad({ fileName: leido.nombre, branchId, fields: leido.campos, rows: leido.filas });
    if (vivo.current) setCarga(r);
  };
  const elegir = (file) => hacer('reading', async () => {
    const leido = { nombre: file.name.slice(0, 200), ...await leerCatalogo(file) };
    setArchivo(leido);
    await revisar(leido, destino);
  });
  const cambiarSucursal = (elegida) => {
    const id = Number(elegida);   // el selector la entrega como texto
    if (!id || id === destino) return;
    setSucursal(id);
    if (carga) hacer('reviewing', () => revisar(archivo, id));
  };
  const guardar = () => hacer('saving', async () => {
    let actual = carga;
    while (vivo.current && actual.status !== 'done') {
      // eslint-disable-next-line no-await-in-loop
      actual = await saveCatalogLoad(actual.id);
      if (vivo.current) setCarga(actual);
    }
    if (actual.status !== 'done') return;
    pushToast?.(t('catalogLoad.doneToast', 'Catálogo cargado'), 'success');
    onLoaded?.();
  });
  const otra = () => { setCarga(null); setArchivo(null); setFalla(''); };
  const descartar = () => hacer('discarding', async () => { await discardCatalogLoad(carga.id); otra(); });

  return (
    <div className="page cat-load">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('catalogLoad.title', 'Cargar catálogo')}</h1>
          <div className="page-subtitle">{t('catalogLoad.subtitle', 'Crea y actualiza muchos productos a la vez desde un Excel o CSV.')}</div>
        </div>
        <div className="page-head-actions">
          <Button icon="arrow_back" onClick={onBack} disabled={trabajo === 'saving'}>{t('catalogLoad.back', 'Volver a Inventario')}</Button>
        </div>
      </div>

      {falla && <div className="alert cat-load-error" role="alert"><Icon name="alert" size={18} /><span>{falla}</span></div>}

      {!carga ? (
        <>
          <Elegir t={t} activas={activas} destino={destino} onSucursal={cambiarSucursal} trabajo={trabajo} onArchivo={elegir} />
          {previas.length > 0 && <Previas t={t} cargas={previas} onAbrir={(c) => { setFalla(''); setCarga(c); }} />}
        </>
      ) : (
        <Revision key={`${carga.id}`} t={t} carga={carga} ignoradas={archivo?.ignoradas ?? []} trabajo={trabajo} pushToast={pushToast}
          activas={activas} onSucursal={archivo && carga.status === 'review' && activas.length > 1 ? cambiarSucursal : null}
          onGuardar={guardar} onDescartar={descartar} onOtra={otra} onBack={onBack} />
      )}
    </div>
  );
}

// ── Elegir el archivo ────────────────────────────────────────────────────────

function Elegir({ t, activas, destino, onSucursal, trabajo, onArchivo }) {
  const input = useRef(null);
  const [encima, setEncima] = useState(false);
  const ocupado = Boolean(trabajo);
  return (
    <div className="cat-load-steps">
      <section className="card cat-load-step">
        <h3>{t('catalogLoad.step1', '1. Llena la plantilla')}</h3>
        <p className="cfg-hint">{t('catalogLoad.step1Hint', 'Trae las columnas listas y una hoja que explica cada una. Si ya tienes un archivo de otro sistema, súbelo tal cual: reconozco los títulos más comunes.')}</p>
        <Button icon="download" onClick={descargarPlantilla}>{t('catalogLoad.template', 'Descargar plantilla')}</Button>
      </section>
      <section className="card cat-load-step">
        <h3>{t('catalogLoad.step2', '2. Sube tu archivo')}</h3>
        {activas.length > 1 && (
          <div className="field">
            <label>{t('catalogLoad.branch', 'Sucursal donde entra la existencia inicial')}</label>
            <Autocomplete value={destino} onChange={onSucursal} options={activas.map((b) => ({ id: b.id, name: b.name }))} disabled={ocupado}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('catalogLoad.branch', 'Sucursal donde entra la existencia inicial')} />
          </div>
        )}
        <button type="button" className={`cat-load-drop${encima ? ' is-over' : ''}`} disabled={ocupado || destino == null} onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); if (!ocupado) setEncima(true); }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files?.[0]; if (f && !ocupado) onArchivo(f); }}>
          <Icon name={ocupado ? 'hourglass_empty' : 'upload'} size={28} />
          <strong>{trabajo === 'reading' ? t('catalogLoad.reading', 'Leyendo el archivo…')
            : trabajo === 'reviewing' ? t('catalogLoad.reviewing', 'Revisando los productos…')
              : t('catalogLoad.choose', 'Elige el archivo o arrástralo aquí')}</strong>
          <span className="cfg-hint">{t('catalogLoad.limits', 'Excel (.xlsx) o CSV, hasta {{max}} productos', { max: N(MAX_FILAS) })}</span>
        </button>
        <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.csv,.txt,text/csv" aria-label={t('catalogLoad.file', 'Archivo del catálogo')}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onArchivo(f); }} />
        <p className="cfg-hint">{t('catalogLoad.nothingSaved', 'Primero te digo qué cambiaría. No se guarda nada hasta que lo aceptes.')}</p>
      </section>
    </div>
  );
}

const nombreDeEstado = (t) => ({
  review: t('catalogLoad.status.review', 'Sin guardar'), saving: t('catalogLoad.status.saving', 'A medias'), done: t('catalogLoad.status.done', 'Cargado'),
});

function Previas({ t, cargas, onAbrir }) {
  const estado = nombreDeEstado(t);
  const columnas = [
    { key: 'createdAt', header: t('common.date', 'Fecha'), card: 'subtitle', render: (c) => cuando(c.createdAt) },
    { key: 'fileName', header: t('catalogLoad.fileName', 'Archivo'), card: 'title', render: (c) => <span className="nm">{c.fileName}</span> },
    { key: 'userName', header: t('common.user', 'Usuario'), hideOnTablet: true, render: (c) => c.userName || '—' },
    { key: 'branchName', header: t('common.branch', 'Sucursal'), hideOnTablet: true },
    { key: 'creates', header: t('catalogLoad.new', 'Nuevos'), align: 'right', render: (c) => N(c.creates) },
    { key: 'updates', header: t('catalogLoad.updated', 'Se actualizan'), align: 'right', render: (c) => N(c.updates) },
    { key: 'errors', header: t('catalogLoad.withError', 'Con error'), align: 'right', render: (c) => N(c.errors) },
    { key: 'status', header: t('common.status', 'Estado'), align: 'center', card: 'badge', render: (c) => <span className={`badge-m3 ${COLOR[c.status]}`}>{estado[c.status]}</span> },
    { key: 'abrir', header: '', align: 'right', card: 'amount', render: (c) => (
      <Button size="sm" variant={c.status === 'saving' ? 'accent' : undefined} onClick={() => onAbrir(c)}>
        {c.status === 'saving' ? t('catalogLoad.resume', 'Continuar') : t('catalogLoad.view', 'Ver')}
      </Button>
    ) },
  ];
  return (
    <section className="card cat-load-history">
      <div className="card-head"><h3>{t('catalogLoad.previous', 'Últimas cargas')}</h3></div>
      <DataTable rowKey={(c) => c.id} columns={columnas} rows={cargas} sortable={false} cards="tablet" />
    </section>
  );
}

// ── Lo que pasaría, lo que va y lo que pasó ──────────────────────────────────

function Revision({ t, carga, ignoradas, trabajo, pushToast, activas, onSucursal, onGuardar, onDescartar, onOtra, onBack }) {
  // El ERP no manda las listas vacías.
  const { status, newCategories = [], newUnits = [] } = carga;
  const guardando = trabajo === 'saving';
  const porGuardar = carga.creates + carga.updates;
  const [bajando, setBajando] = useState(false);
  const bajarErrores = async () => {
    setBajando(true);
    try {
      const r = await catalogLoadRows(carga.id, { kind: 'error', size: MAX_FILAS });
      descargarErrores(carga.fileName, r?.content ?? []);
    } catch (e) {
      pushToast?.(e.message, 'danger');
    } finally { setBajando(false); }
  };
  // Con decenas de categorías nuevas la lista taparía lo demás: van las primeras y cuántas faltan.
  const nombrar = (nombres) => (nombres.length <= 8 ? nombres.join(', ')
    : t('catalogLoad.andMore', '{{names}} y {{total}} más', { names: nombres.slice(0, 8).join(', '), total: N(nombres.length - 8) }));
  const avisos = [
    ignoradas.length > 0 && t('catalogLoad.ignored', 'No reconocí estas columnas y no se cargan: {{columns}}.', { columns: nombrar(ignoradas) }),
    newCategories.length > 0 && (status === 'done'
      ? t('catalogLoad.categoriesDone', 'Categorías nuevas: {{names}}.', { names: nombrar(newCategories) })
      : t('catalogLoad.categories', 'Se crearán estas categorías: {{names}}.', { names: nombrar(newCategories) })),
    newUnits.length > 0 && t('catalogLoad.units', 'Estas unidades no están en Unidades de Medida: {{names}}. Revisa que no sean un error al escribir.', { names: nombrar(newUnits) }),
    carga.stockSkipped > 0 && t('catalogLoad.skipped', '{{total}} productos traen existencia que no entra, casi siempre porque ya tienen movimientos en {{branch}}. Se corrige con un conteo o un ajuste.', { count: carga.stockSkipped, total: N(carga.stockSkipped), branch: carga.branchName }),
  ].filter(Boolean);

  return (
    <>
      <section className="card cat-load-summary">
        <div className="cat-load-file">
          <Icon name={status === 'done' ? 'check' : 'description'} size={22} />
          <div>
            <strong>{status === 'done' ? t('catalogLoad.doneTitle', 'Catálogo cargado')
              : status === 'saving' && !guardando ? t('catalogLoad.halfTitle', 'Esta carga quedó a medias')
                : guardando ? t('catalogLoad.savingTitle', 'Guardando…') : t('catalogLoad.reviewTitle', 'Esto es lo que va a pasar')}</strong>
            <span className="muted">{carga.fileName} · {t('catalogLoad.rowCount', '{{total}} filas', { count: carga.rows, total: N(carga.rows) })}</span>
          </div>
        </div>
        {(guardando || status === 'saving') && (
          <div className="cat-load-progress">
            <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={porGuardar} aria-valuenow={carga.saved}
              aria-label={t('catalogLoad.savingTitle', 'Guardando…')}><i style={{ width: `${porGuardar ? (carga.saved / porGuardar) * 100 : 0}%` }} /></div>
            <span className="muted">{t('catalogLoad.progress', '{{saved}} de {{total}} productos', { saved: N(carga.saved), total: N(porGuardar) })}
              {guardando && ` · ${t('catalogLoad.dontClose', 'no cierres esta ventana')}`}</span>
          </div>
        )}
        <div className="stat-grid">
          <StatCard icon="plus" tone="ter" label={status === 'done' ? t('catalogLoad.created', 'Creados') : t('catalogLoad.new', 'Nuevos')} value={N(carga.creates)} />
          <StatCard icon="sync" tone="pri" label={status === 'done' ? t('catalogLoad.updatedDone', 'Actualizados') : t('catalogLoad.updated', 'Se actualizan')} value={N(carga.updates)}
            foot={carga.same > 0 ? t('catalogLoad.sameFoot', '{{total}} ya estaban igual', { count: carga.same, total: N(carga.same) }) : null} />
          <StatCard icon="alert" tone="err" label={t('catalogLoad.withError', 'Con error')} value={N(carga.errors)} valueColor={carga.errors ? 'var(--danger)' : null}
            foot={carga.errors > 0 ? t('catalogLoad.errorsFoot', 'No se cargan') : null} />
          <StatCard icon="box" tone="sec" label={t('catalogLoad.opening', 'Existencia inicial')} value={Q(carga.openingValue)}
            foot={carga.openingProducts > 0 ? t('catalogLoad.openingFoot', '{{total}} productos en {{branch}}', { count: carga.openingProducts, total: N(carga.openingProducts), branch: carga.branchName }) : t('catalogLoad.noOpening', 'Ninguna entra')} />
        </div>
        {onSucursal && (
          <div className="field cat-load-branch">
            <label>{t('catalogLoad.branch', 'Sucursal donde entra la existencia inicial')}</label>
            <Autocomplete value={carga.branchId} onChange={onSucursal} options={activas.map((b) => ({ id: b.id, name: b.name }))} disabled={Boolean(trabajo)}
              allowClear={false} emptyText={t('common.noResults', 'Sin coincidencias')} aria-label={t('catalogLoad.branch', 'Sucursal donde entra la existencia inicial')} />
          </div>
        )}
        {avisos.length > 0 && <ul className="cat-load-notes">{avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
        {status === 'review' && porGuardar === 0 && (
          <p className="cat-load-nothing">{carga.errors > 0 ? t('catalogLoad.onlyErrors', 'No hay nada que guardar: corrige las filas con error y vuelve a subir el archivo.')
            : t('catalogLoad.nothingNew', 'Todo está igual que en tu catálogo: no hay nada que guardar.')}</p>
        )}
        <div className="cat-load-actions">
          {carga.errors > 0 && <Button icon="download" onClick={bajarErrores} disabled={bajando || guardando}>{t('catalogLoad.downloadErrors', 'Descargar filas con error')}</Button>}
          <div className="cat-load-main">
            {status === 'review' && <Button variant="ghost" onClick={onDescartar} disabled={Boolean(trabajo)}>{t('catalogLoad.discard', 'Descartar')}</Button>}
            {status !== 'review' && !guardando && <Button variant={status === 'done' ? undefined : 'ghost'} onClick={onOtra}>{status === 'done' ? t('catalogLoad.another', 'Cargar otro archivo') : t('common.back', 'Atrás')}</Button>}
            {status === 'review' && porGuardar > 0 && (
              <Button variant="accent" icon="check" onClick={onGuardar} disabled={Boolean(trabajo)}>{guardando ? t('common.saving', 'Guardando…') : t('catalogLoad.confirm', 'Cargar {{total}} productos', { count: porGuardar, total: N(porGuardar) })}</Button>
            )}
            {status === 'saving' && <Button variant="accent" icon="check" onClick={onGuardar} disabled={Boolean(trabajo)}>{guardando ? t('common.saving', 'Guardando…') : t('catalogLoad.resume', 'Continuar')}</Button>}
            {status === 'done' && <Button variant="accent" onClick={onBack}>{t('catalogLoad.seeProducts', 'Ver productos')}</Button>}
          </div>
        </div>
      </section>
      {!guardando && <Filas t={t} carga={carga} />}
    </>
  );
}

/** Las filas del archivo, por lo que pasa con cada una. Se abre en lo que hay que mirar primero. */
function Filas({ t, carga }) {
  const grupos = [
    ['error', t('catalogLoad.withError', 'Con error'), carga.errors],
    ['note', t('catalogLoad.withNote', 'Con aviso'), carga.notes],
    ['create', t('catalogLoad.new', 'Nuevos'), carga.creates],
    ['update', t('catalogLoad.updated', 'Se actualizan'), carga.updates],
    ['same', t('catalogLoad.same', 'Sin cambios'), carga.same],
  ].filter(([, , cuantas]) => cuantas > 0);
  const [elegido, setElegido] = useState(null);
  const cual = grupos.some(([k]) => k === elegido) ? elegido : grupos[0]?.[0];
  const [vista, setVista] = useState({ page: 0, pageSize: 25 });
  const [datos, setDatos] = useState({ items: [], total: 0, loading: true, error: '' });
  const version = `${carga.id}:${carga.status}:${carga.saved}:${carga.errors}:${carga.branchId}`;
  useEffect(() => {
    if (!cual) return undefined;
    let vigente = true;
    setDatos((d) => ({ ...d, loading: true, error: '' }));
    catalogLoadRows(carga.id, { kind: cual, page: vista.page, size: vista.pageSize })
      .then((r) => { if (vigente) setDatos({ items: r?.content ?? [], total: r?.totalSize ?? 0, loading: false, error: '' }); })
      .catch((e) => { if (vigente) setDatos({ items: [], total: 0, loading: false, error: e.message }); });
    return () => { vigente = false; };
  }, [version, carga.id, cual, vista]);
  if (!cual) return null;

  const accion = {
    create: t('catalogLoad.action.create', 'Nuevo'), update: t('catalogLoad.action.update', 'Se actualiza'),
    same: t('catalogLoad.action.same', 'Igual'), error: t('catalogLoad.action.error', 'Error'),
  };
  const celda = (campo) => (f) => f.cells?.[campo] ?? '';
  const columnas = [
    { key: 'row', header: t('catalogLoad.row', 'Fila'), align: 'right', mono: true },
    { key: 'sku', header: tituloDe('sku'), mono: true, card: 'subtitle', render: celda('sku') },
    { key: 'name', header: tituloDe('name'), card: 'title', render: (f) => <span className="nm">{f.cells?.name || f.cells?.sku || '—'}</span> },
    { key: 'price', header: tituloDe('price'), align: 'right', render: celda('price') },
    { key: 'cost', header: tituloDe('cost'), align: 'right', hideOnTablet: true, render: celda('cost') },
    { key: 'stock', header: tituloDe('stock'), align: 'right', hideOnTablet: true, render: celda('stock') },
    { key: 'action', header: t('common.status', 'Estado'), align: 'center', card: 'badge', render: (f) => <span className={`badge-m3 ${COLOR[f.action]}`}>{accion[f.action]}</span> },
    { key: 'detail', header: t('catalogLoad.detail', 'Detalle'), render: (f) => <span className="cat-load-detail">{f.message || f.note || ''}</span> },
  ];
  return (
    <section className="card cat-load-rows">
      <div className="slide-seg">
        {grupos.map(([k, nombre, cuantas]) => (
          <button key={k} type="button" className={`chip ${cual === k ? 'active' : ''}`} onClick={() => { setElegido(k); setVista((v) => ({ ...v, page: 0 })); }}>
            {nombre} <span className="count">{N(cuantas)}</span>
          </button>
        ))}
        <SlideIndicator />
      </div>
      <DataTable rowKey={(f) => f.row} columns={columnas} rows={datos.items} loading={datos.loading} density="compact" sortable={false} cards="tablet"
        empty={datos.error || t('common.noResults', 'Sin coincidencias')}
        remote={{ total: datos.total, page: vista.page, pageSize: vista.pageSize, sort: null, onChange: (c) => setVista((v) => ({ ...v, ...c })) }} />
    </section>
  );
}
