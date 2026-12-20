// NIT guatemalteco: normalización y dígito verificador (módulo 11).
//
// Es el mismo cálculo que NitGuatemala en el backend. Repetirlo aquí evita
// mandar a consultar a la SAT un NIT que ya se sabe mal tecleado, y deja
// avisar en el momento sin esperar la red.

export const CONSUMIDOR_FINAL = 'CF';

/** Mayúsculas y sin espacios, guiones, puntos ni diagonales. «C/F» → «CF». */
export function normalizarNit(nit) {
  return String(nit ?? '').trim().toUpperCase().replace(/[\s\-./]/g, '');
}

export const esConsumidorFinal = (nit) => normalizarNit(nit) === CONSUMIDOR_FINAL;

/** Forma correcta y dígito verificador que cuadra. «CF» no cuenta como NIT. */
export function nitValido(nit) {
  const v = normalizarNit(nit);
  if (!/^\d{1,12}[\dK]$/.test(v)) return false;
  return digitoVerificador(v.slice(0, -1)) === v.slice(-1);
}

export function digitoVerificador(base) {
  let suma = 0;
  for (let i = base.length - 1, peso = 2; i >= 0; i--, peso++) suma += Number(base[i]) * peso;
  const verificador = (11 - (suma % 11)) % 11;
  return verificador === 10 ? 'K' : String(verificador);
}

/**
 * CUI del DPI: 8 dígitos, un verificador, 2 de departamento (01–22) y 2 de
 * municipio. Desde 2025 la SAT lo acepta como NIT en la factura, así que un
 * CUI bien escrito no es un «NIT inválido» aunque no cuadre el módulo 11.
 */
export function cuiValido(cui) {
  const v = normalizarNit(cui);
  if (!/^\d{13}$/.test(v)) return false;
  const depto = Number(v.slice(9, 11));
  const muni = Number(v.slice(11, 13));
  if (depto < 1 || depto > 22 || muni < 1) return false;
  let total = 0;
  for (let i = 0; i < 8; i++) total += Number(v[i]) * (i + 2);
  return total % 11 === Number(v[8]);
}

/** Lo que puede ir como receptor de una factura: CF, un NIT o un CUI válidos. */
export const identificacionValida = (v) => esConsumidorFinal(v) || nitValido(v) || cuiValido(v);

/** ¿Se escribió un número de identificación (dígitos, guiones, K) y no un nombre? */
export const pareceNumero = (texto) => /\d/.test(String(texto ?? '')) && /^[\d\s\-./Kk]+$/.test(String(texto).trim());

/**
 * ¿Lo que se escribió en un buscador parece un NIT? Sirve para ofrecer la
 * consulta a la SAT solo cuando tiene sentido: dígitos con verificador válido.
 */
export const pareceNit = (texto) => /\d/.test(String(texto ?? '')) && nitValido(texto);
