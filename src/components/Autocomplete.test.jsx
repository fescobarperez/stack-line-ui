// El selector se abre al tocarlo, también si ya tenía el foco.
import React, { useState } from 'react';
import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';
import Autocomplete from './Autocomplete.jsx';

function Selector() {
  const [valor, setValor] = useState('');
  return <><Autocomplete value={valor} onChange={setValor} options={[{ id: 1, name: 'Uno' }, { id: 2, name: 'Dos' }]} aria-label="Cuenta" /><button type="button">Otro</button></>;
}
const campo = () => screen.getByRole('combobox', { name: 'Cuenta' });
const lista = () => screen.queryByRole('listbox');

it('después de elegir, tocarlo otra vez vuelve a abrir la lista completa', async () => {
  const user = userEvent.setup();
  render(<Selector />);
  await user.click(campo());
  await user.click(screen.getByRole('option', { name: 'Uno' }));
  expect(lista()).toBeNull();
  expect(campo()).toHaveValue('Uno');
  expect(campo()).toHaveFocus();
  await user.click(campo());
  expect(screen.getAllByRole('option')).toHaveLength(2);
  await user.click(screen.getByRole('option', { name: 'Dos' }));
  expect(campo()).toHaveValue('Dos');
});

it('al quitar lo elegido, al tocar fuera y con Escape se cierra', async () => {
  const user = userEvent.setup();
  render(<Selector />);
  await user.click(campo());
  await user.click(screen.getByRole('option', { name: 'Uno' }));
  await user.click(screen.getByRole('button', { name: 'Quitar selección' }));
  expect(campo()).toHaveValue('');
  expect(lista()).toBeNull();
  await user.click(campo());
  expect(lista()).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Otro' }));
  expect(lista()).toBeNull();
  await user.click(campo());
  await user.keyboard('{Escape}');
  expect(lista()).toBeNull();
  await user.click(campo());
  expect(lista()).not.toBeNull();
});
