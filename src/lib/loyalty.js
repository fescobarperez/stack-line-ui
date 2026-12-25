// Stackline — Programa de puntos.
//
// Las cuentas que hace la pantalla son para mostrar: los puntos y la rebaja los
// calcula el ERP (LoyaltyRules). Aquí se siguen las mismas reglas para que lo
// que ve el cajero sea lo que se cobra.

/** Lo que rebajan esos puntos, en quetzales, hacia abajo al centavo. */
export function valorDePuntos(programa, puntos) {
  const v = (Number(programa?.pointValue) || 0) * (Number(puntos) || 0);
  return Math.floor(v * 100 + 1e-6) / 100;
}

/** Cuántos puntos caben en la venta: ni más de los que tiene ni más de lo que se cobra. */
export function maximoCanje(programa, saldo, total) {
  const valor = Number(programa?.pointValue) || 0;
  if (valor <= 0 || total <= 0) return 0;
  return Math.max(0, Math.min(Number(saldo) || 0, Math.floor(total / valor + 1e-6)));
}

/** El nivel que da haber ganado esos puntos. Canjear no baja de nivel. */
export function nivelDe(programa, ganados) {
  const niveles = programa?.tiers ?? [];
  return niveles.findLast((n) => ganados >= n.minPoints) ?? niveles[0] ?? null;
}

/** El siguiente nivel, o null si ya está en el último. */
export const siguienteNivel = (programa, ganados) =>
  (programa?.tiers ?? []).find((n) => n.minPoints > ganados) ?? null;

const COLORES = ['neutral', 'info', 'warning', 'accent', 'success', 'tertiary'];
/** Color del nivel según su lugar en la lista: los nombres los pone la empresa. */
export const colorDeNivel = (programa, nivel) =>
  COLORES[Math.min((programa?.tiers ?? []).findIndex((n) => n.code === nivel?.code), COLORES.length - 1)] ?? 'neutral';

/** Tipos de movimiento: etiqueta y color. */
export const tiposDeMovimiento = (t) => ({
  earned: { label: t('loyalty.acumulado', 'Acumulado'), color: 'success' },
  redeemed: { label: t('loyalty.canjeado', 'Canjeado'), color: 'danger' },
  bonus: { label: t('loyalty.bono', 'Bono'), color: 'warning' },
  ajuste: { label: t('loyalty.typeAdjustment', 'Ajuste'), color: 'neutral' },
  reversed: { label: t('loyalty.typeReversed', 'Devolución'), color: 'info' },
  expired: { label: t('loyalty.typeExpired', 'Vencidos'), color: 'neutral' },
});
