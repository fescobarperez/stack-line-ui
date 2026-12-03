import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import AssistantWidget from './AssistantWidget.jsx';
import { crearSimulador } from '../test/guionAgente.js';
import { ESPERA_CIERRE_MS, MAX_REINICIOS_VACIOS, SILENCIO_MS } from './dictado.js';

// SpeechRecognition de mentira: guarda cada instancia para disparar sus eventos.
let instancias = [];
class ReconocedorFalso {
  constructor() {
    this.lang = '';
    this.iniciado = false;
    this.detenido = false;
    instancias.push(this);
  }
  start() { this.iniciado = true; }
  stop() { this.detenido = true; }
  abort() { this.abortado = true; }
}

const resultado = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });
const ultimo = () => instancias[instancias.length - 1];

async function montar({ ajustes = [], pushToast = vi.fn() } = {}) {
  const user = userEvent.setup();
  render(
    <ConfirmProvider>
      <AssistantWidget
        cliente={crearSimulador({ demoraMs: 0 })}
        pushToast={pushToast}
        cargarAjustes={() => Promise.resolve(ajustes)}
      />
    </ConfirmProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Abrir asistente comercial' }));
  return { user, pushToast };
}

const campo = () => screen.getByRole('textbox', { name: 'Mensaje para el asistente' });
const microfono = () => screen.getByRole('button', { name: 'Dictar por voz' });

describe('Dictado por voz', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    instancias = [];
    await i18n.changeLanguage('es');
    window.webkitSpeechRecognition = ReconocedorFalso;
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.webkitSpeechRecognition;
  });

  it('sin reconocimiento de voz en el navegador no hay micrófono', async () => {
    delete window.webkitSpeechRecognition;
    await montar();
    expect(screen.queryByRole('button', { name: 'Dictar por voz' })).not.toBeInTheDocument();
  });

  it('con el ajuste de la empresa apagado no hay micrófono', async () => {
    await montar({ ajustes: [{ settingKey: 'assistant.voice_dictation.enabled', settingValue: 'false' }] });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Dictar por voz' })).not.toBeInTheDocument());
  });

  it('escribe en vivo al final de lo escrito y no envía solo', async () => {
    const { user } = await montar();
    await user.type(campo(), 'Necesito');
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');

    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    const rec = ultimo();
    expect(rec.iniciado).toBe(true);
    expect(rec.lang).toBe('es-GT');
    expect(rec.interimResults).toBe(true);
    expect(rec.continuous).toBe(true);
    act(() => rec.onstart());

    // Mientras escucha: botón presionado, orbe y estado anunciado.
    expect(microfono()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Escuchando');
    expect(campo()).toHaveAttribute('readonly');

    act(() => rec.onresult({ results: [resultado('diez sacos', false)] }));
    expect(campo()).toHaveValue('Necesito diez sacos');

    act(() => rec.onresult({ results: [resultado('diez sacos de cemento', true)] }));
    // Detener: el navegador entrega lo último y avisa el fin.
    await user.click(microfono());
    expect(rec.detenido).toBe(true);
    act(() => rec.onend());
    expect(instancias).toHaveLength(1);
    expect(campo()).toHaveValue('Necesito diez sacos de cemento');
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');
    expect(campo()).not.toHaveAttribute('readonly');

    // No se envió: el log solo tiene el saludo.
    expect(within(screen.getByRole('log')).queryByText(/Necesito diez sacos/)).not.toBeInTheDocument();
  });

  it('un toque al micrófono detiene la escucha', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => ultimo().onstart());
    await user.click(microfono());
    expect(ultimo().detenido).toBe(true);
  });

  it('permiso denegado: aviso danger y vuelve a reposo', async () => {
    const { user, pushToast } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => { ultimo().onerror({ error: 'not-allowed' }); ultimo().onend(); });
    expect(pushToast).toHaveBeenCalledWith(expect.stringMatching(/permiso para usar el micrófono/), 'danger');
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');
  });

  it('no hablar no es un error: sigue escuchando', async () => {
    const { user, pushToast } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => { ultimo().onstart(); ultimo().onerror({ error: 'no-speech' }); ultimo().onend(); });
    expect(pushToast).not.toHaveBeenCalled();
    expect(instancias).toHaveLength(2);
    expect(microfono()).toHaveAttribute('aria-pressed', 'true');
  });

  it('una pausa no lo apaga: si el navegador corta, reconecta sin perder lo dicho', async () => {
    const { user } = await montar();
    await user.type(campo(), 'Necesito');
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    const primero = ultimo();
    act(() => { primero.onstart(); primero.onresult({ results: [resultado('diez sacos', true)] }); });
    act(() => primero.onend());

    expect(instancias).toHaveLength(2);
    const segundo = ultimo();
    expect(segundo.iniciado).toBe(true);
    expect(segundo.lang).toBe('es-GT');
    act(() => { segundo.onstart(); segundo.onresult({ results: [resultado('de cemento', false)] }); });
    expect(campo()).toHaveValue('Necesito diez sacos de cemento');
    expect(microfono()).toHaveAttribute('aria-pressed', 'true');
  });

  it(`se apaga solo tras ${SILENCIO_MS / 1000} s sin oír palabras`, async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    vi.useFakeTimers();
    const rec = ultimo();
    act(() => rec.onstart());
    act(() => rec.onresult({ results: [resultado('hola', false)] }));

    // Cada palabra reinicia la cuenta.
    act(() => vi.advanceTimersByTime(SILENCIO_MS - 100));
    act(() => rec.onresult({ results: [resultado('hola Tino', false)] }));
    act(() => vi.advanceTimersByTime(SILENCIO_MS - 100));
    expect(rec.detenido).toBe(false);

    act(() => vi.advanceTimersByTime(100));
    expect(rec.detenido).toBe(true);
    act(() => { rec.onresult({ results: [resultado('hola Tino', true)] }); rec.onend(); });
    expect(instancias).toHaveLength(1);
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');
    expect(campo()).toHaveValue('Hola Tino');
  });

  it('si el navegador no avisa el fin al detener, se corta igual', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    vi.useFakeTimers();
    const rec = ultimo();
    act(() => rec.onstart());
    fireEvent.click(microfono());
    expect(rec.detenido).toBe(true);
    expect(microfono()).toHaveAttribute('aria-pressed', 'true');
    act(() => vi.advanceTimersByTime(ESPERA_CIERRE_MS));
    expect(rec.abortado).toBe(true);
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');
  });

  it('varios cortes seguidos sin oír nada: deja de reconectar', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    for (let i = 0; i < MAX_REINICIOS_VACIOS; i += 1) {
      act(() => { ultimo().onstart(); ultimo().onend(); });
    }
    expect(instancias).toHaveLength(MAX_REINICIOS_VACIOS);
    expect(microfono()).toHaveAttribute('aria-pressed', 'false');
  });

  it('si el navegador no tiene es-GT prueba el siguiente idioma', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => { ultimo().onerror({ error: 'language-not-supported' }); ultimo().onend(); });
    expect(instancias).toHaveLength(2);
    expect(ultimo().lang).toBe('es-MX');
    expect(ultimo().iniciado).toBe(true);
  });

  it('en inglés dicta en inglés', async () => {
    await i18n.changeLanguage('en');
    const user = userEvent.setup();
    render(
      <ConfirmProvider>
        <AssistantWidget cliente={crearSimulador({ demoraMs: 0 })} cargarAjustes={() => Promise.resolve([])} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Open sales assistant' }));
    await user.click(screen.getByRole('button', { name: 'Dictate by voice' }));
    await waitFor(() => expect(instancias).toHaveLength(1));
    expect(ultimo().lang).toBe('en-US');
  });

  it('Esc mientras dicta deja de escuchar sin cerrar el asistente', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => ultimo().onstart());
    await user.keyboard('{Escape}');
    expect(ultimo().detenido).toBe(true);
    expect(screen.getByRole('log')).toBeInTheDocument();
  });

  it('cerrar el asistente corta la escucha', async () => {
    const { user } = await montar();
    await user.click(microfono());
    await waitFor(() => expect(instancias).toHaveLength(1));
    act(() => ultimo().onstart());
    await user.click(screen.getByRole('button', { name: 'Cerrar asistente' }));
    expect(ultimo().abortado).toBe(true);
  });
});
