// Lo que se revisa antes de mandar el login o la recuperación de contraseña.

/** El problema del correo escrito, o null si está bien. */
export function emailError(email, t) {
  if (!email.trim()) return t('login.errors.emailRequired', 'Ingresa tu correo electrónico');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return t('login.errors.emailInvalid', 'Correo electrónico inválido');
  return null;
}
