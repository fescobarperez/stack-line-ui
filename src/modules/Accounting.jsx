// Stackline — Módulo de Contabilidad
import React, { useState, useMemo, useEffect, useId } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Switch from '../components/Switch.jsx';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import AccountingPeriods from '../components/AccountingPeriods.jsx';
import AccountStatusDialog from '../components/AccountStatusDialog.jsx';
import InventoryCheck from '../components/InventoryCheck.jsx';
import ReverseEntryDialog from '../components/ReverseEntryDialog.jsx';
import StatCard from '../components/StatCard.jsx';
import HistorialParcial from '../components/HistorialParcial.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useAccounts, useJournalEntries, usePeriodList } from '../hooks/useAccounting.js';
import { useCostCenters } from '../hooks/useMasters.js';
import { createAccount, createJournalEntry, enableAccount, getAccountUsage, reverseJournalEntry, updateAccount } from '../api/accounting.js';
import { sessionUser } from '../api/auth.js';
import { textoUso, usosDe, usosQueExigenDetalle } from '../lib/accountUsage.js';
import { aceptaPartidas, admiteSubcuentas, cuentasFueraDelArbol, estaSuspendida, nuevaSubcuenta, padresPosibles, problemaDelArbol, siguienteCodigo } from '../lib/accountTree.js';
import { hoyISO } from '../lib/fechas.js';
import { hasPerm } from '../lib/patients.js';
import { periodoDe, problemaDeFecha } from '../lib/periods.js';
import { useTourScreen } from '../tours/TourContext.js';
import i18n from 'i18next';
import { estadoDe } from '../lib/estados.js';

// El árbol admite hasta 9 niveles: cada uno entra 16 px más que el anterior.
const sangria = (level) => (Math.max(1, Number(level) || 1) - 1) * 16;
// Jerarquía del árbol de cuentas sobre la escala M3: con solo dos pesos (400/500)
// los 5 niveles se separan por peso, luego por tamaño y al final por color.
// Del 6 en adelante se ven como el 5.
const LEVEL_STYLE  = {
  1: { fontWeight: 500, fontSize: 14, textTransform: 'uppercase', color: 'var(--text)' },
  2: { fontWeight: 500, fontSize: 14, color: 'var(--text)' },
  3: { fontWeight: 400, fontSize: 14, color: 'var(--text)' },
  4: { fontWeight: 400, fontSize: 12, color: 'var(--text)' },
  5: { fontWeight: 400, fontSize: 12, color: 'var(--muted)' },
};
const estiloNivel = (level) => LEVEL_STYLE[Math.min(Number(level) || 0, 5)];
const TYPE_LABEL    = { get auto() { return i18n.t('accounting.automatica', 'Automática'); }, get manual() { return i18n.t('accounting.manual2', 'Manual'); }, get closing() { return i18n.t('accounting.closingEntry', 'Cierre'); } };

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
// Con `parent` crea una subcuenta de esa cuenta: el nivel y el padre ya están
// decididos y solo se escribe lo que cambia.
export function AccountModal({ accounts, account = null, parent = null, onSave, onClose }) {
  const { t } = useTranslation();
  const editando = !!account;
  const [form, setForm] = useState(() => {
    if (parent) return nuevaSubcuenta(parent, accounts);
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
  // Lo que no deja volverla agrupadora: una agrupadora no recibe partidas.
  const [exigenDetalle, setExigenDetalle] = useState([]);

  const cambiarDetalle = async (v) => {
    set('allowsEntries', v);
    setExigenDetalle([]);
    if (v || !editando || !account.allowsEntries) return;
    try {
      const usos = usosQueExigenDetalle(usosDe(await getAccountUsage(account.id)));
      if (!usos.length) return;
      setExigenDetalle(usos);
      set('allowsEntries', true);
    } catch { /* Sin respuesta no se adivina: al guardar, el ERP lo vuelve a revisar. */ }
  };

  const nivel = Number(form.level);
  const candidatos = useMemo(
    // De una suspendida no cuelga nada nuevo; si ya era su padre, se sigue viendo.
    () => padresPosibles(accounts, nivel).filter(a => a.id !== account?.id && (!estaSuspendida(a) || a.id === account?.parentId)),
    [accounts, nivel, account]);
  const padre = form.parentCode ? accounts.find(a => a.code === form.parentCode) ?? null : null;
  const problema = problemaDelArbol(nivel, padre);
  const esRaiz = nivel === 1;
  const repetida = accounts.find(a => a.code === form.code.trim() && a.id !== account?.id) ?? null;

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

  const cambiarPadre = (id) => colgarDe(id == null ? '' : String(id), form.level);
  const colgarDe = (code, level) => {
    const p = code ? accounts.find(a => a.code === code) ?? null : null;
    const next = { ...form, level, parentCode: code };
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
    e?.preventDefault();
    setIntentado(true);
    if (!form.code.trim() || !form.name.trim() || problema || repetida) return;
    onSave({ ...form, parentId: padre?.id ?? null });
  };

  useTourScreen({
    conPadre: !problema,
    conNombre: Boolean(form.code.trim() && form.name.trim()) && !repetida,
    ponerPadre: (code) => { const p = accounts.find(a => a.code === code); if (p) colgarDe(p.code, String(p.level + 1)); },
    // Respeta lo que ya se escribió, salvo un código que no se pueda usar.
    ponerNombre: ({ name, code }) => setForm(f => ({
      ...f, name: f.name.trim() ? f.name : name, code: f.code.trim() && !repetida ? f.code : padre ? siguienteCodigo(padre, accounts) : code,
    })),
    guardarCuenta: () => handleSubmit(),
  });

  const niveles = [
    { id: '1', name: t('accounting.level1', '1 — Clase') },
    { id: '2', name: t('accounting.level2', '2 — Grupo') },
    { id: '3', name: t('accounting.level3', '3 — Cuenta') },
    { id: '4', name: t('accounting.level4', '4 — Subcuenta') },
    { id: '5', name: t('accounting.level5', '5 — Auxiliar') },
    // Más abajo solo se llega creando subcuentas; se ofrece el que tiene la cuenta.
    ...(nivel > 5 ? [{ id: String(nivel), name: t('accounting.levelDeep', '{{nivel}} — Auxiliar', { nivel }) }] : []),
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{editando
              ? t('accounting.editAccountTitle', 'Editar cuenta {{code}}', { code: account.code })
              : parent
              ? t('accounting.newSubaccountTitle', 'Nueva subcuenta de {{code}} · {{name}}', { code: parent.code, name: parent.name })
              : t('accounting.newAccountTitle', 'Nueva cuenta contable')}</h3>
            {parent && (
              <div className="body-small muted">{t('accounting.level', 'Nivel')} {niveles.find(n => n.id === form.level)?.name}</div>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid">
              {!parent && (<>
                <div className="field" data-tour="acc-level">
                  <label className="field-label">{t('accounting.level', 'Nivel')}</label>
                  <Autocomplete value={form.level} onChange={cambiarNivel}
                    options={niveles}
                    allowClear={false}
                    emptyText={t('common.noMatches', 'Sin coincidencias')}
                    aria-label={t('accounting.level', 'Nivel')} />
                </div>
                <div className="field" data-tour="acc-parent">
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
              </>)}
              {!esRaiz && Number.isInteger(nivel) && candidatos.length === 0 && (
                <div className="field span-2">
                  <div className="cfg-hint">
                    {t('accounting.tree.createParentFirst', 'Todavía no hay cuentas de nivel {{padre}}. Crea primero la de nivel {{padre}}: el árbol del plan de cuentas tiene que estar completo.', { padre: nivel - 1 })}
                  </div>
                </div>
              )}
              {parent?.allowsEntries && (
                <div className="field span-2">
                  <div className="cfg-hint">
                    {t('accounting.subaccountOfDetail', '{{code}} es una cuenta de detalle: conserva sus movimientos y sigue recibiendo partidas.', { code: parent.code })}
                  </div>
                </div>
              )}
              <div className="field" data-tour="acc-code">
                <label className="field-label" htmlFor={`${idCampo}-code`}>{t('accounting.codeRequired', 'Código *')}</label>
                <input id={`${idCampo}-code`} className="field-input mono" placeholder={t('accounting.ej110104', 'Ej: 110104')} value={form.code}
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
              <div className="field span-2" data-tour="acc-name">
                <label className="field-label" htmlFor={`${idCampo}-name`}>{t('accounting.nameRequired', 'Nombre *')}</label>
                <input id={`${idCampo}-name`} className="field-input" value={form.name} onChange={e => set('name', e.target.value)} required autoFocus={!!parent} />
              </div>
              <div className="field span-2">
                <Switch checked={form.allowsEntries} onChange={cambiarDetalle}>
                  {t('accounting.allowsEntries', 'Permite registrar partidas directamente (cuenta de detalle)')}
                </Switch>
              </div>
              {exigenDetalle.length > 0 && (
                <div className="field span-2">
                  <div className="alert" role="alert"><Icon name="alert" size={16} />
                    <div>
                      {t('accounting.mustStayDetail', 'Tiene que seguir siendo de detalle porque recibe partidas de lo siguiente. Cámbialo primero:')}
                      <ul className="confirm-list">{exigenDetalle.map((u) => <li key={u.kind}>{textoUso(t, u)}</li>)}</ul>
                    </div>
                  </div>
                </div>
              )}
              {intentado && problema && (
                <div className="field span-2">
                  <div className="alert" role="alert"><Icon name="alert" size={16} />{textoProblemaArbol(t, problema)}</div>
                </div>
              )}
              {intentado && !problema && repetida && (
                <div className="field span-2">
                  <div className="alert" role="alert"><Icon name="alert" size={16} />
                    {t('accounting.codeTaken', 'Ya existe la cuenta {{code}} · {{name}}. Usa otro código.', { code: repetida.code, name: repetida.name })}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="modal-foot">
            <Button type="button" onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
            <Button icon="check" variant="accent" type="submit" data-tour="acc-create">
              {editando ? t('common.save', 'Guardar') : t('accounting.createAccount', 'Crear cuenta')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Por qué no se puede registrar una partida con esa fecha (lib/periods.js).
function textoFecha(t, p) {
  switch (p.tipo) {
    case 'cerrado': return t('accounting.date.closed', '{{nombre}} está cerrado: elige otra fecha o reábrelo.', p);
    case 'anterior': return t('accounting.date.before', 'La contabilidad está cerrada hasta el {{fecha}}.', p);
    default: return t('accounting.date.future', 'Ese mes aún no tiene período. Revisa la fecha o ábrelo en Períodos contables.');
  }
}

// ── Modal: Nueva partida manual ───────────────────────────────────────────────
const LINEA = { accountCode: '', debit: '', credit: '', description: '', costCenterId: '' };

function NewEntryModal({ accounts, periods, centers, onSave, onClose }) {
  const { t } = useTranslation();
  const leafAccounts = accounts.filter(aceptaPartidas);
  const [form, setForm] = useState({ date: hoyISO(), description: '', reference: '' });
  const [lines, setLines] = useState([LINEA, LINEA]);
  // Sin centros creados, la columna sobra.
  const activos = centers.filter(c => c.active);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setLine = (idx, k, v) => setLines(prev => prev.map((l, i) => i === idx ? { ...l, [k]: v } : l));
  const addLine = () => setLines(prev => [...prev, LINEA]);
  const removeLine = (idx) => setLines(prev => prev.filter((_, i) => i !== idx));

  const totalDebit  = lines.reduce((s, l) => s + (parseFloat(l.debit)  || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);
  const balanced    = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;
  // El período lo decide la fecha: si está cerrado se dice aquí, no al guardar.
  const periodo     = periodoDe(periods, form.date);
  const problema    = problemaDeFecha(periods, form.date);

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!balanced || !form.description || !form.date || problema) return;
    onSave({ ...form, lines, totalDebit, totalCredit });
  };

  useTourScreen({
    conConcepto: Boolean(form.description.trim() && form.date) && !problema,
    partidaCuadra: balanced && lines.every(l => l.accountCode || !(parseFloat(l.debit) || parseFloat(l.credit))),
    ponerConcepto: (texto) => setForm(f => ({ ...f, description: f.description.trim() ? f.description : texto, date: f.date && !problema ? f.date : hoyISO() })),
    // Dos líneas que cuadran, con las cuentas y el monto que ya se hayan puesto.
    ponerLineas: ({ cargos, abono, monto }) => {
      const hay = (code) => leafAccounts.some(a => a.code === code);
      const [una, otra] = lines;
      const alReves = parseFloat(una.credit) > 0 && !(parseFloat(una.debit) > 0);
      const cargo = (alReves ? otra : una).accountCode || cargos.find(hay);
      const contra = [(alReves ? una : otra).accountCode, abono, ...cargos].find(c => c && c !== cargo && hay(c));
      const total = String(Math.max(totalDebit, totalCredit) || monto);
      const [delCargo, deLaContra] = alReves ? [otra, una] : [una, otra];
      setLines([{ ...delCargo, accountCode: cargo, debit: total, credit: '' }, { ...deLaContra, accountCode: contra, debit: '', credit: total }]);
    },
    registrarPartida: () => handleSubmit(),
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: activos.length ? 920 : 760 }} onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t('accounting.newEntryTitle', 'Nueva partida de diario (manual)')}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid" style={{ marginBottom: 16 }}>
              <div className="field" data-tour="ent-date">
                <label className="field-label">{t('accounting.dateRequired', 'Fecha *')}</label>
                <DatePicker value={form.date} onChange={(iso) => set('date', iso)}
                  aria-label={t('common.date', 'Fecha')} />
              </div>
              <div className="field">
                <span className="field-label">{t('accounting.period', 'Período')}</span>
                <div className={`entry-period${problema ? ' error' : ''}`} role="status">
                  {problema ? textoFecha(t, problema)
                    : periodo?.name ?? (form.date ? t('accounting.periodAuto', 'Se abre al guardar') : '—')}
                </div>
              </div>
              <div className="field span-2" data-tour="ent-description">
                <label className="field-label">{t('accounting.descriptionRequired', 'Descripción *')}</label>
                <input className="field-input" value={form.description} onChange={e => set('description', e.target.value)} required placeholder={t('accounting.descriptionPlaceholder', 'Concepto de la partida...')} />
              </div>
              <div className="field">
                <label className="field-label">{t('common.reference', 'Referencia')}</label>
                <input className="field-input mono" value={form.reference} onChange={e => set('reference', e.target.value)} placeholder={t('accounting.ejFac001Chq322', 'Ej: FAC-001, CHQ-322...')} />
              </div>
            </div>

            <table className={`data-table tbl-stack entry-lines ${activos.length ? 'with-centers' : ''}`} data-tour="ent-lines">
              <thead>
                <tr>
                  <th>{t('accounting.account', 'Cuenta')}</th>
                  <th className="right">{t('accounting.debitCol', 'Débito')}</th>
                  <th className="right">{t('accounting.creditCol', 'Crédito')}</th>
                  <th>{t('accounting.note', 'Nota')}</th>
                  {activos.length > 0 && <th>{t('accounting.costCenter', 'Centro de costo')}</th>}
                  <th></th>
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
                      <input className="field-input" maxLength={200} value={line.description} aria-label={t('accounting.note', 'Nota')}
                        onChange={e => setLine(idx, 'description', e.target.value)} />
                    </td>
                    {activos.length > 0 && (
                      <td>
                        <Autocomplete value={line.costCenterId} onChange={(id) => setLine(idx, 'costCenterId', id == null ? '' : String(id))}
                          options={activos.map((c) => ({ id: c.id, name: `${c.code} · ${c.name}` }))}
                          placeholder={t('accounting.noCostCenter', 'Ninguno')}
                          emptyText={t('common.noMatches', 'Sin coincidencias')}
                          aria-label={t('accounting.costCenter', 'Centro de costo')} />
                      </td>
                    )}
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
                  <td colSpan={activos.length ? 3 : 2}>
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
            <Button icon="check" variant="accent" type="submit" disabled={!balanced || !form.date || !!problema} data-tour="ent-save">{t('accounting.registerEntry', 'Registrar partida')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Panel detalle de comprobante ──────────────────────────────────────────────
/** Por qué una partida no se revierte desde aquí, o null si sí se puede. */
function porQueNoSeRevierte(t, e) {
  if (e.type === 'closing') return t('accounting.undo.closing', 'Es el cierre del año: se deshace al reabrir su período.');
  if (e.sourceType === 'bank_transfer') return t('accounting.undo.transfer', 'Viene de una transferencia entre cuentas. Para deshacerla, registra otra en sentido contrario.');
  if (e.sourceType === 'bank_movement') return t('accounting.undo.bankMovement', 'Viene de una comisión, un interés u otro movimiento del banco. Para deshacerla, anota el contrario en Bancos y Cuentas.');
  if (e.sourceType === 'bank_opening') return t('accounting.undo.bankOpening', 'Es el saldo inicial de una cuenta bancaria. Si no iba, corrígelo con una partida manual al revés.');
  if (e.sourceType === 'product_load') return t('accounting.undo.productLoad', 'Es la existencia inicial de una carga del catálogo. Corrige las existencias con un conteo o un ajuste y el libro se corrige solo.');
  if (e.sourceType === 'cash_shift') return t('accounting.undo.cashShift', 'Es la diferencia de un cierre de caja. Si no iba, corrígela con una partida manual al revés.');
  if (e.sourceType === 'project_cost') return t('accounting.undo.projectCost', 'Es un gasto de un proyecto. Bórralo ahí y su partida se deshace sola.');
  if (e.type !== 'manual' || e.sourceType) return t('accounting.undo.auto', 'La hizo el sistema. Para deshacerla, anula el documento de donde salió.');
  return null;
}

/** `original`: la que esta deshace. `reversion`: la que la deshizo. Los dos son números de comprobante. */
function EntryDetail({ entry, centers, original, reversion, puedeRevertir, onOpen, onClose, onReverse }) {
  const { t } = useTranslation();
  const estado = estadoDe('partida', entry.status, t);
  const vigente = entry.status === 'posted' && !original;
  const impedimento = vigente ? porQueNoSeRevierte(t, entry) : null;
  const centro = (id) => centers.find(c => c.id === id)?.name;
  return (
    <div className="drawer">
      <div className="drawer-head">
        <div>
          <div className="drawer-title">{t('accounting.voucher', 'Comprobante')} #{entry.id}</div>
          <div className="muted" style={{ fontSize: 12 }}>{fmtDate(entry.date)} · {TYPE_LABEL[entry.type]}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {vigente && !impedimento && puedeRevertir && (
            <Button style={{ color: 'var(--danger)' }} onClick={() => onReverse(entry)}>{t('accounting.reverse', 'Revertir')}</Button>
          )}
          <button className="icon-btn" onClick={onClose}><Icon name="x" /></button>
        </div>
      </div>

      <div className="drawer-body" style={{ overflowY: 'auto' }} data-tour="acc-voucher">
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
            <StatusBadge tone={estado.tone}>{estado.label}</StatusBadge>
          </div>
          {(original || reversion) && (
            <div className="detail-row">
              <span className="detail-label">{original ? t('accounting.reversalOf', 'Deshace la partida') : t('accounting.reversedWith', 'Se deshizo con')}</span>
              <Button variant="ghost" size="sm" onClick={() => onOpen(original ?? reversion)}>#{original ?? reversion}</Button>
            </div>
          )}
          <div className="detail-row">
            <span className="detail-label">{t('accounting.totalDebit', 'Total débito')}</span>
            <span className="mono" style={{ fontWeight: 500 }}>{fmt(entry.totalDebit)}</span>
          </div>
        </div>

        <table className="data-table tbl-stack voucher-lines">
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
                <td>
                  <div>
                    {line.name}
                    {line.description && line.description !== entry.description && <div className="body-small muted">{line.description}</div>}
                    {centro(line.costCenterId) && <div className="body-small muted">{t('accounting.costCenter', 'Centro de costo')}: {centro(line.costCenterId)}</div>}
                  </div>
                </td>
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
              <td colSpan={2} style={{ fontWeight: 500, color: 'var(--muted)', textAlign: 'right' }}>{t('accounting.totals', 'TOTALES')}</td>
              <td className="right mono" style={{ fontWeight: 500 }}>{fmt(entry.totalDebit)}</td>
              <td className="right mono" style={{ fontWeight: 500 }}>{fmt(entry.totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
        {impedimento && <div className="cfg-note info voucher-note"><Icon name="info" size={16} />{impedimento}</div>}
      </div>
    </div>
  );
}

// ── Módulo principal ──────────────────────────────────────────────────────────
export default function Accounting({ pushToast }) {
  const { t } = useTranslation();
  // Plan de cuentas, pólizas y períodos desde el backend (con fallback al mock).
  const { items: apiAccounts, reload: reloadAccounts } = useAccounts();
  const { items: apiEntries, reload: reloadEntries, ...historial } = useJournalEntries();
  const { items: periods, reload: reloadPeriods } = usePeriodList();
  const { items: centers } = useCostCenters();
  const puedeRevertir = useMemo(() => hasPerm(sessionUser()?.perms || ['*'], 'accounting', 'editar'), []);
  const [creatingPeriod, setCreatingPeriod] = useState(false);
  const [tab, setTab]         = useState('plan');
  const [search, setSearch]   = useState('');
  const [selected, setSelected] = useState(null);
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  // La cuenta de la que se está creando una subcuenta.
  const [parentAccount, setParentAccount] = useState(null);
  // Eliminar o suspender: { account, action }.
  const [statusDialog, setStatusDialog] = useState(null);
  const [showNewEntry, setShowNewEntry]     = useState(false);
  const [reversing, setReversing]           = useState(null);   // la partida que se va a revertir
  const [accounts, setAccounts]   = useState(apiAccounts);
  const entries = apiEntries;
  // Sincroniza la lista local cuando llegan datos del backend.
  useEffect(() => { setAccounts(apiAccounts); }, [apiAccounts]);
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

  // El de hoy; abrir enero en diciembre no lo vuelve el actual.
  const openPeriod = periodoDe(periods, hoyISO()) ?? periods.find(p => p.status === 'open');
  // Las cuenta el ERP: aquí puede que no estén cargadas todas. El desglose solo
  // sale cuando sí están.
  const delPeriodo = entries.filter(e => openPeriod && e.periodId === openPeriod.id);
  const enElPeriodo = openPeriod?.entries ?? delPeriodo.length;
  const deTipo = (tipo) => delPeriodo.filter(e => e.type === tipo).length;
  const totalAutoDebits = entries.filter(e => e.type === 'auto').reduce((s, e) => s + e.totalDebit, 0);

  const cerrarCuenta = () => { setShowNewAccount(false); setEditingAccount(null); setParentAccount(null); };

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
      cerrarCuenta();
      pushToast?.(editando
        ? t('accounting.accountUpdated', 'Cuenta {{code}} actualizada', { code: datos.code })
        : t('accounting.accountCreated', 'Cuenta {{code}} creada', { code: datos.code }), 'success');
    } catch (err) {
      pushToast?.((editando
        ? t('accounting.accountUpdateFailed', 'No se pudo guardar la cuenta: ')
        : t('accounting.accountFailed', 'No se pudo crear la cuenta: ')) + err.message, 'danger');
    }
  };

  const habilitarCuenta = async (a) => {
    try {
      await enableAccount(a.id);
      await reloadAccounts();
      pushToast?.(t('accounting.accountEnabled', 'Cuenta {{code}} habilitada', { code: a.code }), 'success');
    } catch (err) {
      pushToast?.(t('accounting.accountEnableFailed', 'No se pudo habilitar la cuenta: ') + err.message, 'danger');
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
        description: l.description.trim() || null,
        costCenterId: l.costCenterId ? Number(l.costCenterId) : null,
      }));
    if (lines.some(l => l.accountId == null)) {
      pushToast?.(t('accounting.unknownAccount', 'Hay renglones con una cuenta que no existe'), 'danger');
      return;
    }
    try {
      const saved = await createJournalEntry({
        entryDate: form.date,
        entryType: 'manual',
        description: form.description,
        reference: form.reference || null,
        lines,
      });
      await Promise.all([reloadEntries(), reloadPeriods()]);
      setShowNewEntry(false);
      pushToast?.(t('accounting.entryCreated', 'Partida #{{id}} registrada', { id: saved.id }), 'success');
    } catch (err) {
      // El backend rechaza la partida descuadrada o el período cerrado.
      pushToast?.(t('accounting.entryFailed', 'No se pudo registrar la partida: ') + err.message, 'danger');
    }
  };

  const handleReverse = async (motivo) => {
    try {
      const contraria = await reverseJournalEntry(reversing.id, motivo);
      await Promise.all([reloadEntries(), reloadPeriods()]);
      setReversing(null);
      pushToast?.(t('accounting.entryReversed', 'Comprobante #{{id}} revertido con el #{{nuevo}}', { id: reversing.id, nuevo: contraria.id }), 'success');
    } catch (err) {
      pushToast?.(t('accounting.reverseFailed', 'No se pudo revertir: ') + err.message, 'danger');
    }
  };

  const selectedEntry = selected ? entries.find(e => e.id === selected.id) : null;

  // Para el recorrido guiado (tours/accounting.js).
  useTourScreen({
    busy: Boolean(showNewAccount || editingAccount || parentAccount || statusDialog || showNewEntry || reversing || creatingPeriod || selected),
    creandoCuenta: showNewAccount,
    creandoPartida: showNewEntry,
    verPestana: (cual) => { setSelected(null); setTab(cual); },
    nuevaCuenta: () => setShowNewAccount(true),
    cerrarCuenta,
    nuevaPartida: () => setShowNewEntry(true),
    cerrarPartida: () => setShowNewEntry(false),
    verVenta: () => { setTab('partidas'); setSelected(entries.find(e => e.type === 'auto' && e.lines.length > 2) ?? null); },
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('accounting.title', 'Contabilidad')}</h1>
          <div className="page-subtitle">
            {t('accounting.activePeriod', 'Período activo')}: <strong>{openPeriod?.name || '—'}</strong> · {enElPeriodo} {t('accounting.vouchers', 'comprobantes')}
          </div>
        </div>
        <div className="page-head-actions">
          {tab === 'plan' && (
            <Button icon="plus" variant="accent" onClick={() => setShowNewAccount(true)} data-tour="acc-new">{t('accounting.newAccount', 'Nueva cuenta')}
            </Button>
          )}
          {tab === 'partidas' && (
            <Button icon="plus" variant="accent" onClick={() => setShowNewEntry(true)} data-tour="acc-new">{t('accounting.newEntry', 'Nueva partida')}
            </Button>
          )}
          {tab === 'periodos' && (
            <Button icon="plus" variant="accent" onClick={() => setCreatingPeriod(true)}>{t('periods.create', 'Abrir período')}
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="acc-figures">
        <StatCard
          icon="receipt" tone="pri"
          label={t('accounting.statVouchers', 'Comprobantes (período)')}
          value={enElPeriodo}
          foot={delPeriodo.length === enElPeriodo
            ? `${deTipo('auto')} ${t('accounting.automatic', 'automáticas')} · ${deTipo('manual')} ${t('accounting.manual', 'manuales')}` : openPeriod?.name}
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

      <HistorialParcial mostrados={apiEntries.length} total={historial.total} loading={historial.loading} onMas={historial.cargarMas} />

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
        <div className={`tab ${tab === 'cuadre' ? 'active' : ''}`} onClick={() => setTab('cuadre')}>
          {t('inventoryCheck.tab', 'Cuadre de inventario')}
        </div>
        <SlideIndicator />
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
          <div className="table-wrap" data-tour="acc-plan">
            <table className="data-table tbl-stack">
              <thead>
                <tr>
                  <th>{t('common.code', 'Código')}</th>
                  <th>{t('common.name', 'Nombre')}</th>
                  <th>{t('accounting.level', 'Nivel')}</th>
                  <th className="hide-tablet">{t('accounting.normalBalance', 'Saldo normal')}</th>
                  <th>{t('common.type', 'Tipo')}</th>
                  <th style={{ width: 120 }}></th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.map(a => (
                  <tr key={a.code} className={`clickable${estaSuspendida(a) ? ' account-suspended' : ''}`}
                    onClick={() => setEditingAccount(a)}
                    title={t('accounting.editAccount', 'Editar cuenta')}>
                    <td>
                      <span className="mono" style={{ paddingLeft: sangria(a.level), display: 'block', ...estiloNivel(a.level) }}>
                        {a.code}
                      </span>
                    </td>
                    <td>
                      <span style={{ paddingLeft: sangria(a.level), display: 'block', ...estiloNivel(a.level) }}>{a.name}</span>
                    </td>
                    <td className="muted">
                      {t('accounting.levelN', 'Nivel')} {a.level ?? '—'}
                      {problemaPorId.has(a.id) && (
                        <span className="badge-m3 warning" style={{ marginLeft: 8 }} title={textoProblemaArbol(t, problemaPorId.get(a.id))}>
                          {t('accounting.tree.badge', 'Sin padre válido')}
                        </span>
                      )}
                    </td>
                    <td className="hide-tablet">
                      <span className={`badge-m3 ${a.normalBalance === 'debit' ? 'info' : 'warning'}`}>
                        {a.normalBalance === 'debit' ? t('accounting.debitLabel', 'Débito') : t('accounting.creditLabel', 'Crédito')}
                      </span>
                    </td>
                    <td>
                      <span className="account-badges">
                        {a.allowsEntries
                          ? <span className="badge-m3 success">{t('accounting.detail', 'Detalle')}</span>
                          : <span className="badge-m3 neutral">{t('accounting.grouping', 'Agrupadora')}</span>}
                        {estaSuspendida(a) && <span className="badge-m3 warning">{t('accounting.suspended', 'Suspendida')}</span>}
                      </span>
                    </td>
                    <td className="stack-actions">
                      {/* En el teléfono no hay tooltip: cada opción dice qué hace. */}
                      <div className="account-actions" onClick={(e) => e.stopPropagation()}>
                        {admiteSubcuentas(a) && (
                          <Button variant="ghost" size="sm" icon="plus"
                            title={t('accounting.addSubaccount', 'Crear subcuenta de {{code}}', { code: a.code })}
                            aria-label={t('accounting.addSubaccount', 'Crear subcuenta de {{code}}', { code: a.code })}
                            onClick={() => setParentAccount(a)}>
                            <span className="stack-only">{t('accounting.subaccount', 'Subcuenta')}</span>
                          </Button>
                        )}
                        {estaSuspendida(a) ? (
                          <Button variant="ghost" size="sm" icon="play_circle"
                            title={t('accounting.enableAccount', 'Habilitar {{code}}', { code: a.code })}
                            aria-label={t('accounting.enableAccount', 'Habilitar {{code}}', { code: a.code })}
                            onClick={() => habilitarCuenta(a)}>
                            <span className="stack-only">{t('accounting.enable', 'Habilitar')}</span>
                          </Button>
                        ) : (
                          <Button variant="ghost" size="sm" icon="pause_circle" className="quiet"
                            title={t('accounting.suspendAccount', 'Suspender {{code}}', { code: a.code })}
                            aria-label={t('accounting.suspendAccount', 'Suspender {{code}}', { code: a.code })}
                            onClick={() => setStatusDialog({ account: a, action: 'suspend' })}>
                            <span className="stack-only">{t('accounting.suspend', 'Suspender')}</span>
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" icon="trash" className="quiet"
                          title={t('accounting.deleteAccount', 'Eliminar {{code}}', { code: a.code })}
                          aria-label={t('accounting.deleteAccount', 'Eliminar {{code}}', { code: a.code })}
                          onClick={() => setStatusDialog({ account: a, action: 'delete' })}>
                          <span className="stack-only">{t('common.delete', 'Eliminar')}</span>
                        </Button>
                      </div>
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
              options={[{ id: 'all', name: t('accounting.allTypes', 'Todos los tipos') }, { id: 'auto', name: t('accounting.automaticPlural', 'Automáticas') }, { id: 'manual', name: t('accounting.manualPlural', 'Manuales') }, { id: 'closing', name: t('accounting.closingPlural', 'De cierre') }]}
              allowClear={false}
              emptyText={t('common.noMatches', 'Sin coincidencias')}
              aria-label={t('accounting.tipoDePartida', 'Tipo de partida')} />
            <span className="muted" style={{ fontSize: 12 }}>{t('accounting.voucherTotal', '{{count}} comprobantes', { count: filteredEntries.length })}</span>
          </div>
          <div data-tour="acc-entries">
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
                  render: (e) => { const s = estadoDe('partida', e.status, t); return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>; } },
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
          </div>
        </>
      )}

      {/* ── Períodos ── */}
      {tab === 'periodos' && (
        <AccountingPeriods periods={periods} accounts={accounts} pushToast={pushToast}
          creating={creatingPeriod} onCreateEnd={() => setCreatingPeriod(false)}
          onChanged={() => Promise.all([reloadPeriods(), reloadEntries(), reloadAccounts()])} />
      )}

      {/* ── Cuadre de inventario ── */}
      {tab === 'cuadre' && (
        <InventoryCheck accounts={accounts} pushToast={pushToast}
          onPosted={() => Promise.all([reloadEntries(), reloadPeriods()])} />
      )}

      {/* Panel detalle comprobante */}
      {selectedEntry && !showNewEntry && (
        <div className="drawer-overlay"
          /* Solo cierra si el clic cayo en el fondo: sin esta guarda,
             un clic dentro del panel burbujea hasta aqui y lo cierra. */
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <EntryDetail entry={selectedEntry} centers={centers} puedeRevertir={puedeRevertir}
            original={selectedEntry.reversesEntryId} reversion={entries.find(e => e.reversesEntryId === selectedEntry.id)?.id}
            onOpen={(id) => setSelected({ id })} onClose={() => setSelected(null)} onReverse={setReversing} />
        </div>
      )}

      {reversing && <ReverseEntryDialog entry={reversing} onConfirm={handleReverse} onClose={() => setReversing(null)} />}

      {(showNewAccount || editingAccount || parentAccount) && (
        <AccountModal accounts={accounts} account={editingAccount} parent={parentAccount}
          key={editingAccount?.id ?? (parentAccount ? `bajo-${parentAccount.id}` : 'nueva')}
          onSave={handleSaveAccount} onClose={cerrarCuenta} />
      )}

      {statusDialog && (
        <AccountStatusDialog {...statusDialog} pushToast={pushToast}
          onDone={reloadAccounts} onClose={() => setStatusDialog(null)} />
      )}

      {showNewEntry && (
        <NewEntryModal accounts={accounts} periods={periods} centers={centers} onSave={handleNewEntry} onClose={() => setShowNewEntry(false)} />
      )}
    </div>
  );
}
