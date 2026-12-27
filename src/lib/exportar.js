// Stackline — Exportar a Excel o PDF
//
// Cada pantalla arma sus tablas una sola vez y sirven para los dos formatos:
//
//   { titulo, cabeceras: [...], filas: [[...]], moneda: [2, 3], totales: [...] }
//
// Los números van como números. Excel los guarda así (se pueden sumar) y el PDF
// los lleva ya escritos: `moneda` dice qué columnas son importes, porque 1500
// puede ser dinero o un conteo. `fuertes` son las filas que van en negrita (los
// subtotales de un balance). El Excel se arma aquí; el PDF, en el ERP. Los dos
// con el mismo encabezado (lib/encabezado.js).
import { crearPdf } from '../api/exports.js';
import { encabezadoDe, filtrosUtiles } from './encabezado.js';
import { descargarBlob } from './saleTicket.js';
import { descargaXlsx, esFilaDeImporte } from './xlsx.js';

/** Lo que se escribe donde no hay dato (un margen sin costo registrado): no es cero. */
export const SIN_DATO = '—';

const esNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const dosDecimales = (n) => n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** La celda como se lee en el PDF. La Q sobra si el título ya la dice: «Total (Q)». */
function escrita(v, importe, conSimbolo) {
  if (v == null) return '';
  if (!esNumero(v)) return String(v);
  const n = v || 0;   // sin esto, un -0 saldría como «-0.00»
  if (importe) return `${conSimbolo ? 'Q ' : ''}${dosDecimales(n)}`;
  return Number.isInteger(n) ? n.toLocaleString('es-GT') : dosDecimales(n);
}

function bloquePdf({ titulo = '', cabeceras, filas, moneda = [], sinSimbolo = false, totales = null, fuertes = [] }) {
  const importes = new Set(moneda);
  const conSimbolo = cabeceras.map((c) => !sinSimbolo && !/\(Q\)|\bQ$/.test(c));
  // Los números se alinean a la derecha, para compararlos de un vistazo.
  const numerica = cabeceras.map((_, i) => importes.has(i) || (filas.some((f) => esNumero(f[i]))
    && filas.every((f) => f[i] == null || f[i] === '' || f[i] === SIN_DATO || esNumero(f[i]))));
  const fila = (f) => {
    const deImporte = esFilaDeImporte(f);
    return cabeceras.map((_, i) => escrita(f[i], deImporte || importes.has(i), conSimbolo[i] && !deImporte));
  };
  return {
    title: titulo,
    columns: cabeceras.map((c, i) => ({ title: c, right: numerica[i] })),
    rows: filas.map(fila),
    totals: totales ? fila(totales) : null,
    strong: fuertes,
  };
}

const conDatos = (bloques) => (bloques || []).filter((b) => b && (b.filas || []).length);

/** Lo que recibe el ERP para armar el PDF. */
export function pedidoPdf({ titulo, nota = '', filtros = [], firma = null, idioma = 'es', bloques }) {
  return {
    title: titulo, subtitle: nota, signature: firma, lang: idioma.slice(0, 2),
    filters: filtrosUtiles(filtros).map(([label, value]) => ({ label, value })),
    blocks: conDatos(bloques).map(bloquePdf),
  };
}

/**
 * Descarga las tablas en el formato pedido.
 *
 * @param {'excel'|'pdf'} formato
 * @param {{nombre: string, titulo: string, nota?: string, filtros?: Array<[string, string]>, firma?: string, idioma?: string, bloques: Array}} datos
 *   `nombre` es el del archivo, sin extensión; `filtros`, con qué se sacó (lib/encabezado.js); `nota`, una
 *   aclaración bajo el título; `firma`, el texto bajo la línea para firmar (solo en el PDF)
 * @returns {Promise<number>} cuántas filas llevó; 0 = no había nada y no se descargó
 */
export async function exportar(formato, { nombre, bloques, ...documento }) {
  const utiles = conDatos(bloques);
  if (!utiles.length) return 0;
  const archivo = nombre.replace(/[\\/:*?"<>|\s]+/g, '-');
  if (formato !== 'pdf') return descargaXlsx(archivo, utiles, await encabezadoDe(documento));
  descargarBlob(await crearPdf(pedidoPdf({ ...documento, bloques: utiles })), `${archivo}.pdf`);
  return utiles.reduce((s, b) => s + b.filas.length, 0);
}
