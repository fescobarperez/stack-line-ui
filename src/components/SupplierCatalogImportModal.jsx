import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import DataTable from './DataTable.jsx';
import CrawlerImportAnimation, { labelForStatus } from './CrawlerImportAnimation.jsx';
import CategoryScopePicker from './CategoryScopePicker.jsx';
import SupplierWebsiteInlineForm from './SupplierWebsiteInlineForm.jsx';
import styles from './SupplierCatalogImportModal.module.css';
import { listSupplierWebsites, listCatalogImportBatches, listPendingCatalogImportBatches, startSupplierWebsiteCrawl, getCrawlRun, getCatalogImportBatch, deleteCatalogImport, previewCatalogImport, approveCatalogImport, rejectCatalogImport, applyCatalogImport, saveCatalogImportProgress, excludeCatalogImportItem } from '../api/supplierIngestion.js';
import { parseCatalogCsv } from '../lib/catalogImportCsv.js';
import { useTranslation } from 'react-i18next';
import { estadoDe } from '../lib/estados.js';

const price = (value) => value == null ? '—'
  : `Q ${Number(value).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatElapsed = (seconds) => {
  if (seconds == null) return '—';
  const total = Math.max(0, Math.round(Number(seconds)));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
};

const formatHeartbeat = (epochSeconds) => {
  if (epochSeconds == null) return '—';
  const date = new Date(Number(epochSeconds) * 1000);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString();
};

const confidence = (item) => {
  const rawValue = item?.confidence?.match ?? item?.confidence;
  const numericValue = Number(rawValue);
  if (!Number.isFinite(numericValue)) return '—';
  const percentage = Math.max(0, Math.min(1, numericValue)) * 100;
  return `${Math.round(percentage)}%`;
};

export default function SupplierCatalogImportModal({ suppliers, initialSupplierId, onClose, pushToast }) {
  const { t } = useTranslation();
  const [supplierId, setSupplierId] = useState(initialSupplierId != null ? String(initialSupplierId) : '');
  const [websiteId, setWebsiteId] = useState('');
  const [websites, setWebsites] = useState([]);
  const [websitesLoading, setWebsitesLoading] = useState(false);
  const [showWebsiteForm, setShowWebsiteForm] = useState(false);
  const [pendingBatches, setPendingBatches] = useState([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [mode, setMode] = useState('csv');
  const [categoryUrl, setCategoryUrl] = useState('');
  const [maxPages, setMaxPages] = useState('');
  const [categoryScope, setCategoryScope] = useState(null);
  const [categoryResume, setCategoryResume] = useState(null);
  const [categoryDiscoveryRequest, setCategoryDiscoveryRequest] = useState(0);
  const [categoryDiscoveryPhase, setCategoryDiscoveryPhase] = useState('idle');
  const [file, setFile] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [crawlResult, setCrawlResult] = useState(null);
  const [crawlRunId, setCrawlRunId] = useState(null);
  const [batch, setBatch] = useState(null);
  const [dirtyDecisions, setDirtyDecisions] = useState({});
  const [savingProgress, setSavingProgress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirtyDecisionsRef = useRef({});
  const savingProgressRef = useRef(false);
  const pollInFlightRef = useRef(false);

  useEffect(() => {
    setWebsiteId('');
    setShowWebsiteForm(false);
    if (!supplierId) {
      setWebsites([]);
      setWebsitesLoading(false);
      return undefined;
    }
    let active = true;
    setWebsitesLoading(true);
    listSupplierWebsites(supplierId).then((rows) => {
      if (!active) return;
      const nextWebsites = Array.isArray(rows) ? rows : [];
      setWebsites(nextWebsites);
      setShowWebsiteForm(nextWebsites.length === 0);
    }).catch((err) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setWebsitesLoading(false);
    });
    return () => { active = false; };
  }, [supplierId]);


  useEffect(() => {
    console.info('[catalog-import] supplier website changed', { supplierId, websiteId });
    setPendingBatches([]);
    setCategoryResume(null);
    if (!websiteId) return undefined;
    let active = true;
    setPendingLoading(true);
    console.info('[catalog-import] loading pending proposals', { websiteId });
    const timeout = window.setTimeout(() => {
      if (!active) return;
      active = false;
      setPendingLoading(false);
      setError(t('catalogImport.laBusquedaDePropuestasTardoDemasiado', 'La búsqueda de propuestas tardó demasiado. Verifica que el backend esté respondiendo y vuelve a seleccionar el sitio.'));
    }, 15000);
    listPendingCatalogImportBatches(websiteId, { silent: true }).then((rows) => {
      if (!active) return;
      const pending = Array.isArray(rows) ? rows : [];
      console.info('[catalog-import] pending proposals loaded', { websiteId, count: pending.length });
      setPendingBatches(pending);
    }).catch((err) => {
      console.error('[catalog-import] pending proposals request failed', { websiteId, message: err?.message, status: err?.status });
      if (active) setError(t('catalogImport.noSePudieronCargarLasPropuestas', 'No se pudieron cargar las propuestas pendientes: {{message}}', { message: err.message }));
    }).finally(() => {
      window.clearTimeout(timeout);
      if (active) setPendingLoading(false);
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [websiteId]);
  const crawlStorageKey = websiteId ? `stackline:crawl-run:${websiteId}` : null;

  useEffect(() => {
    if (!crawlStorageKey || batch) return undefined;
    const stored = window.localStorage.getItem(crawlStorageKey);
    if (stored) {
      setCrawlRunId(Number(stored));
      setBusy(true);
    }
    return undefined;
  }, [crawlStorageKey, batch]);

  useEffect(() => {
    if (!crawlRunId || batch) return undefined;
    let active = true;
    const terminalStatuses = ['completed', 'execution_failed', 'quality_failed', 'failed', 'cancelled'];
    const clearRun = () => {
      setBusy(false);
      if (crawlStorageKey) window.localStorage.removeItem(crawlStorageKey);
      setCrawlRunId(null);
    };
    const loadCompletedBatch = async (current) => {
      let completedBatch = current.importBatchId
        ? await getCatalogImportBatch(current.importBatchId, { silent: true })
        : null;
      if (!completedBatch) {
        const rows = await listCatalogImportBatches({ silent: true });
        completedBatch = (Array.isArray(rows) ? rows : []).find((row) =>
          row.status === 'preview' && Number(row.crawlRunId) === Number(current.crawlRunId));
      }
      if (!active) return;
      if (!completedBatch) {
        setError(t('catalogImport.elCrawlingTerminoPeroNoSe', 'El crawling terminó, pero no se encontró su propuesta de importación. Revisa el listado de importaciones.'));
        clearRun();
        return;
      }
      setBatch(completedBatch);
      setDirtyDecisions({});
      clearRun();
      pushToast?.(t('catalogImport.crawlingTerminadoProductosExtraidos', 'Crawling terminado: {{productsExtracted}} productos extraídos', { productsExtracted: current.productsExtracted }), 'success');
    };
    const poll = async () => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      let current = null;
      try {
        current = await getCrawlRun(crawlRunId, { silent: true });
        if (!active) return;
        setCrawlResult(current);
        if (current.status === 'completed') {
          await loadCompletedBatch(current);
        } else if (terminalStatuses.includes(current.status)) {
          setError(current.errorMessage || current.qualityReport?.error?.message || t('catalogImport.elCrawlingNoPudoCompletarseRevisa', 'El crawling no pudo completarse. Revisa el resultado de calidad.'));
          clearRun();
        }
      } catch (err) {
        if (!active) return;
        setError(err.message);
        // No dejar la UI en el estado de crawling si el servidor ya marcó la corrida como terminal.
        if (current && terminalStatuses.includes(current.status)) clearRun();
      } finally {
        pollInFlightRef.current = false;
      }
    };
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [crawlRunId, batch, crawlStorageKey, pushToast]);

  const supplierOptions = useMemo(() => (suppliers || []).map((supplier) => ({
    id: String(supplier.id), name: supplier.name,
  })), [suppliers]);
  const websiteOptions = useMemo(() => websites.map((website) => ({
    id: String(website.id), name: `${website.name} · ${website.baseUrl}`,
  })), [websites]);
  const websiteCreated = (website) => {
    setWebsites((current) => [...current.filter((item) => item.id !== website.id), website]
      .sort((left, right) => left.name.localeCompare(right.name)));
    setWebsiteId(String(website.id));
    setShowWebsiteForm(false);
    setError('');
  };
  const dirtyCount = Object.keys(dirtyDecisions).length;

  useEffect(() => {
    dirtyDecisionsRef.current = dirtyDecisions;
  }, [dirtyDecisions]);

  const saveProgress = useCallback(async ({ notify = false } = {}) => {
    if (!batch || savingProgressRef.current) return true;
    const snapshot = dirtyDecisionsRef.current;
    const decisions = Object.values(snapshot);
    if (!decisions.length) return true;
    savingProgressRef.current = true;
    setSavingProgress(true);
    setError('');
    try {
      const response = await saveCatalogImportProgress(batch.id, decisions);
      setBatch(response);
      setDirtyDecisions((current) => Object.fromEntries(
        Object.entries(current).filter(([itemId, decision]) =>
          JSON.stringify(decision) !== JSON.stringify(snapshot[itemId]))
      ));
      if (notify) pushToast?.(t('catalogImport.progresoGuardado', 'Progreso guardado'), 'success');
      return true;
    } catch (err) {
      setError(t('catalogImport.noSePudoGuardarElProgreso', 'No se pudo guardar el progreso: {{message}}', { message: err.message }));
      return false;
    } finally {
      savingProgressRef.current = false;
      setSavingProgress(false);
    }
  }, [batch, pushToast, t]);

  useEffect(() => {
    if (!batch || !dirtyCount) return undefined;
    const timer = window.setInterval(() => { saveProgress(); }, 15000);
    return () => window.clearInterval(timer);
  }, [batch, dirtyCount, saveProgress]);

  const setLocalDecision = (row, action, targetProductId = null) => {
    if (!batch || busy || savingProgress) return;
    const decision = { itemId: row.id, action, targetProductId };
    setBatch((current) => current ? {
      ...current,
      items: current.items.map((item) => item.id === row.id
        ? { ...item, action, targetProductId }
        : item),
    } : current);
    setDirtyDecisions((current) => ({ ...current, [row.id]: decision }));
  };

  const chooseFile = async (event) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setError('');
    setFile(selected);
    try {
      setParsedRows(parseCatalogCsv(await selected.text()));
    } catch (err) {
      setParsedRows([]);
      setError(err.message);
    }
  };

  const openPendingBatch = async (pending) => {
    setBusy(true); setError('');
    try {
      const response = await getCatalogImportBatch(pending.id, { silent: true });
      setBatch(response);
      setCrawlResult(null);
      setCrawlRunId(null);
      setDirtyDecisions({});
      if (crawlStorageKey) window.localStorage.removeItem(crawlStorageKey);
    } catch (err) {
      setError(t('catalogImport.noSePudoAbrirLaPropuesta', 'No se pudo abrir la propuesta: {{message}}', { message: err.message }));
    } finally {
      setBusy(false);
    }
  };

  const deleteProposal = async (proposal = batch) => {
    if (!proposal?.id) return;
    const reference = proposal.sourceReference || 'esta propuesta';
    if (!window.confirm(t('catalogImport.eliminarLaPropuestaDeEstaAccion', 'Eliminar la propuesta de {{reference}}? Esta acción no se puede deshacer.', { reference }))) return;
    setBusy(true); setError('');
    try {
      await deleteCatalogImport(proposal.id);
      setPendingBatches((current) => current.filter((pending) => pending.id !== proposal.id));
      if (batch?.id === proposal.id) {
        setBatch(null);
        setDirtyDecisions({});
        setCrawlResult(null);
      }
      pushToast?.(t('catalogImport.propuestaEliminada', 'Propuesta eliminada'), 'success');
    } catch (err) {
      setError(t('catalogImport.noSePudoEliminarLaPropuesta', 'No se pudo eliminar la propuesta: {{message}}', { message: err.message }));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setCategoryScope(null);
    setCategoryDiscoveryPhase('idle');
    setCategoryDiscoveryRequest(0);
  }, [websiteId]);

  const resumeCategorySelection = (pending) => {
    setMode('web');
    setCategoryScope(pending.categoryScope || null);
    setCategoryResume({
      nodes: pending.categoryTree || [],
      scope: pending.categoryScope || [],
      runId: `category-selection-${pending.id}`,
    });
    setCategoryDiscoveryPhase('ready');
    setError('');
  };

  const createCrawl = async () => {
    if (!supplierId || !websiteId) {
      setError(t('catalogImport.seleccionaProveedorYSitioWeb', 'Selecciona proveedor y sitio web.'));
      return;
    }
    setBusy(true); setError('');
    const hasPendingProductProposal = pendingBatches.some((pending) => pending.status === 'preview');
    console.info('[catalog-import] execute crawling clicked', {
      supplierId, websiteId, phase: categoryDiscoveryPhase,
      pendingLoading, pendingCount: pendingBatches.length,
      pendingProductProposal: hasPendingProductProposal,
      selectedCategoryCount: categoryScope?.length || 0,
    });
    if (hasPendingProductProposal) {
      setBusy(false);
      setError(t('catalogImport.hayUnaPropuestaPendienteParaEste', 'Hay una propuesta pendiente para este sitio. Apruébala, recházala o elimínala antes de iniciar otro crawling.'));
      return;
    }
    if (categoryDiscoveryPhase !== 'ready') {
      setCategoryDiscoveryRequest((current) => current + 1);
      setBusy(false);
      return;
    }
    try {
      const response = await startSupplierWebsiteCrawl(Number(websiteId), {
        categoryUrls: categoryUrl.trim() ? [categoryUrl.trim()] : [],
        userPrompt: prompt,
        maxPages,
        categoryScope,
      });
      setCrawlResult(response);
      setCrawlRunId(response.crawlRunId);
      window.localStorage.setItem(crawlStorageKey, String(response.crawlRunId));

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const createPreview = async () => {
    if (!supplierId || !websiteId || !parsedRows.length) {
      setError(t('catalogImport.seleccionaProveedorSitioWebYUn', 'Selecciona proveedor, sitio web y un CSV con productos.'));
      return;
    }
    setBusy(true); setError('');
    try {
      const response = await previewCatalogImport({
        supplierId: Number(supplierId),
        supplierWebsiteId: Number(websiteId),
        sourceType: 'csv',
        sourceReference: file?.name || 'carga.csv',
        userPrompt: prompt.trim() || null,
        items: parsedRows,
      });
      setBatch(response);
      setDirtyDecisions({});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const review = async (kind) => {
    if (!batch) return;
    if (!await saveProgress()) return;
    setBusy(true); setError('');
    try {
      const response = kind === 'approve'
        ? await approveCatalogImport(batch.id)
        : await rejectCatalogImport(batch.id);
      setBatch(response);
      setDirtyDecisions({});
      pushToast?.(kind === 'approve' ? t('catalogImport.propuestasAprobadas', 'Propuestas aprobadas') : t('catalogImport.propuestasRechazadas', 'Propuestas rechazadas'), 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!batch) return;
    setBusy(true); setError('');
    try {
      setBatch(await applyCatalogImport(batch.id));
      pushToast?.(t('catalogImport.cargaAplicadaAlCatalogo', 'Carga aplicada al catálogo'), 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const chooseCandidate = (row, productId) => {
    if (!productId) return;
    setLocalDecision(row, 'LINK_EXISTING_PRODUCT', Number(productId));
  };

  const chooseCreate = (row) => {
    setLocalDecision(row, 'CREATE');
  };

  const excludeRow = async (row) => {
    if (!batch || !window.confirm(t('catalogImport.confirmExclude', '¿Excluir de esta carga: {{name}}?', { name: row.sourceProductName || t('catalogImport.thisRow', 'esta fila') }))) return;
    setBusy(true); setError('');
    try {
      setBatch(await excludeCatalogImportItem(batch.id, row.id));
      setDirtyDecisions((current) => {
        const next = { ...current };
        delete next[row.id];
        return next;
      });
      pushToast?.(t('catalogImport.filaExcluidaDeEstaCarga', 'Fila excluida de esta carga'), 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'rowNumber', header: '#', width: 54, mono: true },
    { key: 'name', header: t('common.product', 'Producto'), render: (row) => row.sourceProductName || row.rawPayload?.name || row.name || '—' },
    { key: 'action', header: t('catalogImport.accion', 'Acción'), render: (row) => <span className={`badge-m3 ${row.action === 'REVIEW' ? 'warning' : row.action === 'CREATE' ? 'accent' : 'success'}`}>{row.action}</span> },
    { key: 'confidence', header: t('catalogImport.conf', 'Conf.'), render: confidence },
    { key: 'targetProductId', header: t('catalogImport.match', 'Match'), render: (row) => {
      const alternatives = row.alternativeCandidates || [];
      if (!alternatives.length) return row.targetProductId ? `#${row.targetProductId}` : '—';
      return (
        <select className="tbl-page-size" value={row.targetProductId || ''}
          onChange={(event) => chooseCandidate(row, event.target.value)} disabled={busy || savingProgress}>
          <option value="">{t('common.select', 'Seleccionar…')}</option>
          {alternatives.map((candidate) => (
            <option key={candidate.productId} value={candidate.productId}>
              #{candidate.productId} · {candidate.name}
            </option>
          ))}
        </select>
      );
    }},
    { key: 'decisionAction', header: t('catalogImport.decidir', 'Decidir'), render: (row) => row.action === 'REVIEW' ? (
      <span className="row-actions" style={{ display: 'inline-flex', gap: 6 }}>
        <Button size="sm" variant="tonal" disabled={busy || savingProgress || !row.targetProductId}
          onClick={() => chooseCandidate(row, row.targetProductId)}>{t('catalogImport.vincular', 'Vincular')}</Button>
        <Button size="sm" variant="ghost" disabled={busy || savingProgress}
          onClick={() => chooseCreate(row)}>{t('common.create', 'Crear')}</Button>
      </span>
    ) : <span className="muted">—</span> },
    { key: 'categories', header: t('catalogImport.categorias', 'Categorías'), render: (row) => (
      <div className="body-small" style={{ lineHeight: 1.35 }}>
        <div><span className="muted">{t('catalogImport.actual', 'Actual:')}</span> {row.currentCategoryPath?.length ? row.currentCategoryPath.join(' › ') : '—'}</div>
        <div><span className="muted">{t('catalogImport.web', 'Web:')}</span> {row.proposedCategoryPath?.length ? row.proposedCategoryPath.join(' › ') : '—'}</div>
      </div>
    )},
    { key: 'currentUnitCost', header: t('catalogImport.precioActual', 'Precio actual'), align: 'right', render: (row) => <span className="num">{price(row.currentUnitCost)}</span> },
    { key: 'proposedUnitCost', header: t('common.new', 'Nuevo'), align: 'right', render: (row) => <span className="num" style={{ fontWeight: 600 }}>{price(row.proposedUnitCost)}</span> },
    { key: 'decisionReason', header: t('catalogImport.motivo', 'Motivo'), render: (row) => <span className="muted">{row.decisionReason || '—'}</span> },
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ width: 'min(1100px, 96vw)' }} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('catalogImport.importarCatalogoDelProveedor', 'Importar catálogo del proveedor')}</h3>
            <div className="muted body-small">{t('catalogImport.laCargaSiemprePasaPorPre', 'La carga siempre pasa por pre-autorización antes de modificar el catálogo.')}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}>×</button>
        </div>
        <div className="modal-body">
          {!batch && !crawlRunId && !(mode === 'web' && ['discovering', 'ready'].includes(categoryDiscoveryPhase)) && (
            <div className="form-grid" style={{ display: categoryDiscoveryPhase === 'discovering' ? 'none' : undefined }}>
              <div className="field span-2">
                <label className="field-label">{t('catalogImport.origenDelCatalogo', 'Origen del catálogo')}</label>
                <div className="row-actions" style={{ display: 'flex', gap: 8 }}>
                  <Button type="button" variant={mode === 'csv' ? 'accent' : 'tonal'} onClick={() => setMode('csv')}>{t('catalogImport.archivoCsv', 'Archivo CSV')}</Button>
                  <Button type="button" variant={mode === 'web' ? 'accent' : 'tonal'} onClick={() => setMode('web')}>{t('catalogImport.sitioWeb', 'Sitio web')}</Button>
                </div>
              </div>
              <div className="field">
                <label className="field-label">{t('catalogImport.proveedor', 'Proveedor *')}</label>
                <Autocomplete value={supplierId} onChange={(value) => setSupplierId(value == null ? '' : String(value))}
                  options={supplierOptions} allowClear={false} placeholder={t('catalogImport.seleccionarProveedor', 'Seleccionar proveedor…')} emptyText={t('catalogImport.sinProveedores', 'Sin proveedores')} />
              </div>
              <div className="field">
                <label className="field-label">{t('catalogImport.sitioWeb2', 'Sitio web *')}</label>
                <div className={styles.websitePickerRow}>
                  <Autocomplete value={websiteId} onChange={(value) => setWebsiteId(value == null ? '' : String(value))}
                    options={websiteOptions} allowClear={false} placeholder={t('catalogImport.seleccionarSitio', 'Seleccionar sitio…')}
                    emptyText={websitesLoading ? t('catalogImport.cargandoSitios', 'Cargando sitios…') : t('catalogImport.sinPaginasAsignadas', 'Sin páginas asignadas')}
                    disabled={!supplierId || websitesLoading} className={styles.websitePicker} />
                  <Button type="button" size="sm" variant="tonal" icon="plus"
                    disabled={!supplierId || websitesLoading || busy}
                    onClick={() => { setShowWebsiteForm(true); setError(''); }}>
                    {websites.length ? t('catalogImport.agregarOtraPagina', 'Agregar otra página') : t('catalogImport.asignarPaginaWeb', 'Asignar página web')}
                  </Button>
                </div>
              </div>
              {supplierId && showWebsiteForm && (
                <div className="field span-2">
                  <SupplierWebsiteInlineForm supplierId={supplierId} onCreated={websiteCreated}
                    onCancel={() => setShowWebsiteForm(false)} pushToast={pushToast} />
                </div>
              )}
              {mode === 'csv' ? (
                <div className="field span-2">
                  <label className="field-label">{t('catalogImport.archivoCsv2', 'Archivo CSV *')}</label>
                  <input className="field-input" type="file" accept=".csv,text/csv" onChange={chooseFile} />
                  {file && <div className="muted body-small" style={{ marginTop: 6 }}>{file.name} · {parsedRows.length} {t('catalogImport.productosDetectados', 'productos detectados')}</div>}
                </div>
              ) : (
                <>
                  <div className="field span-2">
                    <label className="field-label">{t('catalogImport.urlDeCategoriaOCatalogoOpcional', 'URL de categoría o catálogo (opcional)')}</label>
                    <input className="field-input" type="url" value={categoryUrl} onChange={(event) => setCategoryUrl(event.target.value)}
                      placeholder={t('catalogImport.vacioUsarLaUrlBaseDel', 'Vacío = usar la URL base del sitio')} />
                  </div>
                  <div className="field">
                    <label className="field-label">{t('catalogImport.maximoDePaginasOpcional', 'Máximo de páginas (opcional)')}</label>
                    <input className="field-input" type="number" min="1" value={maxPages} onChange={(event) => setMaxPages(event.target.value)}
                      placeholder={t('catalogImport.sinLimiteArtificial', 'Sin límite artificial')} />
                  </div>
                </>
              )}
              <div className="field span-2">
                <label className="field-label">{t('catalogImport.instruccionesOpcionalesParaEstaCarga', 'Instrucciones opcionales para esta carga')}</label>
                <textarea className="field-input" rows="3" value={prompt} onChange={(event) => setPrompt(event.target.value)}
                  placeholder={t('catalogImport.ejSoloImportarMaderaPinoIgnorar', 'Ej. Solo importar Madera > Pino; ignorar herramientas y productos agotados.')} />
              </div>
            </div>
          )}
          {!batch && !crawlRunId && mode === 'web' && (
            <div style={{ display: ['discovering', 'ready'].includes(categoryDiscoveryPhase) ? 'block' : 'none' }}>
              {categoryDiscoveryPhase === 'discovering' && (
                <div className="cfg-hint" style={{ minHeight: 260, display: 'grid', placeItems: 'center', textAlign: 'center', padding: 32, marginBottom: 12 }}>
                  <div>
                    <CrawlerImportAnimation crawlResult={{ status: 'discovering_categories' }} />
                    <h3>{t('catalogImport.estamosPreparandoElAlcanceDelCatalogo', 'Estamos preparando el alcance del catálogo')}</h3>
                    <p className="muted" style={{ maxWidth: 560, margin: '8px auto 16px' }}>
                      {t('catalogImport.primeroEstamosDescubriendoLasCategoriasDel', 'Primero estamos descubriendo las categorías del sitio. Cuando termine podrás elegir cuáles incluir en el crawling.')}
                    </p>
                    <div className="import-summary-strip" style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <span className="badge-m3">{t('catalogImport.etapa', 'Etapa')} <b>{t('catalogImport.descubriendoCategorias', 'Descubriendo categorías')}</b></span>
                    </div>
                  </div>
                </div>
              )}
              <div className="cfg-hint" style={{ minHeight: 360, padding: 24 }}>
                <CategoryScopePicker websiteId={websiteId} onScopeChange={setCategoryScope}
                  discoverRequested={categoryDiscoveryRequest} onDiscoveryPhaseChange={setCategoryDiscoveryPhase}
                  initialNodes={categoryResume?.nodes} initialScope={categoryResume?.scope} initialRunId={categoryResume?.runId} />
              </div>
            </div>
          )}
          {!batch && !crawlRunId && mode === 'web' && !['discovering', 'ready'].includes(categoryDiscoveryPhase) && websiteId && (pendingLoading || pendingBatches.length > 0) && (
            <div className="cfg-hint" style={{ marginTop: 12 }} aria-live="polite">
              <b>{t('catalogImport.propuestasPendientesDeEsteSitio', 'Propuestas pendientes de este sitio')}</b>
              {pendingLoading && <div className="muted body-small" role="status" style={{ marginTop: 6 }}>{t('catalogImport.cargandoPropuestasPendientesElBotonDe', 'Cargando propuestas pendientes… El botón de ejecutar crawling se habilitará al terminar.')}</div>}
              {!pendingLoading && pendingBatches.map((pending) => (
                <div key={pending.id} className="row-actions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 }}>
                  <span className="body-small">
                    {pending.status === 'category_selection' ? t('catalogImport.seleccionDeCategoriasPendiente', 'Selección de categorías pendiente') : t('catalogImport.pendingRows', '{{source}} · {{n}} filas', { source: pending.sourceReference || t('catalogImport.noUrl', 'Página sin URL registrada'), n: pending.itemCount })}
                    {pending.categoryScope?.length ? ` ${t('catalogImport.categorias2', '· {{n}} categorías', { n: pending.categoryScope.length })}` : ''}
                  </span>
                  <span className="row-actions" style={{ display: 'inline-flex', gap: 8 }}>
                    {pending.status === 'category_selection' && (
                      <Button size="sm" variant="tonal" disabled={busy} onClick={() => resumeCategorySelection(pending)}>
                        {t('catalogImport.continuarSeleccion', 'Continuar selección')}
                      </Button>
                    )}
                    {pending.status === 'category_selection' ? null : pending.status === 'preview' && (
                      <Button size="sm" variant="tonal" disabled={busy} onClick={() => openPendingBatch(pending)}>
                        {t('catalogImport.abrirPropuesta', 'Abrir propuesta')}
                      </Button>
                    )}
                    {pending.status === 'category_selection' && (
                      <span className="muted body-small">{t('catalogImport.seleccionDeCategoriasGuardada', 'Selección de categorías guardada')}</span>
                    )}
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => deleteProposal(pending)}>
                      {t('common.delete', 'Eliminar')}
                    </Button>
                  </span>
                </div>
              ))}
              {!pendingLoading && pendingBatches.length > 1 && (
                <div className="muted body-small" style={{ marginTop: 8 }}>
                  {t('catalogImport.puedesIniciarUnCrawlingParaOtra', 'Puedes iniciar un crawling para otra página; el bloqueo aplica únicamente a la URL de cada propuesta.')}
                </div>
              )}
            </div>
          )}
          {!batch && crawlRunId && (
            <div className="cfg-hint" style={{ minHeight: 260, display: 'grid', placeItems: 'center', textAlign: 'center', padding: 32 }}>
              <div>
                <CrawlerImportAnimation crawlResult={crawlResult} />
                <h3>{t('catalogImport.estamosRecorriendoElCatalogo', 'Estamos recorriendo el catálogo')}</h3>
                <p className="muted" style={{ maxWidth: 560, margin: '8px auto 16px' }}>
                  {t('catalogImport.esteProcesoPuedeTardarVariosMinutos', 'Este proceso puede tardar varios minutos. Puedes cerrar o actualizar esta ventana; la corrida continuará en el servidor.')}
                </p>
                <div className="import-summary-strip" style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span className="badge-m3">{t('common.status', 'Estado')} <b>{labelForStatus(crawlResult?.status || 'queued')}</b></span>
                  <span className="badge-m3">Run ID <b style={{ fontFamily: 'monospace', fontSize: 12 }}>{crawlRunId}</b></span>
                  {crawlResult?.pagesVisited != null && <span className="badge-m3">{t('catalogImport.paginas', 'Páginas')} <b>{crawlResult.pagesVisited}/{crawlResult.pagesDiscovered}</b></span>}
                  {crawlResult?.productsExtracted != null && <span className="badge-m3">{t('catalogImport.productos', 'Productos')} <b>{crawlResult.productsExtracted}</b></span>}
                </div>
                <div className="import-summary-strip" style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  <span className="badge-m3">{t('catalogImport.etapa', 'Etapa')} <b>{labelForStatus(crawlResult?.stage || 'queued')}</b></span>
                  <span className="badge-m3">{t('catalogImport.tiempo', 'Tiempo')} <b>{formatElapsed(crawlResult?.elapsedSeconds)}</b></span>
                  <span className="badge-m3">{t('catalogImport.ultimaActividad', 'Última actividad')} <b>{formatHeartbeat(crawlResult?.lastHeartbeatAt)}</b></span>
                </div>
                <p className="muted body-small" style={{ marginTop: 16 }}>{t('catalogImport.noSePuedeIniciarOtraCorrida', 'No se puede iniciar otra corrida para este sitio mientras esta esté activa.')}</p>
              </div>
            </div>
          )}
          {batch && (
            <>
              {crawlResult && (
                <div className="import-summary-strip" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <span className="badge-m3">{t('catalogImport.paginas', 'Páginas')} <b>{crawlResult.pagesVisited}/{crawlResult.pagesDiscovered}</b></span>
                  <span className="badge-m3">{t('catalogImport.productos', 'Productos')} <b>{crawlResult.productsExtracted}</b></span>
                  <span className={`badge-m3 ${crawlResult.qualityStatus === 'complete' ? 'success' : 'warning'}`}>{t('catalogImport.calidad', 'Calidad')} <b>{estadoDe('calidadImportacion', crawlResult.qualityStatus, t).label}</b></span>
                  {crawlResult.pagesFailed > 0 && <span className="badge-m3 warning">{t('catalogImport.fallidas', 'Fallidas')} <b>{crawlResult.pagesFailed}</b></span>}
                </div>
              )}
              <div className="import-summary-strip" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <span className="badge-m3">{t('catalogImport.filas', 'Filas')} <b>{batch.itemCount}</b></span>
                <span className="badge-m3">{t('common.status', 'Estado')} <b>{estadoDe('propuestaImportacion', batch.status, t).label}</b></span>
                <span className="badge-m3 accent">{t('common.create', 'Crear')} <b>{batch.items.filter((row) => row.action === 'CREATE').length}</b></span>
                <span className="badge-m3 warning">{t('catalogImport.revision', 'Revisión')} <b>{batch.items.filter((row) => row.action === 'REVIEW').length}</b></span>
              </div>
              <div className="cfg-hint" style={{ marginBottom: 10 }}>
                <b>{t('catalogImport.bd', 'BD')}</b> {t('catalogImport.costoVigenteDelProveedor', '= costo vigente del proveedor ·')} <b>{t('common.new', 'Nuevo')}</b> {t('catalogImport.costoDetectado', '= costo detectado ·')} <b>Match</b> {t('catalogImport.productoCandidato', '= producto candidato ·')} <b>{t('catalogImport.motivo', 'Motivo')}</b> {t('catalogImport.explicacionDeLaDecision', '= explicación de la decisión.')}
                <div className="muted body-small" style={{ marginTop: 6 }}>
                  {savingProgress ? t('catalogImport.guardandoProgreso', 'Guardando progreso…') : dirtyCount ? t('catalogImport.decisionEsPendienteSDeGuardar', '{{dirtyCount}} decisión(es) pendiente(s) de guardar. Se guardan automáticamente cada 15 segundos.', { dirtyCount }) : t('catalogImport.progresoGuardado2', 'Progreso guardado.')}
                </div>
              </div>
              <DataTable rowKey={(row) => row.id} columns={columns} rows={batch.items} density="compact" pageSize={12}
                actions={(row) => (
                  <Button variant="icon" icon="trash" title={t('catalogImport.excluirDeEstaCarga', 'Excluir de esta carga')} aria-label={t('catalogImport.excluirDeEstaCarga', 'Excluir de esta carga')}
                    disabled={busy || savingProgress} onClick={() => excludeRow(row)} />
                )}
                empty={t('catalogImport.noDecisions', 'Sin decisiones')} />
            </>
          )}
          {error && <div className="alert danger" style={{ marginTop: 12 }}>{error}</div>}
        </div>
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
          {!batch && !crawlRunId && mode === 'csv' && <Button icon="upload" variant="accent" disabled={busy || !parsedRows.length} onClick={createPreview}>{busy ? t('catalogImport.analizando', 'Analizando…') : t('catalogImport.generarPreAutorizacion', 'Generar pre-autorización')}</Button>}
          {!batch && !crawlRunId && mode === 'web' && <Button icon="search" variant="accent"
            disabled={busy || pendingLoading || pendingBatches.some((pending) => pending.status === 'preview') || categoryDiscoveryPhase === 'discovering' || (categoryDiscoveryPhase === 'ready' && !categoryScope?.length) || !websiteId}
            onClick={createCrawl}>
            {pendingLoading ? t('catalogImport.cargandoPropuestas', 'Cargando propuestas…') : pendingBatches.some((pending) => pending.status === 'preview') ? t('catalogImport.resuelveLaPropuestaPendiente', 'Resuelve la propuesta pendiente') : categoryDiscoveryPhase === 'discovering' ? t('catalogImport.descubriendoCategorias2', 'Descubriendo categorías…') : categoryDiscoveryPhase === 'ready' ? t('catalogImport.ejecutarCrawlingConEstaSeleccion', 'Ejecutar crawling con esta selección') : t('catalogImport.ejecutarCrawling', 'Ejecutar crawling')}
          </Button>}
          {batch?.status === 'preview' && <>
            <Button variant="tonal" disabled={busy || savingProgress || !dirtyCount} onClick={() => saveProgress({ notify: true })}>
              {savingProgress ? t('common.saving', 'Guardando…') : dirtyCount ? t('catalogImport.guardarProgreso', 'Guardar progreso ({{dirtyCount}})', { dirtyCount }) : t('catalogImport.progresoGuardado', 'Progreso guardado')}
            </Button>
            <Button variant="danger" disabled={busy || savingProgress} onClick={() => deleteProposal()}>{t('catalogImport.eliminarPropuesta', 'Eliminar propuesta')}</Button>
            <Button variant="danger" disabled={busy || savingProgress} onClick={() => review('reject')}>{t('catalogImport.rechazarPropuestas', 'Rechazar propuestas')}</Button>
            <Button variant="accent" disabled={busy || savingProgress || batch.items.some((row) => row.action === 'REVIEW')} onClick={() => review('approve')}>{t('catalogImport.aprobarPropuestas', 'Aprobar propuestas')}</Button>
          </>}
          {batch?.status === 'approved' && <Button icon="check" variant="accent" disabled={busy} onClick={apply}>{t('catalogImport.aplicarCarga', 'Aplicar carga')}</Button>}
        </div>
      </div>
    </div>
  );
}
