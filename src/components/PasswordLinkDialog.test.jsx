import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/security.js', () => ({ createPasswordLink: vi.fn() }));
import { createPasswordLink } from '../api/security.js';
import PasswordLinkDialog from './PasswordLinkDialog.jsx';

const URL = 'https://app.gt/activar?t=abc';
const pulsa = (nombre) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const montar = () => {
  const pushToast = vi.fn();
  render(<PasswordLinkDialog user={{ id: 7, name: 'Ana' }} onClose={() => {}} pushToast={pushToast} />);
  return pushToast;
};

describe('Enlace para restablecer la contraseña', () => {
  beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('es'); });

  it('no genera nada hasta que se confirma, y luego deja copiarlo', async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    createPasswordLink.mockResolvedValue({ url: URL });
    const pushToast = montar();
    expect(createPasswordLink).not.toHaveBeenCalled();

    pulsa('Generar enlace');
    expect(await screen.findByLabelText('Enlace para Ana')).toHaveValue(URL);
    expect(createPasswordLink).toHaveBeenCalledWith(7);
    pulsa('Copiar enlace');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Enlace copiado', 'success'));
    expect(writeText).toHaveBeenCalledWith(URL);
  });

  it('si el ERP lo rechaza, dice por qué', async () => {
    createPasswordLink.mockRejectedValue(new Error('El usuario no está activo.'));
    const pushToast = montar();
    pulsa('Generar enlace');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo generar el enlace: El usuario no está activo.', 'danger'));
    expect(screen.queryByLabelText('Enlace para Ana')).toBeNull();
  });
});
