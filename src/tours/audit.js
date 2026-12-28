// Recorrido de Auditoría. Cómo se arma un paso está en pos.js.
import { practicaAudit } from './auditPractice.js';

export default {
  id: 'audit',
  version: 1,
  practica: practicaAudit,
  // Con sus registros de verdad no hay nada que advertir.
  cinta: (conEjemplos) => (conEjemplos ? ['tour.sampleFigures', 'Cifras de ejemplo'] : null),
  ocupado: ['tour.audit.busy', 'Cierra el detalle que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.audit.welcomeTitle', 'Conoce la Auditoría'],
    texto: ['tour.audit.welcomeText', 'Es el diario del sistema: quién hizo qué, y cuándo. Es solo un paseo: no cambia nada.'],
    dura: ['tour.audit.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.audit.doneTitle', '¡Listo, ya sabes averiguar qué pasó!'],
    texto: ['tour.audit.doneText', 'Nadie puede borrar ni cambiar lo que queda anotado aquí.'],
    boton: ['tour.audit.doneButton', 'Ver mi auditoría'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'aud-figures', soloVer: true,
      titulo: ['tour.audit.figuresTitle', 'Cómo va el día'],
      texto: ['tour.audit.figuresText', 'Cuánto se ha hecho hoy y entre cuántas personas. Si «Alertas / críticos» no está en cero, vale la pena ver qué fue.'],
    },
    {
      id: 'filtros', donde: 'aud-filters', soloVer: true,
      titulo: ['tour.audit.filtersTitle', 'Encuentra lo que buscas'],
      texto: ['tour.audit.filtersText', 'Busca una palabra, o deja solo una pantalla, una persona o lo más grave. En el último eliges ver lo que hizo Tino.'],
    },
    {
      id: 'abrir', donde: 'aud-list', aire: 0,
      titulo: ['tour.audit.listTitle', 'Lo más nuevo va primero'],
      texto: ['tour.audit.listText', 'Cada renglón es algo que alguien hizo.'],
      falta: ['tour.audit.listAsk', 'Toca uno para ver su detalle'],
      hecho: (p) => p.viendoRegistro, ayuda: (p) => p.verRegistro(),
    },
    {
      id: 'detalle', donde: 'aud-detail', aire: 0, soloVer: true, sin: { cuando: (p) => p.viendoRegistro, paso: 'abrir' }, volver: (p) => p.cerrarRegistro(),
      titulo: ['tour.audit.detailTitle', 'Todo lo que se sabe'],
      texto: ['tour.audit.detailText', 'Quién fue, sobre qué documento y a qué hora. En «Origen» dice si lo hizo en pantalla o se lo pidió a Tino.'],
    },
  ],
};
