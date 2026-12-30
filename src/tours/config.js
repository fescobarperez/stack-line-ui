// Recorrido de Configuración. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaConfig } from './configPractice.js';

const enImpuestos = { cuando: (p) => p.seccionConfig === 'impuestos', paso: 'opcion' };

export default {
  id: 'config',
  version: 1,
  practica: practicaConfig,
  ocupado: ['tour.config.busy', 'Guarda o descarta tus cambios antes de ver el recorrido.'],
  ocupada: (p) => p.editandoCondicion || p.agregandoUbicacion,
  bienvenida: {
    titulo: ['tour.config.welcomeTitle', 'Conoce la Configuración'],
    texto: ['tour.config.welcomeText', 'Aquí se ajusta cómo trabaja el sistema para tu empresa. Ves tus datos de verdad, pero mientras dure la práctica nada se guarda.'],
    dura: ['tour.config.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.config.doneTitle', '¡Listo, ya sabes ajustarlo!'],
    texto: ['tour.config.doneText', 'Lo que cambiaste era de práctica: tu configuración sigue como estaba.'],
    boton: ['tour.config.doneButton', 'Ver mi configuración'],
  },
  pasos: [
    {
      id: 'empresa', donde: 'cfg-company', soloVer: true, al: (p) => p.verSeccionConfig('empresa'),
      titulo: ['tour.config.companyTitle', 'Los datos de tu empresa'],
      texto: ['tour.config.companyText', 'El nombre, el NIT, la dirección y el teléfono salen en tus tickets, cotizaciones y reportes. Revísalos antes de tu primera venta.'],
    },
    {
      id: 'marca', donde: 'cfg-tagline', hasta: 'cfg-brand', espera: true, al: (p) => p.verSeccionConfig('empresa'),
      titulo: ['tour.config.brandTitle', 'Ponle tu marca'],
      texto: ['tour.config.brandText', 'Tu lema y tus colores van en el PDF de las cotizaciones. Abajo ves cómo queda mientras lo cambias.'],
      falta: ['tour.config.brandAsk', 'Escribe un lema o cambia un color'],
      hecho: (p) => p.marcaCambiada, ayuda: (p) => p.ponerLema(i18n.t('tour.config.sampleTagline', 'Calidad que se nota')),
    },
    {
      id: 'opcion', donde: 'cfg-menu',
      titulo: ['tour.config.menuTitle', 'Cada tema tiene su sección'],
      texto: ['tour.config.menuText', 'Facturas, caja, cotizaciones, inventario, avisos y correo. Impuestos es la de la etiqueta.'],
      falta: ['tour.config.menuAsk', 'Toca «Impuestos»'],
      hecho: (p) => p.seccionConfig === 'impuestos', ayuda: (p) => p.verSeccionConfig('impuestos'),
    },
    {
      id: 'impuestos', donde: 'cfg-taxes', soloVer: true, sin: enImpuestos, volver: (p) => p.verSeccionConfig('empresa'),
      titulo: ['tour.config.taxesTitle', 'El IVA de tus ventas'],
      texto: ['tour.config.taxesText', 'Con esta tasa se calculan las ventas y cotizaciones nuevas; las que ya hiciste no cambian. Consúltalo con tu contador antes de moverla.'],
    },
    {
      id: 'guardar', donde: 'cfg-save',
      titulo: ['tour.config.saveTitle', 'Nada cambia hasta que guardas'],
      texto: ['tour.config.saveText', 'Este botón guarda lo de todas las secciones juntas, no solo la que estás viendo.'],
      falta: ['tour.config.saveAsk', 'Toca «Guardar cambios»'],
      hecho: (p) => p.configGuardada, ayuda: (p) => p.guardarConfig(),
    },
  ],
};
