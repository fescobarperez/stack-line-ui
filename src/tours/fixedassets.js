// Recorrido de Activos fijos. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { hoyISO } from '../lib/fechas.js';
import { practicaFixedassets } from './fixedassetsPractice.js';

const conDatos = { cuando: (p) => p.creandoActivo && p.conActivo, paso: 'datos' };

export default {
  id: 'fixedassets',
  version: 1,
  practica: practicaFixedassets,
  ocupado: ['tour.fixedassets.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.fixedassets.welcomeTitle', 'Conoce los Activos fijos'],
    texto: ['tour.fixedassets.welcomeText', 'Es lo que compras para usar y no para vender: un vehículo, una computadora, un refrigerador. Te enseño a registrar uno de práctica: no se guarda.'],
    dura: ['tour.fixedassets.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.fixedassets.doneTitle', '¡Listo, ya sabes llevar tus activos!'],
    texto: ['tour.fixedassets.doneText', 'El que registraste era de práctica. Ahora vuelves a los tuyos.'],
    boton: ['tour.fixedassets.doneButton', 'Ver mis activos'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'fa-figures', soloVer: true,
      titulo: ['tour.fixedassets.figuresTitle', 'Cuánto valen hoy'],
      texto: ['tour.fixedassets.figuresText', 'Lo que costaron, lo que valen ahora en libros y lo que ya perdieron de valor. Bajan cada mes, al registrar su depreciación.'],
    },
    {
      id: 'nuevo', donde: 'fa-new',
      titulo: ['tour.fixedassets.newTitle', 'Registra uno'],
      texto: ['tour.fixedassets.newText', 'Ten a la mano su factura.'],
      falta: ['tour.fixedassets.newAsk', 'Toca «Nuevo activo»'],
      hecho: (p) => p.creandoActivo || p.activoCreado, ayuda: (p) => p.nuevoActivo(),
    },
    {
      id: 'datos', donde: 'as-name', hasta: 'as-acquired', espera: true, sin: { cuando: (p) => p.creandoActivo, paso: 'nuevo' }, volver: (p) => p.cerrarActivo(),
      titulo: ['tour.fixedassets.dataTitle', '¿Qué es y cuánto costó?'],
      texto: ['tour.fixedassets.dataText', 'La fecha es la de la compra: desde ese mes empieza a perder valor. Con la categoría se elige la tasa de la SAT.'],
      falta: ['tour.fixedassets.dataAsk', 'Escribe el nombre, el costo y la fecha'],
      hecho: (p) => p.conActivo,
      ayuda: (p) => p.ponerActivo({ name: i18n.t('tour.fixedassets.sampleNew', 'Refrigerador de bebidas'), cat: 'maquinaria', purchase: '12000', acquired: hoyISO() }),
    },
    {
      id: 'vista', donde: 'as-preview', soloVer: true, sin: conDatos,
      titulo: ['tour.fixedassets.previewTitle', 'Lo que perderá de valor'],
      texto: ['tour.fixedassets.previewText', 'Con esa tasa, esto baja al año y al mes hasta llegar a cero.'],
    },
    {
      id: 'registrar', donde: 'as-save', sin: conDatos,
      titulo: ['tour.fixedassets.saveTitle', 'Regístralo'],
      texto: ['tour.fixedassets.saveText', 'Entra a la lista con su cálculo hecho.'],
      falta: ['tour.fixedassets.saveAsk', 'Toca «Registrar activo»'],
      hecho: (p) => p.activoCreado, ayuda: (p) => p.guardarActivo(),
    },
    {
      id: 'lista', donde: 'fa-list', aire: 0, soloVer: true, sinAnterior: true,
      titulo: ['tour.fixedassets.listTitle', 'Tus activos'],
      texto: ['tour.fixedassets.listText', 'Toca uno para ver su cálculo completo. Ahí mismo lo das de baja cuando lo vendes, se pierde o ya no sirve.'],
    },
    {
      id: 'pestana', donde: 'fa-tab-depr',
      titulo: ['tour.fixedassets.tabTitle', 'La cuenta del mes'],
      texto: ['tour.fixedassets.tabText', 'Una vez al mes se registra lo que perdieron de valor.'],
      falta: ['tour.fixedassets.tabAsk', 'Toca «Depreciación del período»'],
      hecho: (p) => p.pestanaActivos === 'depreciacion', ayuda: (p) => p.verPestanaActivos('depreciacion'),
    },
    {
      id: 'depreciacion', donde: 'fa-depr', aire: 0, soloVer: true, volver: (p) => p.verPestanaActivos('activos'),
      titulo: ['tour.fixedassets.deprTitle', 'Lo que bajó cada uno'],
      texto: ['tour.fixedassets.deprText', 'Elige el mes y toca «Registrar partida»: entra sola a Contabilidad y cada activo baja lo suyo. Abajo ves las cuentas que usa.'],
    },
  ],
};
