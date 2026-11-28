// Formulario del editor de plantillas de partida ↔ lo que espera la API
// (/api/accounting/journal-templates). Sin React, para probarlo solo.

export const lineaVacia = (side = 'debit') => ({
  side,
  accountId: null,
  usesDocumentAccount: false,
  amounts: [],
  description: '',
  useCostCenter: true,
});

/** Estado inicial del editor: la plantilla que se edita o una nueva con una línea a cada lado. */
export function formDesde(template, useCases = []) {
  if (template) {
    return {
      useCase: template.useCase,
      name: template.name || '',
      description: template.description || '',
      active: template.active !== false,
      lines: (template.lines || []).map((l) => ({
        side: l.side,
        accountId: l.accountId ?? null,
        usesDocumentAccount: Boolean(l.usesDocumentAccount),
        amounts: l.amounts || [],
        description: l.description || '',
        useCostCenter: l.useCostCenter !== false,
      })),
    };
  }
  return {
    useCase: useCases[0]?.code || '',
    name: '',
    description: '',
    active: true,
    lines: [lineaVacia('debit'), lineaVacia('credit')],
  };
}

/** El cuerpo para guardar o probar la plantilla. */
export function requestDesde(form) {
  return {
    useCase: form.useCase,
    name: form.name.trim(),
    description: form.description.trim() || null,
    active: form.active,
    lines: form.lines.map((l) => ({
      side: l.side,
      accountId: l.accountId == null || l.accountId === '' ? null : Number(l.accountId),
      usesDocumentAccount: Boolean(l.usesDocumentAccount),
      amounts: l.amounts,
      description: l.description.trim() || null,
      useCostCenter: l.useCostCenter,
    })),
  };
}

/**
 * Cambiar el caso de uso: las líneas conservan lo que siga teniendo sentido.
 * Se quitan los montos que el nuevo caso no tiene y la «cuenta del
 * documento» si el nuevo caso no trae ninguna.
 */
export function cambiarCaso(form, useCase) {
  const montos = new Set((useCase?.amounts || []).map((a) => a.key));
  const conDocumento = Boolean(useCase?.documentAccount);
  return {
    ...form,
    useCase: useCase?.code || '',
    lines: form.lines.map((l) => ({
      ...l,
      amounts: l.amounts.filter((k) => montos.has(k)),
      usesDocumentAccount: conDocumento ? l.usesDocumentAccount : false,
    })),
  };
}

/** Marca o desmarca un monto en una línea, en el orden en que los ofrece el caso. */
export function alternarMonto(linea, key, useCase) {
  const tiene = linea.amounts.includes(key);
  const nuevos = tiene ? linea.amounts.filter((k) => k !== key) : [...linea.amounts, key];
  const orden = (useCase?.amounts || []).map((a) => a.key);
  return { ...linea, amounts: nuevos.sort((a, b) => orden.indexOf(a) - orden.indexOf(b)) };
}
