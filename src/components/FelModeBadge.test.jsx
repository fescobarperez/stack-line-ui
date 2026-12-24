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

  it('sin dato del ERP no supone nada', () => {
    const { container } = render(<><FelModeBadge /><FelModeBadge mode={null} /></>);
    expect(container).toBeEmptyDOMElement();
  });
});
