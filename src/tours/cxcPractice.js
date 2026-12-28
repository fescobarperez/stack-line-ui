// Unas ventas al crédito de ejemplo, unas al día y otras vencidas. Se cobra una
// parte de una: no entra dinero a ninguna caja ni a la contabilidad.
import { carteraDePractica } from './carteraPractice.js';

export const practicaCxc = ({ t, logra }) => carteraDePractica({ t, logra }).responde;
