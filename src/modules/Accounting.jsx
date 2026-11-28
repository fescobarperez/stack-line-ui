// Stackline — Módulo de Contabilidad
import React, { useState, useMemo, useEffect, useId } from 'react';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import StatCard from '../components/StatCard.jsx';
import { useAccounts, useJournalEntries, usePeriods } from '../hooks/useAccounting.js';
import { createAccount, createJournalEntry, updateAccount } from '../api/accounting.js';
import { cuentasFueraDelArbol, padresPosibles, problemaDelArbol, siguienteCodigo } from '../lib/accountTree.js';
import { hoyISO } from '../lib/fechas.js';

const LEVEL_INDENT = { 1: 0, 2: 16, 3: 32, 4: 48, 5: 64 };
// Jerarquía del árbol de cuentas sobre la escala M3: con solo dos pesos (400/500)
// los 5 niveles se separan por peso, luego por tamaño y al final por color.
const LEVEL_STYLE  = {
  1: { fontWeight: 500, fontSize: 14, textTransform: 'uppercase', color: 'var(--text)' },
  2: { fontWeight: 500, fontSize: 14, color: 'var(--text)' },
  3: { fontWeight: 400, fontSize: 14, color: 'var(--text)' },
  4: { fontWeight: 400, fontSize: 12, color: 'var(--text)' },
  5: { fontWeight: 400, fontSize: 12, color: 'var(--muted)' },
};
const PERIOD_STATUS = { open: 'success', closed: 'neutral', locked: 'danger' };
const ENTRY_STATUS  = { posted: 'success', draft: 'warning', reversed: 'neutral' };
const TYPE_LABEL    = { auto: 'Automática', manual: 'Manual' };

function fmt(n) { return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
function fmtDate(d) { return String(d).slice(0, 10); }

// ── Árbol del plan de cuentas ─────────────────────────────────────────────────
// Texto de lo que está mal con el nivel y la cuenta padre (lib/accountTree.js).
export function textoProblemaArbol(t, p) {
  if (!p) return null;
  switch (p.tipo) {
    case 'sinPadre':
      return t('accounting.tree.needsParent', 'Una cuenta de nivel {{nivel}} cuelga de una de nivel {{padre}}: elige su cuenta padre.',
        { nivel: p.nivel, padre: p.nivel - 1 });
    case 'nivelPadre':
      return t('accounting.tree.wrongParentLevel', 'Su cuenta padre es de nivel {{padreNivel}}; una de nivel {{nivel}} cuelga de una de nivel {{padre}}.',
        { padreNivel: p.padreNivel ?? '—', nivel: p.nivel, padre: p.nivel - 1 });
    case 'raizConPadre':
      return t('accounting.tree.rootNoParent', 'Una cuenta de nivel 1 (clase) es raíz: no lleva cuenta padre.');
    default:
      return t('accounting.tree.invalidLevel', 'La cuenta no tiene un nivel válido.');
  }
}

// ── Modal: cuenta contable (nueva o editar) ───────────────────────────────────
// El árbol tiene que estar completo: el nivel decide de qué cuentas puede
// colgar (las del nivel anterior) y desde el nivel 2 la cuenta padre es
// obligatoria. Al elegir el padre se sugieren el código y el saldo normal.
export function AccountModal({ accounts, account = null, onSave, onClose }) {
  const { t } = useTranslation();
  const editando = !!account;
  const [form, setForm] = useState(() => {
    if (!editando) return { code: '', parentCode: '', name: '', level: '4', normalBalance: 'debit', allowsEntries: true };
    const padre = account.parentId != null ? accounts.find(a => a.id === account.parentId) : null;
    return {
      code: account.code ?? '', parentCode: padre?.code ?? '', name: account.name ?? '',
      level: account.level != null ? String(account.level) : '', normalBalance: account.normalBalance ?? 'debit',
      allowsEntries: !!account.allowsEntries,
    };
  });
  // El código que pusimos nosotros: se puede reemplazar al cambiar de padre;
  // el que escribió la persona, no.
  const [codigoSugerido, setCodigoSugerido] = useState('');
  const [intentado, setIntentado] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const idCampo = useId();

  const nivel = Number(form.level);
  const candidatos = useMemo(
    () => padresPosibles(accounts, nivel).filter(a => a.id !== account?.id),
    [accounts, nivel, account]);
  const padre = form.parentCode ? accounts.find(a => a.code === form.parentCode) ?? null : null;
  const problema = problemaDelArbol(nivel, padre);
  const esRaiz = nivel === 1;

  const cambiarNivel = (id) => {
    const n = Number(id);
    const sigue = padre && n > 1 && Number(padre.level) === n - 1;
    const next = { ...form, level: id == null ? '' : String(id) };
    if (!sigue) {
      next.parentCode = '';
      if (form.code === codigoSugerido) { next.code = ''; setCodigoSugerido(''); }
    }
    setForm(next);
  };

  const cambiarPadre = (id) => {
    const code = id == null ? '' : String(id);
    const p = code ? accounts.find(a => a.code === code) ?? null : null;
    const next = { ...form, parentCode: code };
    if (!editando) {
      if (form.code === '' || form.code === codigoSugerido) {
        const sugerido = p ? siguienteCodigo(p, accounts) : '';
        next.code = sugerido;
        setCodigoSugerido(sugerido);
      }
      if (p?.normalBalance) next.normalBalance = p.normalBalance;
    }
    setForm(next);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (!form.code.trim() || !form.name.trim() || problema) return;
    onSave({ ...form, parentId: padre?.id ?? null });
  };

  const niveles = [
    { id: '1', name: t('accounting.level1', '1 — Clase') },
    { id: '2', name: t('accounting.level2', '2 — Grupo') },
    { id: '3', name: t('accounting.level3', '3 — Cuenta') },
    { id: '4', name: t('accounting.level4', '4 — Subcuenta') },
    { id: '5', name: t('accounting.level5', '5 — Auxiliar') },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{editando
            ? t('accounting.editAccountTitle', 'Editar cuenta {{code}}', { code: account.code })
            : t('accounting.newAccountTitle', 'Nueva cuenta contable')}</h3>
          <button type="button" className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid">
              <div className="field">
                <label className="field-label">{t('accounting.level', 'Nivel')}</label>
                <Autocomplete value={form.level} onChange={cambiarNivel}
                  options={niveles}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('accounting.level', 'Nivel')} />
              </div>
              <div className="field">
                <label className="field-label">
                  {esRaiz ? t('accounting.parentAccount', 'Cuenta padre') : t('accounting.parentAccountRequired', 'Cuenta padre *')}
                </label>
                <Autocomplete value={form.parentCode} onChange={cambiarPadre}
                  options={candidatos.map((a) => ({ id: a.code, name: `${a.code} · ${a.name}` }))}
                  disabled={esRaiz}
                  placeholder={esRaiz
                    ? t('accounting.root', '— Raíz —')
                    : t('accounting.parentOfLevel', 'Cuenta de nivel {{nivel}}', { nivel: nivel - 1 })}
                  emptyText={t('accounting.noParentCandidates', 'No hay cuentas de nivel {{nivel}}', { nivel: nivel - 1 })}
                  aria-label={t('accounting.parentAccount', 'Cuenta padre')} />
              </div>
              {!esRaiz && Number.isInteger(nivel) && candidatos.length === 0 && (
                <div className="field span-2">
                  <div className="cfg-hint">
                    {t('accounting.tree.createParentFirst', 'Todavía no hay cuentas de nivel {{padre}}. Crea primero la de nivel {{padre}}: el árbol del plan de cuentas tiene que estar completo.', { padre: nivel - 1 })}
                  </div>
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor={`${idCampo}-code`}>{t('accounting.codeRequired', 'Código *')}</label>
                <input id={`${idCampo}-code`} className="field-input mono" placeholder="Ej: 110104" value={form.code}
                  onChange={e => set('code', e.target.value)} required />
              </div>
              <div className="field">
                <label className="field-label">{t('accounting.normalBalance', 'Saldo normal')}</label>
                <Autocomplete value={form.normalBalance}
                  onChange={(id) => set('normalBalance', id == null ? '' : String(id))}
                  options={[{ id: 'debit', name: t('accounting.debit', 'Débito (Activo/Gasto)') }, { id: 'credit', name: t('accounting.credit', 'Crédito (Pasivo/Ingreso)') }]}
                  allowClear={false}
                  emptyText={t('common.noMatches', 'Sin coincidencias')}
                  aria-label={t('accounting.normalBalance', 'Saldo normal')} />
              </div>
              <div className="field span-2">
                <label className="field-label" htmlFor={`${idCampo}-name`}>{t('accounting.nameRequired', 'Nombre *')}</label>
                <input id={`${idCampo}-name`} className="field-input" value={form.name} onChange={e => set('name', e.target.value)} required />
              </div>
              <div className="field span-2">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.allowsEntries} onChange={e => set('allowsEntries', e.target.checked)} />
                  {t('accounting.allowsEntries', 'Permite registrar partidas directamente (cuenta de detalle)')}
                </label>
              </div>
              {intentado && problema && (
                <div className="field span-2">
                  <div className="alert" role="alert"><Icon name="alert" size={16} />{textoProblemaArbol(t, problema)}</div>
                </div>
              )}
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit">
              {editando ? t('common.save', 'Guardar') : t('accounting.createAccount', 'Crear cuenta')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: Nueva partida manual ───────────────────────────────────────────────
function NewEntryModal({ accounts, periods, onSave, onClose }) {
  const { t } = useTranslation();
  const leafAccounts = accounts.filter(a => a.allowsEntries);
  const openPeriod   = periods.find(p => p.status === 'open');
  const [form, setForm] = useState({ date: hoyISO(), periodId: openPeriod?.id || '', description: '', reference: '' });
  const [lines, setLines] = useState([
    { accountCode: '', debit: '', credit: '', description: '' },
    { accountCode: '', debit: '', credit: '', description: '' },
  ]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setLine = (idx, k, v) => setLines(prev => prev.map((l, i) => i === idx ? { ...l, [k]: v } : l));
  const addLine = () => setLines(prev => [...prev, { accountCode: '', debit: '', credit: '', description: '' }]);
  const removeLine = (idx) => setLines(prev => prev.filter((_, i) => i !== idx));

  const totalDebit  = lines.reduce((s, l) => s + (parseFloat(l.debit)  || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);
  const balanced    = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!balanced || !form.description) return;
    onSave({ ...form, lines, totalDebit, totalCredit });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 760 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('accounting.newEntryTitle', 'Nueva partida de diario (manual)')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid" style={{ marginBottom: 16 }}>
              <div className="field">
                <label className="field-label">{t('accounting.dateRequired', 'Fecha *')}</label>
                <DatePicker value={form.date} onChange={(iso) => set('date', iso)}
                  aria-label={t('common.date', 'Fecha')} />
              </div>
              <div className="field">
                <label className="field-label">{t('accounting.period', 'Período')}</label>
                <Autocomplete value={form.periodId} onChange={(id) => set('periodId', id == null ? '' : String(id))}
                  options={periods.map((p2) => ({ id: p2.id, name: p2.name }))}
                  allowClear={false}
                  emptyText={t('accounting.noPeriods', 'Sin períodos')}
                  aria-label={t('accounting.period', 'Período')} />
              </div>
              <div className="field span-2">
                <label className="field-label">{t('accounting.descriptionRequired', 'Descripción *')}</label>
                <input className="field-input" value={form.description} onChange={e => set('description', e.target.value)} required placeholder={t('accounting.descriptionPlaceholder', 'Concepto de la partida...')} />
              </div>
              <div className="field">
                <label className="field-label">{t('common.reference', 'Referencia')}</label>
                <input className="field-input mono" value={form.reference} onChange={e => set('reference', e.target.value)} placeholder="Ej: FAC-001, CHQ-322..." />
              </div>
            </div>

            <table className="data-table tbl-stack" style={{ marginBottom: 8 }}>
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>{t('accounting.account', 'Cuenta')}</th>
                  <th className="right" style={{ width: 130 }}>{t('accounting.debitCol', 'Débito')}</th>
                  <th className="right" style={{ width: 130 }}>{t('accounting.creditCol', 'Crédito')}</th>
                  <th>{t('accounting.note', 'Nota')}</th>
                  <th style={{ width: 36 }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td>
                      <Autocomplete value={line.accountCode} onChange={(id) => setLine(idx, 'accountCode', id == null ? '' : String(id))}
                        options={leafAccounts.map((a) => ({ id: a.code, name: `${a.code} · ${a.name}` }))}
                        placeholder={t('accounting.selectAccount', '— Seleccionar cuenta —')}
                        emptyText={t('accounting.noAccounts', 'Sin cuentas')}
                        aria-label={t('accounting.account', 'Cuenta')} />
                    </td>
                    <td>
                      <input type="number" min="0" step="0.01" className="field-input mono" style={{ textAlign: 'right', padding: '4px 8px', fontSize: 14 }}
                        value={line.debit} onChange={e => setLine(idx, 'debit', e.target.value)} placeholder="0.00" />
                    </td>
                    <td>
                      <input type="number" min="0" step="0.01" className="field-input mono" style={{ textAlign: 'right', padding: '4px 8px', fontSize: 14 }}
                        value={line.credit} onChange={e => setLine(idx, 'credit', e.target.value)} placeholder="0.00" />
                    </td>
                    <td>
                      <input className="field-input" style={{ fontSize: 12 }} value={line.description}
                        onChange={e => setLine(idx, 'description', e.target.value)} />
                    </td>
                    <td>
                      {lines.length > 2 && (
                        <button type="button" className="icon-btn" onClick={() => removeLine(idx)}>
                          <Icon name="x" size={11} style={{ color: 'var(--danger)' }} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--muted)' }}>{t('accounting.totals', 'TOTALES')}</td>
                  <td className="right mono" style={{ fontWeight: 500, padding: '8px 12px', color: totalDebit> 0 ? 'var(--text)' : 'var(--muted)' }}>{fmt(totalDebit)}</td>
                  <td className="right mono" style={{ fontWeight: 500, padding: '8px 12px', color: totalCredit> 0 ? 'var(--text)' : 'var(--muted)' }}>{fmt(totalCredit)}</td>
                  <td colSpan={2}>
                    {totalDebit > 0 && (
                      <span className={`badge-m3 ${balanced ? 'success' : 'danger'}`}>
                        {balanced ? t('accounting.balanced', 'Balanceada') : `${t('accounting.difference', 'Diferencia')}: ${fmt(Math.abs(totalDebit - totalCredit))}`}
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
            <Button size="sm" icon="plus" type="button" onClick={addLine}>{t('accounting.addLine', 'Agregar línea')}
            </Button>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" disabled={!balanced}>{t('accounting.registerEntry', 'Registrar partida')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Panel detalle de comprobante ──────────────────────────────────────────────
function EntryDetail({ entry, onClose, onReverse }) {
  const { t } = useTranslation();
  return (
    <div className="drawer">
      <div className="drawer-head">
        <div>
          <div className="drawer-title">{t('accounting.voucher', 'Comprobante')} #{entry.id}</div>
          <div className="muted" style={{ fontSize: 12 }}>{fmtDate(entry.date)} · {TYPE_LABEL[entry.type]}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {entry.status === 'posted' && (
            <Button style={{ color: 'var(--danger)' }} onClick={() => onReverse(entry)}>{t('accounting.reverse', 'Revertir')}</Button>
          )}
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
      </div>

      <div className="drawer-body" style={{ overflowY: 'auto' }}>
        <div className="detail-grid" style={{ marginBottom: 16 }}>
          <div className="detail-row">
            <span className="detail-label">{t('common.description', 'Descripción')}</span>
            <span>{entry.description}</span>
          </div>
          {entry.reference && (
            <div className="detail-row">
              <span className="detail-label">{t('common.reference', 'Referencia')}</span>
              <span className="mono">{entry.reference}</span>
            </div>
          )}
          <div className="detail-row">
            <span className="detail-label">{t('common.status', 'Estado')}</span>
            <span className={`badge-m3 ${ENTRY_STATUS[entry.status]}`}>{entry.status}</span>
          </div>
          <div className="detail-row">
            <span className="detail-label">{t('accounting.totalDebit', 'Total débito')}</span>
            <span className="mono" style={{ fontWeight: 500 }}>{fmt(entry.totalDebit)}</span>
          </div>
        </div>

        <table className="data-table tbl-stack">
          <thead>
            <tr>
              <th>{t('accounting.account', 'Cuenta')}</th>
              <th>{t('common.name', 'Nombre')}</th>
              <th className="right">{t('accounting.debitCol', 'Débito')}</th>
              <th className="right">{t('accounting.creditCol', 'Crédito')}</th>
            </tr>
          </thead>
          <tbody>
            {entry.lines.map((line, idx) => (
              <tr key={idx}>
                <td className="mono">{line.accountCode}</td>
                <td>{line.name}</td>
                <td className="right mono">
                  {line.debit > 0 ? <span style={{ color: 'var(--accent)', fontWeight: 500 }}>{fmt(line.debit)}</span> : <span className="muted">—</span>}
                </td>
                <td className="right mono">
                  {line.credit > 0 ? <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{fmt(line.credit)}</span> : <span className="muted">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--muted)', textAlign: 'right' }}>{t('accounting.totals', 'TOTALES')}</td>
              <td className="right mono" style={{ fontWeight: 500 }}>{fmt(entry.totalDebit)}</td>
              <td className="right mono" style={{ fontWeight: 500 }}>{fmt(entry.totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ── Módulo principal ──────────────────────────────────────────────────────────
export default function Accounting({ pushToast }) {
  const { t } = useTranslation();
  // Plan de cuentas, pólizas y períodos desde el backend (con fallback al mock).
  const { items: apiAccounts, reload: reloadAccounts } = useAccounts();
  const { items: apiEntries, reload: reloadEntries } = useJournalEntries();
  const periods = usePeriods();
  const [tab, setTab]         = useState('plan');
  const [search, setSearch]   = useState('');
  const [selected, setSelected] = useState(null);
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [showNewEntry, setShowNewEntry]     = useState(false);
  const [accounts, setAccounts]   = useState(apiAccounts);
  const [entries, setEntries]     = useState(apiEntries);
  // Sincroniza las listas locales cuando llegan datos del backend.
  useEffect(() => { setAccounts(apiAccounts); }, [apiAccounts]);
  useEffect(() => { setEntries(apiEntries); }, [apiEntries]);
  const [entrySearch, setEntrySearch] = useState('');
  const [entryType, setEntryType]     = useState('all');

  const filteredAccounts = useMemo(() => {
    if (!search) return accounts;
    const q = search.toLowerCase();
    return accounts.filter(a => a.code.includes(q) || a.name.toLowerCase().includes(q));
  }, [accounts, search]);

  const filteredEntries = useMemo(() => {
    let e = entries;
    if (entryType !== 'all') e = e.filter(x => x.type === entryType);
    if (entrySearch) {
      const q = entrySearch.toLowerCase();
      e = e.filter(x => x.description.toLowerCase().includes(q) || (x.reference || '').toLowerCase().includes(q) || String(x.id).includes(q));
    }
    return e;
  }, [entries, entryType, entrySearch]);

  const openPeriod = periods.find(p => p.status === 'open');
  const totalAutoDebits = entries.filter(e => e.type === 'auto').reduce((s, e) => s + e.totalDebit, 0);

  // Antes esto solo hacía setAccounts() en memoria: la cuenta desaparecía al
  // recargar. Crear una cuenta contable no puede fingirse.
  // Crea o edita: el backend valida el árbol (nivel N cuelga de uno de nivel
  // N − 1) y su mensaje llega tal cual en el toast si algo no cuadra.
  const handleSaveAccount = async (form) => {
    const datos = {
      code: form.code.trim(),
      name: form.name.trim(),
      parentId: form.parentId ?? null,
      level: parseInt(form.level) || null,
      normalBalance: form.normalBalance,
      allowsEntries: !!form.allowsEntries,
    };
    const editando = editingAccount;
    try {
      if (editando) await updateAccount(editando.id, datos);
      else await createAccount(datos);
      await reloadAccounts();
      setShowNewAccount(false);
      setEditingAccount(null);
      pushToast?.(editando
        ? t('accounting.accountUpdated', 'Cuenta {{code}} actualizada', { code: datos.code })
        : t('accounting.accountCreated', 'Cuenta {{code}} creada', { code: datos.code }), 'success');
    } catch (err) {
      pushToast?.((editando
        ? t('accounting.accountUpdateFailed', 'No se pudo guardar la cuenta: ')
        : t('accounting.accountFailed', 'No se pudo crear la cuenta: ')) + err.message, 'danger');
    }
  };

  // Las cuentas que hoy rompen el árbol (anteriores a la regla): se señalan
  // y se corrigen desde su fila.
  const fueraDelArbol = useMemo(() => cuentasFueraDelArbol(accounts), [accounts]);
  const problemaPorId = useMemo(() => new Map(fueraDelArbol.map(x => [x.cuenta.id, x.problema])), [fueraDelArbol]);

  // Una partida de diario es libro mayor: fingir que se registró era lo más
  // grave de la auditoría. El backend recibe accountId, no el código.
  const handleNewEntry = async (form) => {
    const lines = form.lines
      .filter(l => l.accountCode)
      .map(l => ({
        accountId: accounts.find(a => a.code === l.accountCode)?.id ?? null,
        debit: parseFloat(l.debit) || 0,
        credit: parseFloat(l.credit) || 0,
      }));
    if (lines.some(l => l.accountId == null)) {
      pushToast?.(t('accounting.unknownAccount', 'Hay renglones con una cuenta que no existe'), 'danger');
      return;
    }
    try {
      const saved = await createJournalEntry({
        periodId: form.periodId ? parseInt(form.periodId) : null,
        entryDate: form.date,
        entryType: 'manual',
        description: form.description,
        reference: form.reference || null,
        lines,
      });
      await reloadEntries();
      setShowNewEntry(false);
      pushToast?.(t('accounting.entryCreated', `Partida #${saved.id} registrada`), 'success');
    } catch (err) {
      // El backend rechaza la partida descuadrada o el período cerrado.
      pushToast?.(t('accounting.entryFailed', 'No se pudo registrar la partida: ') + err.message, 'danger');
    }
  };

  const handleReverse = (entry) => {
    setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, status: 'reversed' } : e));
    setSelected(null);
    pushToast?.(`Comprobante #${entry.id} revertido`, '');
  };

  const selectedEntry = selected ? entries.find(e => e.id === selected.id) : null;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('accounting.title', 'Contabilidad')}</h1>
          <div className="page-subtitle">
            {t('accounting.activePeriod', 'Período activo')}: <strong>{openPeriod?.name || '—'}</strong> · {entries.length} {t('accounting.vouchers', 'comprobantes')}
          </div>
        </div>
        <div className="page-head-actions">
          {tab === 'plan' && (
            <Button icon="plus" variant="accent" onClick={() => setShowNewAccount(true)}>{t('accounting.newAccount', 'Nueva cuenta')}
            </Button>
          )}
          {tab === 'partidas' && (
            <Button icon="plus" variant="accent" onClick={() => setShowNewEntry(true)}>{t('accounting.newEntry', 'Nueva partida')}
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid">
        <StatCard
          icon="receipt" tone="pri"
          label={t('accounting.statVouchers', 'Comprobantes (período)')}
          value={entries.length}
          foot={`${entries.filter(e => e.type === 'auto').length} ${t('accounting.automatic', 'automáticas')} · ${entries.filter(e => e.type === 'manual').length} ${t('accounting.manual', 'manuales')}`}
        />
        <StatCard
          icon="cash" tone="ter"
          label={t('accounting.statDebits', 'Total débitos registrados')}
          value={`Q ${(totalAutoDebits / 1000).toFixed(0)}k`}
          foot={t('accounting.automaticEntries', 'Partidas automáticas')}
        />
        <StatCard
          icon="tag" tone="sec"
          label={t('accounting.statAccounts', 'Cuentas en el catálogo')}
          value={accounts.length}
          foot={`${accounts.filter(a => a.allowsEntries).length} ${t('accounting.detailAccounts', 'cuentas de detalle')}`}
        />
        <StatCard
          icon="calendar" tone="err"
          label={t('accounting.statCurrentPeriod', 'Período actual')}
          value={openPeriod?.name || '—'}
          foot={`${periods.filter(p => p.status === 'closed').length} ${t('accounting.closedPeriods', 'períodos cerrados')}`}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'plan' ? 'active' : ''}`} onClick={() => setTab('plan')}>
          {t('accounting.tabs.accounts', 'Plan de cuentas')} <span className="count">{accounts.length}</span>
        </div>
        <div className={`tab ${tab === 'partidas' ? 'active' : ''}`} onClick={() => setTab('partidas')}>
          {t('accounting.tabs.journal', 'Partidas de diario')} <span className="count">{entries.length}</span>
        </div>
        <div className={`tab ${tab === 'periodos' ? 'active' : ''}`} onClick={() => setTab('periodos')}>
          {t('accounting.periodsTab', 'Períodos contables')} <span className="count">{periods.length}</span>
        </div>
      </div>

      {/* ── Plan de cuentas ── */}
      {tab === 'plan' && (
        <>
          <div className="toolbar">
            <div className="search-wrap" style={{ flex: 1, maxWidth: 320 }}>
              <Icon name="search" className="icon" size={13} />
              <input className="search-input" placeholder={t('accounting.searchAccounts', 'Buscar por código o nombre…')}
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <span className="muted" style={{ fontSize: 12 }}>{filteredAccounts.length} {t('accounting.accountsCount', 'cuentas')}</span>
          </div>
          {fueraDelArbol.length > 0 && (
            <div className="alert" role="note" style={{ marginBottom: 12 }}>
              <Icon name="alert" size={18} />
              <div>
                <strong>
                  {fueraDelArbol.length === 1
                    ? t('accounting.tree.brokenOne', 'Una cuenta está fuera del árbol del plan de cuentas')
                    : t('accounting.tree.brokenMany', '{{n}} cuentas están fuera del árbol del plan de cuentas', { n: fueraDelArbol.length })}
                </strong>
                <div className="body-small">
                  {fueraDelArbol.slice(0, 6).map(x => x.cuenta.code).join(', ')}
                  {fueraDelArbol.length > 6 ? '…' : ''}
                  {' — '}
                  {t('accounting.tree.brokenHint', 'Cada cuenta de nivel N cuelga de una de nivel N − 1. Haz clic en la cuenta para asignarle su cuenta padre.')}
                </div>
              </div>
            </div>
          )}
          <div className="table-wrap">
            <table className="data-table tbl-stack">
              <thead>
                <tr>
                  <th>{t('common.code', 'Código')}</th>
                  <th>{t('common.name', 'Nombre')}</th>
                  <th>{t('accounting.level', 'Nivel')}</th>
                  <th>{t('accounting.normalBalance', 'Saldo normal')}</th>
                  <th>{t('common.type', 'Tipo')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.map(a => (
                  <tr key={a.code} className="clickable"
                    onClick={() => setEditingAccount(a)}
                    title={t('accounting.editAccount', 'Editar cuenta')}>
                    <td>
                      <span className="mono" style={{ paddingLeft: LEVEL_INDENT[a.level] || 0, display: 'block', ...LEVEL_STYLE[a.level] }}>
                        {a.code}
                      </span>
                    </td>
                    <td style={{ paddingLeft: LEVEL_INDENT[a.level] || 0, ...LEVEL_STYLE[a.level] }}>{a.name}</td>
                    <td className="muted">
                      {t('accounting.levelN', 'Nivel')} {a.level ?? '—'}
                      {problemaPorId.has(a.id) && (
                        <span className="badge-m3 warning" style={{ marginLeft: 8 }} title={textoProblemaArbol(t, problemaPorId.get(a.id))}>
                          {t('accounting.tree.badge', 'Sin padre válido')}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`badge-m3 ${a.normalBalance === 'debit' ? 'info' : 'warning'}`}>
                        {a.normalBalance === 'debit' ? t('accounting.debitLabel', 'Débito') : t('accounting.creditLabel', 'Crédito')}
                      </span>
                    </td>
                    <td>
                      {a.allowsEntries
                        ? <span className="badge-m3 success">{t('accounting.detail', 'Detalle')}</span>
                        : <span className="badge-m3 neutral">{t('accounting.grouping', 'Agrupadora')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Partidas de diario ── */}
      {tab === 'partidas' && (
        <>
          <div className="toolbar">
            <div className="search-wrap" style={{ flex: 1, maxWidth: 300 }}>
              <Icon name="search" className="icon" size={13} />
              <input className="search-input" placeholder={t('accounting.searchEntries', 'Buscar partida o referencia…')}
                value={entrySearch} onChange={e => setEntrySearch(e.target.value)} />
            </div>
            <Autocomplete value={entryType}
              onChange={(id) => setEntryType(id == null || id === '' ? 'all' : String(id))}
              options={[{ id: 'all', name: t('accounting.allTypes', 'Todos los tipos') }, { id: 'auto', name: t('accounting.automaticPlural', 'Automáticas') }, { id: 'manual', name: t('accounting.manualPlural', 'Manuales') }]}
              allowClear={false}
              emptyText="Sin coincidencias"
              aria-label="Tipo de partida" />
            <span className="muted" style={{ fontSize: 12 }}>{filteredEntries.length} {t('accounting.voucherCount', 'comprobante')}{filteredEntries.length !== 1 ? 's' : ''}</span>
          </div>
          <DataTable
            columns={[
              { key: 'id', header: '#', width: 70, mono: true, sortable: true,
                render: (e) => `#${e.id}` },
              { key: 'date', header: t('common.date', 'Fecha'), mono: true, sortable: true,
                render: (e) => fmtDate(e.date) },
              { key: 'description', header: t('common.description', 'Descripción'), sortable: true },
              { key: 'reference', header: t('common.reference', 'Referencia'), mono: true,
                render: (e) => e.reference || '—' },
              { key: 'type', header: t('common.type', 'Tipo'), sortable: true,
                render: (e) => (
                  <span className={`badge-m3 ${e.type === 'auto' ? 'info' : 'neutral'}`}>
                    {TYPE_LABEL[e.type]}
                  </span>
                ) },
              { key: 'totalDebit', header: t('common.total', 'Total'), align: 'right', sortable: true,
                render: (e) => <span className="num">{fmt(e.totalDebit)}</span> },
              { key: 'status', header: t('common.status', 'Estado'), sortable: true,
                render: (e) => <span className={`badge-m3 ${ENTRY_STATUS[e.status]}`}>{e.status}</span> },
            ]}
            rows={filteredEntries}
            rowKey={(e) => e.id}
            pageSize={15}
            onRowClick={setSelected}
            onRefresh={reloadEntries}
            empty={t('accounting.noEntries', 'Sin partidas')}
            emptyIcon="receipt"
            totals={{ totalDebit: <span className="num">{fmt(filteredEntries.reduce((a, e) => a + Number(e.totalDebit || 0), 0))}</span> }}
          />
        </>
      )}

      {/* ── Períodos ── */}
      {tab === 'periodos' && (
        <div className="table-wrap">
          <table className="data-table tbl-stack">
            <thead>
              <tr>
                <th>{t('accounting.periodCol', 'Período')}</th>
                <th>{t('accounting.startDate', 'Inicio')}</th>
                <th>{t('accounting.endDate', 'Fin')}</th>
                <th>{t('common.status', 'Estado')}</th>
                <th>{t('accounting.vouchers', 'Comprobantes')}</th>
              </tr>
            </thead>
            <tbody>
              {periods.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 500 }}>{p.name}</td>
                  <td className="mono muted">{p.startDate}</td>
                  <td className="mono muted">{p.endDate}</td>
                  <td>
                    <span className={`badge-m3 ${PERIOD_STATUS[p.status]}`}>
                      {p.status === 'open' ? t('accounting.open', 'Abierto') : p.status === 'closed' ? t('accounting.closed', 'Cerrado') : t('accounting.locked', 'Bloqueado')}
                    </span>
                  </td>
                  <td className="mono muted">{entries.filter(e => e.periodId === p.id).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Panel detalle comprobante */}
      {selectedEntry && !showNewEntry && (
        <div className="drawer-overlay"
          /* Solo cierra si el clic cayo en el fondo: sin esta guarda,
             un clic dentro del panel burbujea hasta aqui y lo cierra. */
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <EntryDetail entry={selectedEntry} onClose={() => setSelected(null)} onReverse={handleReverse} />
        </div>
      )}

      {(showNewAccount || editingAccount) && (
        <AccountModal key={editingAccount?.id ?? 'nueva'} accounts={accounts} account={editingAccount}
          onSave={handleSaveAccount}
          onClose={() => { setShowNewAccount(false); setEditingAccount(null); }} />
      )}

      {showNewEntry && (
        <NewEntryModal accounts={accounts} periods={periods} onSave={handleNewEntry} onClose={() => setShowNewEntry(false)} />
      )}
    </div>
  );
}
