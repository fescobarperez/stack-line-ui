import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import AssistantWidget from './AssistantWidget.jsx';
import { agentReducer, aplicarEventos, estadoInicial, hayCompraEnRevision, vistaPanel } from './agentReducer.js';
import PurchasePreview, { cambiosDelFormulario, formularioDesde } from './PurchasePreview.jsx';
import { verAdjunto } from '../api/agent.js';
import {
  adjuntosActivos, archivoDeLista, base64DeDataUrl, bytesDeBase64, errorAdjunto, firmaPdf, imagenesDelTurno,
  medidasReducidas, prepararPdf, revisarArchivo, tipoArrastre,
} from './adjuntos.js';

// «Ver factura» baja el archivo con la sesión: aquí, de mentira.
vi.mock('../api/agent.js', async (original) => ({ ...(await original()), verAdjunto: vi.fn(), verRespaldoCompra: vi.fn() }));

const bytes = (texto) => new TextEncoder().encode(texto);
/** Lo que el navegador da al arrastrar: solo los tipos, no los archivos. */
const arrastre = (...tipos) => ({
  types: ['Files'],
  items: tipos.map((type) => ({ kind: 'file', type })),
  files: [],
  dropEffect: 'none',
});

/** La tarjeta purchase_preview tal como la arma agents-services (CompraCards.previo). */
function borrador(cambios = {}) {
  return {
    status: 'draft',
    version: 1,
    ready: false,
    attachment_id: 41,
    supplier: { id: 7, name: 'Distribuidora El Sol', nit: '12345678', status: 'existing' },
    doc_number: 'A1-77',
    invoice_date: '2026-11-20',
    due_date: '2026-12-20',
    branch_id: 3,
    branches: [{ id: 3, name: 'Central' }, { id: 4, name: 'Norte' }],
    lines: [
      {
        index: 0, description: 'Jeringa 5 ml', code: 'JER-5', qty: 10, qty_label: '10', unit: 'u',
        unit_price: 2.5, unit_price_label: 'Q 2.50', line_total: 25, line_total_label: 'Q 25.00',
        action: 'existing', product_id: 5, product_name: 'Jeringa 5 ml', product_sku: 'JER-5', match: 'codigo',
        candidates: [], lot_control: 'none', problems: [],
      },
      {
        index: 1, description: 'Guantes de nitrilo talla M', qty: 1, qty_label: '1',
        unit_price: 80, unit_price_label: 'Q 80.00', line_total: 80, line_total_label: 'Q 80.00',
        action: 'missing', candidates: [{ id: 11, name: 'Guantes nitrilo S', sku: 'GU-S' }, { id: 12, name: 'Guantes nitrilo L', sku: 'GU-L' }],
        lot_control: 'none', problems: ['Elija el producto'],
      },
    ],
    taxes: [{ code: 'IVA', name: 'IVA', rate: 12, amount_label: 'Q 11.25', recoverable: true }],
    subtotal_label: 'Q 93.75',
    tax_total_label: 'Q 11.25',
    total: 105,
    total_label: 'Q 105.00',
    inventory_cost_label: 'Q 93.75',
    errors: ['Falta elegir el producto del renglón 2.'],
    warnings: [],
    ...cambios,
  };
}

const tarjeta = (data) => ({ type: 'card', card: 'purchase_preview', data });

describe('adjuntos · lógica pura', () => {
  it('el ajuste solo se apaga con false', () => {
    expect(adjuntosActivos(undefined)).toBe(true);
    expect(adjuntosActivos('true')).toBe(true);
    expect(adjuntosActivos(' FALSE ')).toBe(false);
  });

  it('reduce al lado máximo sin agrandar nunca', () => {
    expect(medidasReducidas(4000, 3000, 2000)).toEqual({ ancho: 2000, alto: 1500 });
    expect(medidasReducidas(1200, 900, 2000)).toEqual({ ancho: 1200, alto: 900 });
    expect(medidasReducidas(1000, 5000, 2000)).toEqual({ ancho: 400, alto: 2000 });
  });

  it('mide el base64 y lo saca del data URL', () => {
    expect(bytesDeBase64('QUJD')).toBe(3);
    expect(bytesDeBase64('QUI=')).toBe(2);
    expect(base64DeDataUrl('data:image/jpeg;base64,QUJD')).toBe('QUJD');
  });

  it('acepta imágenes y PDF; rechaza lo demás o lo enorme, antes de abrirlo', () => {
    expect(revisarArchivo({ type: 'application/pdf', size: 10 })).toBeNull();
    expect(revisarArchivo({ type: '', name: 'Factura.PDF', size: 10 })).toBeNull();
    expect(revisarArchivo({ type: 'application/pdf', size: 6 * 1024 * 1024 })?.clave).toBe('assistant.attachPdfTooBig');
    expect(revisarArchivo({ type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'f.docx', size: 10 })?.clave)
      .toBe('assistant.attachNotSupported');
    expect(revisarArchivo({ type: 'image/jpeg', size: 30 * 1024 * 1024 })?.clave).toBe('assistant.attachTooBig');
    expect(revisarArchivo({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(errorAdjunto(new Error('decode')).clave).toBe('assistant.attachDecode');
    expect(errorAdjunto(new Error('pdf_decode')).clave).toBe('assistant.attachPdfDecode');
    expect(errorAdjunto(new Error('pdf_too_big')).clave).toBe('assistant.attachPdfTooBig');
    expect(errorAdjunto({ status: 500 }).clave).toBe('assistant.attachFailed');
  });

  it('un PDF sube tal cual, solo si de verdad es un PDF', async () => {
    expect(firmaPdf(bytes('%PDF-1.7\n'))).toBe(true);
    expect(firmaPdf(bytes('\r\n%PDF-1.4'))).toBe(true);
    expect(firmaPdf(bytes('%PD'))).toBe(false);
    expect(firmaPdf(bytes(`${'x'.repeat(1100)}%PDF-1.4`))).toBe(false);

    const pdf = new File(['%PDF-1.7\nhola'], 'Factura 998877.pdf', { type: 'application/pdf' });
    const r = await prepararPdf(pdf);
    expect(r).toMatchObject({ mimeType: 'application/pdf', fileName: 'Factura 998877.pdf', miniatura: null, pdf: true, bytes: 13 });
    expect(atob(r.contentBase64)).toBe('%PDF-1.7\nhola');

    await expect(prepararPdf(new File(['<html>'], 'falso.pdf', { type: 'application/pdf' }))).rejects.toThrow('pdf_decode');
  });

  it('al arrastrar distingue archivos válidos, inválidos y lo que no son archivos', () => {
    expect(tipoArrastre(arrastre('application/pdf'))).toBe('valido');
    expect(tipoArrastre(arrastre('image/png', 'text/plain'))).toBe('valido');
    expect(tipoArrastre(arrastre('application/zip'))).toBe('invalido');
    // Sin tipo (Safari al entrar) se acepta y se revisa al soltar.
    expect(tipoArrastre({ types: ['Files'], items: [] })).toBe('valido');
    expect(tipoArrastre({ types: ['text/plain'], items: [{ kind: 'string', type: 'text/plain' }] })).toBeNull();
    expect(tipoArrastre(undefined)).toBeNull();

    const zip = { name: 'a.zip', type: 'application/zip' };
    const pdf = { name: 'f.pdf', type: 'application/pdf' };
    expect(archivoDeLista([zip, pdf])).toBe(pdf);
    expect(archivoDeLista([zip])).toBe(zip);
    expect(archivoDeLista([])).toBeNull();
  });

  it('al turno solo viaja la referencia en el ERP', () => {
    expect(imagenesDelTurno([{ id: 41, mimeType: 'image/jpeg', miniatura: 'data:…' }, { estado: 'subiendo' }]))
      .toEqual([{ source: 'erp', ref: '41', mime_type: 'image/jpeg' }]);
  });
});

describe('agentReducer · compra', () => {
  it('la compra en revisión manda en el panel; descartada sale', () => {
    let s = aplicarEventos(estadoInicial(), [{ type: 'card', card: 'quote_preview', data: { number: 'COT-1' } }, tarjeta(borrador())]);
    expect(vistaPanel(s.panel)).toBe('compra');
    expect(hayCompraEnRevision(s)).toBe(true);

    s = aplicarEventos(s, [tarjeta({ status: 'discarded' })]);
    expect(s.panel.purchase).toBeNull();
    expect(vistaPanel(s.panel)).toBe('cotizacion');
  });

  it('registrada ya no cuenta como pendiente', () => {
    const s = aplicarEventos(estadoInicial(), [tarjeta({ status: 'registered', doc_number: 'A1-77' })]);
    expect(vistaPanel(s.panel)).toBe('compra');
    expect(hayCompraEnRevision(s)).toBe(false);
  });

  it('el mensaje del usuario lleva la miniatura de la imagen o el nombre del PDF', () => {
    const s = agentReducer(estadoInicial(), { type: 'enviar', request: {}, textoUsuario: '', imagenesUsuario: [{ miniatura: 'data:x', nombre: 'f.jpg' }] });
    expect(s.messages.at(-1)).toEqual({ id: 1, role: 'user', text: '', images: [{ miniatura: 'data:x', nombre: 'f.jpg' }] });
  });
});

describe('PurchasePreview · cambios del formulario', () => {
  it('sin cambios no manda nada', () => {
    const c = borrador();
    expect(cambiosDelFormulario(c, formularioDesde(c))).toBeNull();
  });

  it('manda solo lo tocado, con la versión', () => {
    const c = borrador();
    const f = formularioDesde(c);
    f.docNumber = 'A1-0077';
    f.branchId = '4';
    f.lines[0].qty = '12,5';
    f.lines[1].producto = '12';
    expect(cambiosDelFormulario(c, f, { 12: 'Guantes nitrilo L' })).toEqual({
      version: 1,
      doc_number: 'A1-0077',
      branch_id: 4,
      lines: [
        { index: 0, qty: '12.5' },
        { index: 1, product_id: 12, product_name: 'Guantes nitrilo L' },
      ],
    });
  });

  it('crear u omitir un renglón', () => {
    const c = borrador();
    const f = formularioDesde(c);
    f.lines[0].producto = '__omitir';
    f.lines[1].producto = '__nuevo';
    f.lines[1].nuevoNombre = 'Guantes nitrilo M';
    expect(cambiosDelFormulario(c, f).lines).toEqual([
      { index: 0, skip: true },
      { index: 1, new_name: 'Guantes nitrilo M' },
    ]);
  });
});

describe('AssistantWidget · compra desde la foto de la factura', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    await i18n.changeLanguage('es');
  });

  function montar(respuestas) {
    const turn = vi.fn(async () => {
      const r = respuestas.shift();
      return { conversation_id: 'cnv_1', turn_id: 'trn_1', events: r };
    });
    const cliente = { turn, reset: vi.fn() };
    const subirImagen = vi.fn(async (a) => ({ id: 41, mimeType: a.mimeType, sizeBytes: 1234 }));
    const prepararArchivo = vi.fn(async (f) => (f.type === 'application/pdf'
      ? { contentBase64: 'JVBERi0=', mimeType: 'application/pdf', fileName: f.name, miniatura: null, bytes: 5, pdf: true }
      : { contentBase64: 'QUJD', mimeType: 'image/jpeg', fileName: 'factura.jpg', miniatura: 'data:image/jpeg;base64,QUJD', bytes: 3 }));
    render(
      <ConfirmProvider>
        <AssistantWidget cliente={cliente} cargarAjustes={async () => []} subirImagen={subirImagen} prepararArchivo={prepararArchivo} />
      </ConfirmProvider>,
    );
    return { turn, subirImagen, prepararArchivo };
  }

  const panel = () => screen.getByRole('complementary', { name: 'Panel de trabajo' });

  it('adjunta la factura, la envía por referencia y registra con dos clics', async () => {
    const user = userEvent.setup();
    const { turn, subirImagen } = montar([
      [{ type: 'text', text: 'Leí la factura A1-77 de Distribuidora El Sol.' }, tarjeta(borrador())],
      [{ type: 'text', text: 'Listo. Revise la compra.' }, tarjeta(borrador({ version: 2, ready: true, errors: [],
        lines: borrador().lines.map((l) => (l.index === 1 ? { ...l, action: 'existing', product_id: 11, product_name: 'Guantes nitrilo S', candidates: [], problems: [] } : l)) }))],
      [{ type: 'text', text: 'Compra registrada.' }, tarjeta({ status: 'registered', version: 3, doc_number: 'A1-77',
        supplier: { id: 7, name: 'Distribuidora El Sol', created: false }, invoice_id: 100, purchase_order_number: 'OC-000050',
        received_lines: 2, created_products: 0, subtotal_label: 'Q 93.75', tax_total_label: 'Q 11.25', total_label: 'Q 105.00' })],
    ]);

    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    const archivo = new File(['x'], 'factura.jpg', { type: 'image/jpeg' });
    const selector = document.querySelector('.assistant-composer input[type="file"]');
    fireEvent.change(selector, { target: { files: [archivo] } });

    expect(await screen.findByText('Se enviará con su mensaje')).toBeInTheDocument();
    expect(subirImagen).toHaveBeenCalledWith({ contentBase64: 'QUJD', mimeType: 'image/jpeg', fileName: 'factura.jpg' });

    // Sin texto también se puede enviar: la imagen sola es el mensaje.
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(turn.mock.calls[0][0].input).toEqual({ type: 'text', images: [{ source: 'erp', ref: '41', mime_type: 'image/jpeg' }] });
    expect(await screen.findByText(/Leí la factura/)).toBeInTheDocument();
    expect(screen.getByRole('log').querySelector('.assistant-msg-images img')).toBeInTheDocument();

    // El panel muestra la compra; el renglón dudoso ofrece sus candidatos.
    expect(within(panel()).getByText('Distribuidora El Sol')).toBeInTheDocument();
    expect(within(panel()).getByText('Falta elegir el producto del renglón 2.')).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Registrar compra' })).toBeDisabled();
    await user.click(within(panel()).getByRole('button', { name: 'Guantes nitrilo S · GU-S' }));
    expect(turn.mock.calls[1][0].input).toEqual({
      type: 'action', action_id: 'compra_editar',
      payload: { version: 1, lines: [{ index: 1, product_id: 11, product_name: 'Guantes nitrilo S' }] },
    });
    await screen.findByText('Listo. Revise la compra.');

    // Registrar es una escritura: el primer clic pide confirmación con el total.
    await user.click(within(panel()).getByRole('button', { name: 'Registrar compra' }));
    expect(turn).toHaveBeenCalledTimes(2);
    await user.click(within(panel()).getByRole('button', { name: 'Confirmar registro por Q 105.00' }));
    expect(turn.mock.calls[2][0].input).toEqual({ type: 'action', action_id: 'compra_registrar', payload: { version: 2 } });
    expect(await within(panel()).findByText('OC-000050')).toBeInTheDocument();
    expect(within(panel()).getAllByText('Compra registrada').length).toBeGreaterThan(0);
  });

  it('quitar la imagen antes de enviar no manda nada', async () => {
    const user = userEvent.setup();
    const { turn } = montar([]);
    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    const selector = document.querySelector('.assistant-composer input[type="file"]');
    fireEvent.change(selector, { target: { files: [new File(['x'], 'f.jpg', { type: 'image/jpeg' })] } });
    await screen.findByText('Se enviará con su mensaje');
    await user.click(screen.getByRole('button', { name: 'Quitar adjunto' }));
    expect(screen.queryByText('Se enviará con su mensaje')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(turn).not.toHaveBeenCalled();
  });

  it('con el ajuste apagado no hay clip', async () => {
    const user = userEvent.setup();
    render(
      <ConfirmProvider>
        <AssistantWidget cliente={{ turn: vi.fn(), reset: vi.fn() }}
          cargarAjustes={async () => [{ settingKey: 'assistant.attachments.enabled', settingValue: 'false' }]} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Adjuntar archivo' })).not.toBeInTheDocument());
    // Tampoco se activa la zona para soltar archivos.
    const chat = document.querySelector('.assistant-chat');
    fireEvent.dragEnter(chat, { dataTransfer: arrastre('application/pdf') });
    expect(screen.queryByText('Suelte el archivo para adjuntarlo')).not.toBeInTheDocument();
  });

  it('arrastrar un PDF sobre el chat activa la zona y al soltarlo se adjunta', async () => {
    const user = userEvent.setup();
    const { turn, subirImagen } = montar([[{ type: 'text', text: 'Leí el PDF.' }]]);
    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    expect(screen.getByRole('button', { name: 'Adjuntar archivo' })).toBeInTheDocument();
    const chat = document.querySelector('.assistant-chat');

    // Un tipo que no se puede adjuntar no activa nada, pero tampoco se abre en la pestaña.
    const zip = arrastre('application/zip');
    expect(fireEvent.dragOver(chat, { dataTransfer: zip })).toBe(false);
    expect(zip.dropEffect).toBe('none');
    expect(screen.queryByText('Suelte el archivo para adjuntarlo')).not.toBeInTheDocument();

    // Un PDF sí: aparece la zona; salir del chat la quita.
    fireEvent.dragEnter(chat, { dataTransfer: arrastre('application/pdf') });
    const zona = screen.getByText('Suelte el archivo para adjuntarlo').closest('.assistant-drop');
    expect(zona).toBeInTheDocument();
    fireEvent.dragLeave(zona, { dataTransfer: arrastre('application/pdf') });
    expect(screen.queryByText('Suelte el archivo para adjuntarlo')).not.toBeInTheDocument();

    fireEvent.dragEnter(chat, { dataTransfer: arrastre('application/pdf') });
    const pdf = new File(['%PDF-1.7'], 'Factura 998877.pdf', { type: 'application/pdf' });
    fireEvent.drop(document.querySelector('.assistant-drop'), { dataTransfer: { ...arrastre('application/pdf'), files: [pdf] } });
    expect(screen.queryByText('Suelte el archivo para adjuntarlo')).not.toBeInTheDocument();

    expect(await screen.findByText('Se enviará con su mensaje')).toBeInTheDocument();
    expect(screen.getByText('Factura 998877.pdf')).toBeInTheDocument();
    expect(subirImagen).toHaveBeenCalledWith({ contentBase64: 'JVBERi0=', mimeType: 'application/pdf', fileName: 'Factura 998877.pdf' });

    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(turn.mock.calls[0][0].input).toEqual({ type: 'text', images: [{ source: 'erp', ref: '41', mime_type: 'application/pdf' }] });
    await screen.findByText('Leí el PDF.');
    expect(within(screen.getByRole('log')).getByText('Factura 998877.pdf').closest('.assistant-msg-file')).toBeInTheDocument();
  });

  it('un archivo soltado fuera del chat no se adjunta ni lo abre el navegador', async () => {
    const user = userEvent.setup();
    const { subirImagen } = montar([]);
    await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
    const fuera = document.querySelector('.assistant-tabs') ?? document.querySelector('.assistant');
    const dt = { ...arrastre('application/pdf'), files: [new File(['%PDF-'], 'f.pdf', { type: 'application/pdf' })] };
    expect(fireEvent.dragOver(fuera, { dataTransfer: dt })).toBe(false);
    expect(dt.dropEffect).toBe('none');
    expect(fireEvent.drop(fuera, { dataTransfer: dt })).toBe(false);
    expect(subirImagen).not.toHaveBeenCalled();
  });
});

describe('PurchasePreview · ver la factura', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    URL.createObjectURL = vi.fn(() => 'blob:factura');
    URL.revokeObjectURL = vi.fn();
  });

  it('un PDF se abre en el visor de PDF, con enlace para abrirlo aparte', async () => {
    const user = userEvent.setup();
    verAdjunto.mockResolvedValue(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    render(<PurchasePreview compra={borrador()} pendiente={false} onEditar={vi.fn()} onRegistrar={vi.fn()} onDescartar={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Ver factura' }));
    const visor = await screen.findByRole('dialog', { name: 'A1-77' });
    expect(verAdjunto).toHaveBeenCalledWith(41);
    expect(visor.querySelector('iframe')).toHaveAttribute('src', 'blob:factura');
    expect(within(visor).getByRole('link', { name: 'Abrir en otra pestaña' })).toHaveAttribute('href', 'blob:factura');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('una foto sigue abriéndose en el visor de imágenes', async () => {
    const user = userEvent.setup();
    verAdjunto.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }));
    render(<PurchasePreview compra={borrador()} pendiente={false} onEditar={vi.fn()} onRegistrar={vi.fn()} onDescartar={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Ver factura' }));
    const visor = await screen.findByRole('dialog', { name: 'A1-77' });
    expect(visor.querySelector('img')).toBeInTheDocument();
    expect(visor.querySelector('iframe')).toBeNull();
  });
});
