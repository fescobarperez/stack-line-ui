import { describe, expect, it } from 'vitest';
import { userInitials } from './userInitials.js';

describe('iniciales del usuario', () => {
  it('toma la primera letra de las dos primeras palabras', () => {
    expect(userInitials('Administrador Demo')).toBe('AD');
    expect(userInitials('christian coronado')).toBe('CC');
    expect(userInitials('Ángela Núñez Pérez')).toBe('ÁN');
    expect(userInitials('maría bolaños')).toBe('MB');
  });

  it('ignora signos y espacios de más', () => {
    expect(userInitials('Tino (asistente)')).toBe('TA');
    expect(userInitials('  Ana   ')).toBe('A');
  });

  it('sin nombre usa «?»', () => {
    expect(userInitials('')).toBe('?');
    expect(userInitials(null)).toBe('?');
    expect(userInitials('( )')).toBe('?');
  });
});
