// Datos de Contabilidad → Partidas automáticas: casos de uso, plantillas de partida,
// su asociación y las cuentas de detalle para elegir en cada línea.
import { useCallback, useEffect, useState } from 'react';
import {
  listAccounts, listJournalTemplates, listPostingRules, listPostingUseCases,
} from '../api/accounting.js';

const VACIO = { useCases: [], templates: [], rules: [], accounts: [], loading: false, error: null };

/**
 * @param {boolean} enabled  Solo carga cuando la pestaña de Contabilidad está a
 *   la vista: sin el módulo de contabilidad, estas rutas responden 403.
 */
export function usePostingTemplates(enabled) {
  const [state, setState] = useState(VACIO);

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const [useCases, templates, rules, accounts] = await Promise.all([
        listPostingUseCases(), listJournalTemplates(), listPostingRules(), listAccounts(),
      ]);
      setState({
        useCases: useCases || [],
        templates: templates || [],
        rules: rules || [],
        // Solo cuentas de detalle: una de agrupación no admite partidas. Las
        // suspendidas vienen para que el editor muestre la que ya tenga una plantilla.
        accounts: (accounts || []).filter((a) => a.allowsEntries !== false),
        loading: false,
        error: null,
      });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);

  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);

  return { ...state, reload };
}
