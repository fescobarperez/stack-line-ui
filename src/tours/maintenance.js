// Recorrido de Mantenimientos. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaMaintenance } from './maintenancePractice.js';

const enProveedores = { cuando: (p) => p.mantSeccion === 'INVENTARIO' && p.mantOpcion === 'purchases', paso: 'opcion' };
const creando = { cuando: (p) => p.mantForm === 'proveedor', paso: 'nuevo' };

export default {
  id: 'maintenance',
  version: 1,
  practica: practicaMaintenance,
  ocupado: ['tour.maintenance.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.maintenance.welcomeTitle', 'Conoce Mantenimientos'],
    texto: ['tour.maintenance.welcomeText', 'Aquí viven las listas que usan las demás pantallas: sucursales, cajas, categorías, proveedores. Te enseño a encontrar una y agregarle algo de práctica: no se guarda.'],
    dura: ['tour.maintenance.duration', 'Un minuto'],
  },
  final: {
    titulo: ['tour.maintenance.doneTitle', '¡Listo, ya sabes dónde está cada lista!'],
    texto: ['tour.maintenance.doneText', 'Las demás funcionan igual: elige dónde la usas y agrega. Lo que hiciste era de práctica.'],
    boton: ['tour.maintenance.doneButton', 'Ver mis listas'],
  },
  pasos: [
    {
      id: 'seccion', donde: 'maint-tabs',
      titulo: ['tour.maintenance.sectionTitle', '¿Dónde la usas?'],
      texto: ['tour.maintenance.sectionText', 'Las listas están agrupadas como el menú: las cajas en Operación, los proveedores en Inventario, las sucursales en Administración.'],
      falta: ['tour.maintenance.sectionAsk', 'Toca «Inventario»'],
      hecho: (p) => p.mantSeccion === 'INVENTARIO', ayuda: (p) => p.irASeccion('INVENTARIO'),
    },
    {
      id: 'opcion', donde: 'maint-menu', sin: { cuando: (p) => p.mantSeccion === 'INVENTARIO', paso: 'seccion' },
      titulo: ['tour.maintenance.optionTitle', 'Elige la pantalla'],
      texto: ['tour.maintenance.optionText', 'Los proveedores se usan al comprar. Es la opción del camión.'],
      falta: ['tour.maintenance.optionAsk', 'Toca «Compras y OCs»'],
      hecho: (p) => p.mantOpcion === 'purchases', ayuda: (p) => p.irAOpcion('purchases'),
    },
    {
      id: 'nuevo', donde: 'maint-add', sin: enProveedores,
      titulo: ['tour.maintenance.newTitle', 'Agrega uno'],
      texto: ['tour.maintenance.newText', 'Cada lista tiene su botón para agregar.'],
      falta: ['tour.maintenance.newAsk', 'Toca «Agregar proveedor»'],
      hecho: (p) => p.mantForm === 'proveedor' || p.proveedorCreado, ayuda: (p) => p.nuevoProveedor(),
    },
    {
      id: 'datos', donde: 'cat-name', hasta: 'cat-paymentTerms', espera: true, sin: creando, volver: (p) => p.cerrarMantenimiento(),
      titulo: ['tour.maintenance.dataTitle', '¿Quién te vende?'],
      texto: ['tour.maintenance.dataText', 'Solo la razón social es obligatoria. El NIT es el que sale en sus facturas; los términos de pago te recuerdan el plazo que te da.'],
      falta: ['tour.maintenance.dataAsk', 'Escribe su razón social'],
      hecho: (p) => p.conNombre,
      ayuda: (p) => p.ponerDatosCatalogo?.({ name: i18n.t('tour.maintenance.sampleSupplier', 'Importadora del Valle'), nit: '7654321-0', paymentTerms: i18n.t('tour.maintenance.sampleTerms', '30 días') }),
    },
    {
      id: 'guardar', donde: 'cat-save', sin: { cuando: (p) => p.mantForm === 'proveedor' && p.conNombre, paso: 'datos' },
      titulo: ['tour.maintenance.saveTitle', 'Guárdalo'],
      texto: ['tour.maintenance.saveText', 'Desde ese momento lo puedes elegir en tus compras.'],
      falta: ['tour.maintenance.saveAsk', 'Toca «Guardar»'],
      hecho: (p) => p.proveedorCreado, ayuda: (p) => p.guardarCatalogo?.(),
    },
    {
      id: 'lista', donde: 'maint-list', aire: 0, soloVer: true, sinAnterior: true,
      titulo: ['tour.maintenance.listTitle', 'Tu lista'],
      texto: ['tour.maintenance.listText', 'El lápiz corrige los datos o lo deja inactivo. La flecha trae su catálogo de productos con precios, desde un archivo CSV o su sitio web.'],
    },
  ],
};
