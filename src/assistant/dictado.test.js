import { describe, expect, it } from 'vitest';
import {
  MAX_REINICIOS_VACIOS, debeReanudar, dictadoActivo, dictadoSoportado, errorDictado,
  idiomasDictado, juntarDictado, nivelDeMuestras, reconocedorDisponible, suavizarNivel,
  textoDeResultados, unirDictado,
} from './dictado.js';

// Un resultado de SpeechRecognition: lista de alternativas con isFinal.
const res = (transcript, isFinal = false) => Object.assign([{ transcript }], { isFinal });

describe('unirDictado', () => {
  it('con el campo vacío, lo dictado queda solo y con mayúscula inicial', () => {
    expect(unirDictado('', 'cotizar diez sacos')).toBe('Cotizar diez sacos');
    expect(unirDictado('   ', 'hola')).toBe('Hola');
  });

  it('agrega al final de lo escrito, separado por un espacio', () => {
    expect(unirDictado('Necesito', 'diez sacos de cemento')).toBe('Necesito diez sacos de cemento');
  });

  it('no duplica espacios si lo escrito ya termina en espacio', () => {
    expect(unirDictado('Necesito ', 'diez sacos')).toBe('Necesito diez sacos');
  });

  it('tras un punto o signo de cierre empieza con mayúscula', () => {
    expect(unirDictado('Hola.', 'busque al cliente')).toBe('Hola. Busque al cliente');
    expect(unirDictado('¿Hay stock?', 'también el precio')).toBe('¿Hay stock? También el precio');
  });

  it('tras un salto de línea sigue en la línea nueva', () => {
    expect(unirDictado('Primero\n', 'segundo')).toBe('Primero\nSegundo');
  });

  it('sin nada dictado deja lo escrito intacto', () => {
    expect(unirDictado('Necesito ', '')).toBe('Necesito ');
    expect(unirDictado('Necesito', '   ')).toBe('Necesito');
    expect(unirDictado(undefined, undefined)).toBe('');
  });

  it('normaliza los espacios de lo dictado', () => {
    expect(unirDictado('A', '  diez   sacos ')).toBe('A diez sacos');
  });
});

describe('textoDeResultados', () => {
  it('une lo definitivo y lo provisional en orden', () => {
    const r = textoDeResultados([res('diez sacos', true), res(' de cemento')]);
    expect(r).toEqual({ texto: 'diez sacos de cemento', final: false });
  });

  it('es final solo cuando ya no queda nada provisional', () => {
    expect(textoDeResultados([res('hola', true)]).final).toBe(true);
    expect(textoDeResultados([]).final).toBe(false);
    expect(textoDeResultados(undefined)).toEqual({ texto: '', final: false });
  });

  it('tolera resultados sin alternativas', () => {
    expect(textoDeResultados([[], res('hola', true)]).texto).toBe('hola');
  });

  it('Chrome en Android repite la frase acumulada: no se duplica', () => {
    const r = textoDeResultados([res('hola', true), res('hola cómo', true), res('Hola cómo está')]);
    expect(r.texto).toBe('Hola cómo está');
  });

  it('frases distintas seguidas sí se suman', () => {
    expect(textoDeResultados([res('diez sacos', true), res(' de cemento', true)]).texto).toBe('diez sacos de cemento');
  });
});

describe('juntarDictado', () => {
  it('suma lo dicho antes del corte con lo del tramo nuevo', () => {
    expect(juntarDictado('diez sacos', 'de cemento')).toBe('diez sacos de cemento');
    expect(juntarDictado('', 'hola')).toBe('hola');
    expect(juntarDictado('hola ', '')).toBe('hola');
    expect(juntarDictado(undefined, undefined)).toBe('');
  });
});

describe('debeReanudar', () => {
  it('si el navegador cortó solo, se reconecta', () => {
    expect(debeReanudar({})).toBe(true);
    expect(debeReanudar({ error: 'no-speech' })).toBe(true);
  });

  it('no se reconecta si el usuario o el silencio lo detuvo', () => {
    expect(debeReanudar({ detenido: true })).toBe(false);
  });

  it('no se reconecta ante un error de verdad', () => {
    expect(debeReanudar({ error: 'not-allowed' })).toBe(false);
    expect(debeReanudar({ error: 'network' })).toBe(false);
  });

  it('se rinde tras varios cortes seguidos sin oír nada', () => {
    expect(debeReanudar({ vacios: MAX_REINICIOS_VACIOS - 1 })).toBe(true);
    expect(debeReanudar({ vacios: MAX_REINICIOS_VACIOS })).toBe(false);
  });
});

describe('idiomasDictado', () => {
  it('español: Guatemala primero, con alternativas', () => {
    expect(idiomasDictado('es')[0]).toBe('es-GT');
    expect(idiomasDictado('es').length).toBeGreaterThan(1);
    expect(idiomasDictado(undefined)[0]).toBe('es-GT');
  });

  it('inglés', () => {
    expect(idiomasDictado('en')[0]).toBe('en-US');
    expect(idiomasDictado('en-GB')[0]).toBe('en-US');
  });
});

describe('errorDictado', () => {
  it('permiso denegado, del reconocimiento o de getUserMedia', () => {
    expect(errorDictado('not-allowed').clave).toBe('assistant.voiceDenied');
    expect(errorDictado('NotAllowedError').clave).toBe('assistant.voiceDenied');
  });

  it('dictado apagado en el navegador o el sistema', () => {
    expect(errorDictado('service-not-allowed').clave).toBe('assistant.voiceService');
  });

  it('sin micrófono y sin red', () => {
    expect(errorDictado('audio-capture').clave).toBe('assistant.voiceNoMic');
    expect(errorDictado('NotFoundError').clave).toBe('assistant.voiceNoMic');
    expect(errorDictado('network').clave).toBe('assistant.voiceNetwork');
  });

  it('cancelar o no hablar no es un error para el usuario', () => {
    expect(errorDictado('aborted')).toBeNull();
    expect(errorDictado('no-speech')).toBeNull();
  });

  it('un código desconocido da un aviso genérico con texto', () => {
    const e = errorDictado('algo-raro');
    expect(e.clave).toBe('assistant.voiceFailed');
    expect(e.texto).toBeTruthy();
  });
});

describe('dictadoActivo', () => {
  it('sin ajuste guardado está activo; solo "false" lo apaga', () => {
    expect(dictadoActivo(undefined)).toBe(true);
    expect(dictadoActivo('')).toBe(true);
    expect(dictadoActivo('true')).toBe(true);
    expect(dictadoActivo('false')).toBe(false);
    expect(dictadoActivo(' FALSE ')).toBe(false);
  });
});

describe('reconocedorDisponible', () => {
  it('usa el estándar o el prefijado de WebKit, o nada', () => {
    function Estandar() {}
    function Webkit() {}
    expect(reconocedorDisponible({ SpeechRecognition: Estandar, webkitSpeechRecognition: Webkit })).toBe(Estandar);
    expect(reconocedorDisponible({ webkitSpeechRecognition: Webkit })).toBe(Webkit);
    expect(reconocedorDisponible({})).toBeNull();
    expect(reconocedorDisponible(undefined)).toBeNull();
  });

  it('dictadoSoportado exige reconocimiento y contexto seguro', () => {
    function Webkit() {}
    expect(dictadoSoportado({ webkitSpeechRecognition: Webkit, isSecureContext: true })).toBe(true);
    expect(dictadoSoportado({ webkitSpeechRecognition: Webkit, isSecureContext: false })).toBe(false);
    expect(dictadoSoportado({ isSecureContext: true })).toBe(false);
  });
});

describe('nivelDeMuestras', () => {
  it('silencio es 0', () => {
    expect(nivelDeMuestras(new Uint8Array(64).fill(128))).toBe(0);
    expect(nivelDeMuestras(new Uint8Array(0))).toBe(0);
  });

  it('una onda fuerte satura en 1', () => {
    const onda = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 ? 255 : 0));
    expect(nivelDeMuestras(onda)).toBe(1);
  });

  it('una onda suave queda entre 0 y 1', () => {
    const onda = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 ? 136 : 120));
    const n = nivelDeMuestras(onda);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(1);
  });
});

describe('suavizarNivel', () => {
  it('sube más rápido de lo que baja', () => {
    const sube = suavizarNivel(0, 1) - 0;
    const baja = 1 - suavizarNivel(1, 0);
    expect(sube).toBeGreaterThan(baja);
  });
});
