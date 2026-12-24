// Configuración común de los tests (vitest + Testing Library).
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';

// Los tests leen la pantalla en español, sea cual sea el idioma del navegador simulado.
await i18n.changeLanguage('es');

// Sin `globals`, Testing Library no desmonta solo entre tests.
afterEach(() => cleanup());
