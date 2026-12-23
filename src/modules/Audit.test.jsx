import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/wave2.js', () => ({ listAuditLog: vi.fn() }));

import { listAuditLog } from '../api/wave2.js';
import Audit from './Audit.jsx';

const fila = (id, cuando) => ({
  id, occurredAt: cuando.toISOString(), userId: 1, userName: 'Ana', module: 'cxc', action: 'crear',
  severity: 'info', description: `Cobro ${id}`, viaAgent: true,
});

describe('Bitácora', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 21, 0, 0) });
  });
  afterEach(() => vi.useRealTimers());

  it('muestra la hora local y cuenta como de hoy lo de esta noche', async () => {
    listAuditLog.mockResolvedValue([
      fila(2, new Date(2026, 11, 22, 20, 5, 9)), // en UTC ya es el 23
      fila(1, new Date(2026, 11, 21, 20, 0, 0)), // en UTC es el 22, pero fue ayer
    ]);
    render(<Audit />);
    expect(await screen.findByText('20:05:09')).toBeInTheDocument();
    expect(screen.getByText('2026-12-22')).toBeInTheDocument();
    expect(screen.getByText('2026-12-21')).toBeInTheDocument();
    expect(screen.getByText('Acciones hoy').closest('.kpi')).toHaveTextContent(/1\s*2 esta semana/);
  });
});
