import { describe, it, expect } from 'vitest';
import { colorDeNivel, maximoCanje, nivelDe, siguienteNivel, valorDePuntos } from './loyalty.js';

const programa = {
  pointValue: 0.1,
  tiers: [
    { code: 'basico', name: 'Básico', minPoints: 0 }, { code: 'plata', name: 'Plata', minPoints: 500 },
    { code: 'oro', name: 'Oro', minPoints: 2000 },
  ],
};

describe('puntos', () => {
  it('la rebaja se corta al centavo, igual que en el ERP', () => {
    expect(valorDePuntos(programa, 50)).toBe(5);
    expect(valorDePuntos(programa, 3)).toBe(0.3); // 0.30000000000000004 en coma flotante
    expect(valorDePuntos({ pointValue: 0.015 }, 3)).toBe(0.04);
    expect(valorDePuntos(programa, 57)).toBe(5.7);
    expect(valorDePuntos(null, 57)).toBe(0);
  });

  it('no deja canjear más de lo que tiene ni más de lo que se cobra', () => {
    expect(maximoCanje(programa, 1000, 25)).toBe(250);
    expect(maximoCanje(programa, 80, 25)).toBe(80);
    expect(maximoCanje(programa, 1000, 4.35)).toBe(43);
    expect(maximoCanje(programa, -20, 25)).toBe(0);
    expect(maximoCanje(programa, 100, 0)).toBe(0);
    expect(maximoCanje({ pointValue: 0 }, 100, 25)).toBe(0);
  });

  it('el nivel sale de los puntos ganados y de los niveles de la empresa', () => {
    expect(nivelDe(programa, 499).code).toBe('basico');
    expect(nivelDe(programa, 500).code).toBe('plata');
    expect(siguienteNivel(programa, 500).code).toBe('oro');
    expect(siguienteNivel(programa, 9000)).toBeNull();
    expect(nivelDe(programa, -5).code).toBe('basico');
    expect(nivelDe(null, 5)).toBeNull();
    expect(colorDeNivel(programa, nivelDe(programa, 500))).toBe('info');
    expect(colorDeNivel(programa, null)).toBe('neutral');
  });
});
