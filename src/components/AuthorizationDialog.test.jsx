import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/authorizations.js', () => ({
  evaluateAuthorization: vi.fn(), createAuthorization: vi.fn(), listPendingAuthorizations: vi.fn(async () => []), listAuthLevels: vi.fn(),
}));

import { createAuthorization, evaluateAuthorization } from '../api/authorizations.js';
import { useAuthorization } from '../hooks/useAuthorization.js';
import AuthorizationDialog from './AuthorizationDialog.jsx';

/** Un módulo cualquiera que pide autorización, como el POS o Proyectos. */
function Modulo({ onResultado }) {
  const { require: pedir, prompt } = useAuthorization();
  return (
    <>
      <button onClick={async () => onResultado(await pedir({ type: 'pos_discount', amount: 85, percent: 17, payload: { items: 3 } }))}>Cobrar</button>
      <AuthorizationDialog prompt={prompt} />
    </>
  );
}

const abrir = async (onResultado = vi.fn()) => {
  const user = userEvent.setup();
  render(<Modulo onResultado={onResultado} />);
  await user.click(screen.getByRole('button', { name: 'Cobrar' }));
  await user.type(await screen.findByLabelText('Correo del autorizador'), 'ana@empresa.test');
  await user.type(screen.getByLabelText('Contraseña'), 'x');
  return user;
};

describe('Autorización en sitio', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Supervisor' });
    createAuthorization.mockResolvedValue({ id: 7, status: 'approved' });
  });

  it('manda el motivo de quien autoriza', async () => {
    const onResultado = vi.fn();
    const user = await abrir(onResultado);
    await user.type(screen.getByLabelText('Motivo (opcional)'), ' Cliente frecuente ');
    await user.click(screen.getByRole('button', { name: 'Autorizar' }));
    await waitFor(() => expect(createAuthorization).toHaveBeenCalledWith(expect.objectContaining({
      type: 'pos_discount', approverEmail: 'ana@empresa.test', approverComment: 'Cliente frecuente',
    })));
    expect(onResultado).toHaveBeenCalledWith(expect.objectContaining({ granted: true, id: 7 }));
  });

  it('sin motivo autoriza igual', async () => {
    const user = await abrir();
    await user.click(screen.getByRole('button', { name: 'Autorizar' }));
    await waitFor(() => expect(createAuthorization).toHaveBeenCalledWith(expect.objectContaining({ approverComment: null })));
  });

  it('el motivo no se queda para la siguiente autorización', async () => {
    const user = await abrir();
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Cliente frecuente');
    await user.click(screen.getByRole('button', { name: 'Autorizar' }));
    await waitFor(() => expect(screen.queryByLabelText('Motivo (opcional)')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(await screen.findByLabelText('Motivo (opcional)')).toHaveValue('');
    expect(screen.getByLabelText('Contraseña')).toHaveValue('');
  });

  it('si la credencial falla conserva el motivo escrito', async () => {
    createAuthorization.mockRejectedValue(new Error('Credenciales de autorización inválidas'));
    const user = await abrir();
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Cliente frecuente');
    await user.click(screen.getByRole('button', { name: 'Autorizar' }));
    expect(await screen.findByText('Credenciales de autorización inválidas')).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo (opcional)')).toHaveValue('Cliente frecuente');
  });
});
