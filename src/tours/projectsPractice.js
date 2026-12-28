// Se practica con proyectos de ejemplo: uno recién creado, al que se le agregan
// materiales, y uno en marcha para leer cuánto deja. No se guarda nada.
import { obraDePractica } from './obraPractice.js';

export function practicaProjects({ session, t, logra }) {
  return obraDePractica({ session, t, logra }).contesta;
}
