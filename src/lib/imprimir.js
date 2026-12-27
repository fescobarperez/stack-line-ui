// Stackline — Imprimir un reporte desde el navegador
//
// Abre una ventana solo con el reporte, con el mismo encabezado y las mismas
// tablas que se exportan (lib/exportar.js), y lanza la impresión.
import i18n from 'i18next';
import { encabezadoDe } from './encabezado.js';
import { pedidoPdf } from './exportar.js';
import { MARCA_PNG } from './marcaReportes.js';

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function tabla({ title, columns, rows, totals, strong }, titulo) {
  const fila = (celdas, tag = 'td', clase = '') => `<tr${clase}>${celdas.map((v, i) => `<${tag}${columns[i].right ? ' class="num"' : ''}>${esc(v)}</${tag}>`).join('')}</tr>`;
  const fuertes = new Set(strong);
  return `${title && title !== titulo ? `<h2>${esc(title)}</h2>` : ''}<table class="datos"><thead>${fila(columns.map((c) => c.title), 'th')}</thead>
    <tbody>${rows.map((r, i) => fila(r, 'td', fuertes.has(i) ? ' class="fuerte"' : '')).join('')}${totals ? fila(totals, 'td', ' class="total"') : ''}</tbody></table>`;
}

/** El documento completo. `e` es lo que devuelve `encabezadoDe`. */
export function reporteHTML(e, bloques, firma = null) {
  const tablas = pedidoPdf({ bloques }).blocks;
  const acostada = tablas.some((b) => b.columns.length > 7);
  return `<!doctype html><html lang="${esc((i18n.language || 'es').slice(0, 2))}"><head><meta charset="utf-8"><title>${esc(e.titulo)}</title>
    <style>
      @page{size:letter${acostada ? ' landscape' : ''};margin:12mm;}
      *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
      body{font-family:Helvetica,Arial,sans-serif;color:#25242a;padding:26px;font-size:11px;margin:0;}
      .enc,.reporte{display:flex;justify-content:space-between;gap:24px;}
      .enc{align-items:center;border-bottom:2px solid ${e.color};padding-bottom:8px;}
      .de{display:flex;align-items:center;gap:10px;} .de img{max-width:48px;max-height:48px;} .marca{width:104px;height:24px;flex:none;}
      .empresa{font-size:16px;font-weight:700;} .gris{color:#726a72;font-size:10px;margin-top:2px;}
      .reporte{margin-top:10px;} h1{font-size:20px;margin:0;color:${e.color};} .emitido{text-align:right;flex:none;max-width:40%;}
      .filtros{display:flex;flex-wrap:wrap;gap:6px 28px;margin-top:8px;padding:7px 10px;background:#f7f4f5;}
      .filtros span{display:block;color:#726a72;font-size:9px;}
      h2{font-size:13px;margin:16px 0 6px;break-after:avoid;}
      .datos{width:100%;border-collapse:collapse;margin-top:14px;} h2+.datos{margin-top:0;}
      .datos th,.datos td{padding:4px 6px;text-align:left;vertical-align:top;border-bottom:1px solid #e8dfe3;}
      .datos th{color:${e.color};background:#f7f4f5;font-size:10px;} .datos tr{break-inside:avoid;}
      .datos .num{text-align:right;font-variant-numeric:tabular-nums;} .datos td.num{white-space:nowrap;}
      .fuerte td,.total td{font-weight:700;} .total td{border-top:1.5px solid ${e.color};border-bottom:none;}
      .firma{width:220px;margin:60px auto 0;border-top:1px solid #25242a;padding-top:4px;text-align:center;}
      @media print{body{padding:0;}}
    </style></head><body>
    <div class="enc"><div class="de">${e.logo ? `<img src="${esc(e.logo)}" alt="">` : ''}<div><div class="empresa">${esc(e.empresa)}</div>${e.contacto ? `<div class="gris">${esc(e.contacto)}</div>` : ''}</div></div>
      <img class="marca" src="data:image/png;base64,${MARCA_PNG}" alt="Stackline"></div>
    <div class="reporte"><div><h1>${esc(e.titulo)}</h1>${e.nota ? `<div class="gris">${esc(e.nota)}</div>` : ''}</div><div class="gris emitido">${esc(e.emitido)}</div></div>
    ${e.filtros.length ? `<div class="filtros">${e.filtros.map(([n, v]) => `<div><span>${esc(n)}</span>${esc(v)}</div>`).join('')}</div>` : ''}
    ${tablas.map((b) => tabla(b, e.titulo)).join('')}
    ${firma ? `<div class="firma">${esc(firma)}</div>` : ''}
    <script>window.onload=function(){window.print();}</script></body></html>`;
}

/** @param {{titulo: string, nota?: string, filtros?: Array, firma?: string, bloques: Array}} reporte */
export async function imprimirReporte({ firma, bloques, ...documento }) {
  // La ventana se abre antes de pedir nada: después del clic, el navegador la bloquearía.
  const w = window.open('', '_blank', 'width=980,height=680');
  if (!w) { alert(i18n.t('common.allowPopups', 'Permite las ventanas emergentes para imprimir.')); return; }
  const encabezado = await encabezadoDe(documento);
  w.document.write(reporteHTML(encabezado, bloques, firma));
  w.document.close();
}
