import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';
import FelModeBadge from './FelModeBadge.jsx';

describe('FelModeBadge', () => {
  beforeEach(async () => { await i18n.changeLanguage('es'); });

  it('avisa que la certificación es simulada', () => {
    render(<FelModeBadge mode="simulado" />);
    expect(screen.getByText('FEL simulado')).toHaveAttribute('title', expect.stringContaining('no se envían a la SAT'));
  });

  it('en el ambiente de pruebas avisa que no tienen validez', () => {
    render(<FelModeBadge mode="pruebas" />);
    expect(screen.getByText('FEL de pruebas')).toHaveAttribute('title', expect.stringContaining('no tienen validez fiscal'));
  });

  it('sin dato del ERP no supone nada, y en producción no hay qué avisar', () => {
    const { container } = render(<><FelModeBadge /><FelModeBadge mode={null} /><FelModeBadge mode="produccion" /></>);
    expect(container).toBeEmptyDOMElement();
  });
});
