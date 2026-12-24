// Reglas del árbol del plan de cuentas: el árbol tiene que estar completo.
//
// Una cuenta de nivel 1 (clase) es raíz y no lleva padre. Una de nivel N > 1
// cuelga de una de nivel N − 1: no existe un nivel 2 sin su nivel 1. Son las
// mismas reglas que valida el backend (AccountTreeRules); aquí sirven para
// guiar el formulario y señalar las cuentas que ya están fuera del árbol.

export const NIVEL_MAXIMO = 9;

const nivelDe = (cuenta) => {
  const n = Number(cuenta?.level);
  return Number.isInteger(n) ? n : null;
};

/** Las cuentas que pueden ser padre de una de este nivel: las del nivel anterior. */
export function padresPosibles(cuentas, nivel) {
  const n = Number(nivel);
  if (!Number.isInteger(n) || n <= 1) return [];
  return (cuentas ?? []).filter((c) => nivelDe(c) === n - 1);
}

/**
 * Qué está mal con el nivel y la cuenta padre, o null si está bien.
 * Devuelve { tipo, nivel, padreNivel } para que la pantalla lo traduzca:
 *   'nivel'      el nivel no está entre 1 y NIVEL_MAXIMO
 *   'raizConPadre' una de nivel 1 con cuenta padre
 *   'sinPadre'   una de nivel N > 1 sin cuenta padre
 *   'nivelPadre' la cuenta padre no es del nivel anterior
 */
export function problemaDelArbol(nivel, padre) {
  const n = Number(nivel);
  if (!Number.isInteger(n) || n < 1 || n > NIVEL_MAXIMO) return { tipo: 'nivel', nivel: null, padreNivel: null };
  if (n === 1) return padre ? { tipo: 'raizConPadre', nivel: 1, padreNivel: nivelDe(padre) } : null;
  if (!padre) return { tipo: 'sinPadre', nivel: n, padreNivel: null };
  const pn = nivelDe(padre);
  if (pn !== n - 1) return { tipo: 'nivelPadre', nivel: n, padreNivel: pn };
  return null;
}

/**
 * Las cuentas que hoy rompen el árbol (creadas antes de la regla, o con
 * otra numeración que la migración no pudo colgar), en el orden del plan.
 */
export function cuentasFueraDelArbol(cuentas) {
  const lista = cuentas ?? [];
  const porId = new Map(lista.map((c) => [c.id, c]));
  return lista
    .map((c) => {
      const padre = c.parentId != null ? porId.get(c.parentId) ?? null : null;
      // Un padre que no está en la lista (borrado, de otra empresa) cuenta como ninguno.
      return { cuenta: c, problema: problemaDelArbol(c.level, padre) };
    })
    .filter((x) => x.problema);
}

/**
 * El siguiente código libre bajo una cuenta padre, siguiendo la numeración
 * que ya usan sus hermanas (110101, 110102 → 110103). Sin hermanas, la del
 * catálogo: un dígito bajo una clase (1 → 11) y dos de ahí en adelante
 * (11 → 1101). Vacío si los códigos no son numéricos y no hay cómo seguirlos.
 */
export function siguienteCodigo(padre, cuentas) {
  if (!padre?.code || !/^\d+$/.test(padre.code)) return '';
  const base = padre.code;
  const sufijos = (cuentas ?? [])
    .filter((c) => (c.parentId === padre.id || nivelDe(c) === nivelDe(padre) + 1)
      && typeof c.code === 'string' && c.code.length > base.length
      && c.code.startsWith(base) && /^\d+$/.test(c.code))
    .map((c) => c.code.slice(base.length));
  const largo = sufijos.length
    ? Math.max(...sufijos.map((s) => s.length))
    : (nivelDe(padre) === 1 ? 1 : 2);
  const siguiente = Math.max(0, ...sufijos.filter((s) => s.length === largo).map(Number)) + 1;
  return siguiente < 10 ** largo ? base + String(siguiente).padStart(largo, '0') : '';
}

/** Suspendida: conserva su historia, pero no entra en partidas nuevas. */
export const estaSuspendida = (cuenta) => cuenta?.active === false;

/** ¿Se puede elegir en una partida? Solo las de detalle y habilitadas. */
export const aceptaPartidas = (cuenta) => !!cuenta?.allowsEntries && !estaSuspendida(cuenta);

/** ¿Se le puede colgar una subcuenta? Sí, salvo que esté suspendida, no tenga nivel válido o ya sea el último. */
export function admiteSubcuentas(cuenta) {
  const n = nivelDe(cuenta);
  return n !== null && n >= 1 && n < NIVEL_MAXIMO && !estaSuspendida(cuenta);
}

/**
 * El formulario de una cuenta que cuelga de otra: nivel siguiente, código
 * libre y el saldo normal del padre. Si es de detalle o agrupadora se copia de
 * sus hermanas; sin ellas, el detalle empieza en el nivel 4 (subcuenta).
 */
export function nuevaSubcuenta(padre, cuentas) {
  const nivel = nivelDe(padre) + 1;
  const hermanas = (cuentas ?? []).filter((c) => c.parentId === padre.id);
  return {
    code: siguienteCodigo(padre, cuentas),
    parentCode: padre.code,
    name: '',
    level: String(nivel),
    normalBalance: padre.normalBalance ?? 'debit',
    allowsEntries: hermanas.length ? hermanas.some((c) => c.allowsEntries) : nivel >= 4,
  };
}
