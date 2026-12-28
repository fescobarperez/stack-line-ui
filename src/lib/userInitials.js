// Iniciales del avatar de un usuario o un cliente: primeras letras de las dos primeras
// palabras, solo letras. «Tino (asistente)» da «TA», no «T(».
export function userInitials(name) {
  const palabras = String(name || '')
    .split(/\s+/)
    .map((x) => x.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean);
  return palabras.map((x) => x[0]).join('').slice(0, 2).toUpperCase() || '?';
}
