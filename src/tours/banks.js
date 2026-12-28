// Recorrido de Bancos y Cuentas: se abre una cuenta y se anota una
// transferencia entre dos. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaBanks } from './banksPractice.js';

const abriendo = { cuando: (p) => p.creandoCuenta, paso: 'nueva' };
const pasando = { cuando: (p) => p.transfiriendo, paso: 'transferir' };

export default {
  id: 'banks',
  version: 1,
  practica: practicaBanks,
  ocupado: ['tour.banks.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.banks.welcomeTitle', 'Conoce Bancos y Cuentas'],
    texto: ['tour.banks.welcomeText', 'Aquí llevas lo que tienes en el banco. Te enseño a agregar una cuenta y a anotar una transferencia, con cuentas de práctica.'],
    dura: ['tour.banks.duration', 'Unos 2 minutos'],
  },
  final: {
    titulo: ['tour.banks.doneTitle', '¡Listo, ya sabes llevar tus bancos!'],
    texto: ['tour.banks.doneText', 'Todo era de práctica. Ahora vuelves a tus cuentas.'],
    boton: ['tour.banks.doneButton', 'Ver mis cuentas'],
  },
  pasos: [
    {
      id: 'cifras', donde: 'ban-figures', soloVer: true, al: (p) => p.verPestana('cuentas'),
      titulo: ['tour.banks.figuresTitle', 'Cuánto tienes en el banco'],
      texto: ['tour.banks.figuresText', 'Los quetzales y los dólares van por separado. También ves cuántos movimientos hubo hoy.'],
    },
    {
      id: 'nueva', donde: 'ban-new', al: (p) => p.verPestana('cuentas'),
      titulo: ['tour.banks.newTitle', 'Agrega una cuenta'],
      texto: ['tour.banks.newText', 'Una por cada cuenta que uses en el negocio, aunque sean del mismo banco.'],
      falta: ['tour.banks.newAsk', 'Toca «Nueva cuenta»'],
      hecho: (p) => p.creandoCuenta || p.cuentaCreada, ayuda: (p) => p.nuevaCuenta(),
    },
    {
      id: 'datos', donde: 'ban-form', espera: true, sin: abriendo, volver: (p) => p.cerrarCuenta(),
      titulo: ['tour.banks.dataTitle', 'Sus datos'],
      texto: ['tour.banks.dataText', 'El alias es como la vas a reconocer en el sistema. En el saldo inicial va lo que tiene hoy, y su partida se registra sola. La cuenta contable la puedes dejar vacía.'],
      falta: ['tour.banks.dataAsk', 'Escribe el alias, el banco y el número'],
      hecho: (p) => p.conCuenta,
      ayuda: (p) => p.ponerCuenta?.({ alias: i18n.t('tour.banks.sampleSavings', 'Ahorro para impuestos'), banco: i18n.t('tour.cxc.sampleBank', 'Banco de práctica'), numero: 'EJ-0104', saldo: '5000', cambio: 7.8 }),
    },
    {
      id: 'crear', donde: 'ban-create', sin: { cuando: (p) => p.creandoCuenta && p.conCuenta, paso: 'datos' },
      titulo: ['tour.banks.createTitle', 'Créala'],
      texto: ['tour.banks.createText', 'Aparece con las demás. Si la tocas, ves sus datos y sus últimos movimientos.'],
      falta: ['tour.banks.createAsk', 'Toca «Crear cuenta»'],
      hecho: (p) => p.cuentaCreada, ayuda: (p) => p.guardarCuenta?.(),
    },
    {
      id: 'transferir', donde: 'ban-transfer', sinAnterior: true,
      titulo: ['tour.banks.transferTitle', 'Pasa dinero entre tus cuentas'],
      texto: ['tour.banks.transferText', 'Aquí solo se anota: la transferencia la haces en tu banco, como siempre.'],
      falta: ['tour.banks.transferAsk', 'Toca «Transferencia»'],
      hecho: (p) => p.transfiriendo || p.trasladada, ayuda: (p) => p.nuevaTransferencia(),
    },
    {
      id: 'traslado', donde: 'ban-move', espera: true, sin: pasando, volver: (p) => p.cerrarTransferencia(),
      titulo: ['tour.banks.moveTitle', '¿De cuál a cuál?'],
      texto: ['tour.banks.moveText', 'Al elegir la de origen ves cuánto tiene disponible. Si una es en dólares, también escribes cuánto llegó.'],
      falta: ['tour.banks.moveAsk', 'Elige las dos cuentas y escribe el monto y el concepto'],
      hecho: (p) => p.conTraslado, ayuda: (p) => p.ponerTraslado?.({ monto: '2500', cambio: 7.8, concepto: i18n.t('tour.banks.samplePayrollTransfer', 'Para la planilla') }),
    },
    {
      id: 'registrar', donde: 'ban-move-save', sin: { cuando: (p) => p.transfiriendo && p.conTraslado, paso: 'traslado' },
      titulo: ['tour.banks.moveSaveTitle', 'Regístrala'],
      texto: ['tour.banks.moveSaveText', 'Baja del saldo de una, sube en el de la otra y queda anotada en Contabilidad.'],
      falta: ['tour.banks.moveSaveAsk', 'Toca «Registrar»'],
      hecho: (p) => p.trasladada, ayuda: (p) => p.registrarTraslado?.(),
    },
    {
      id: 'comision', donde: 'ban-note', soloVer: true, sinAnterior: true,
      titulo: ['tour.banks.noteTitle', 'Lo que cobra y paga el banco'],
      texto: ['tour.banks.noteText', 'Una comisión o un interés no llegan solos: los anotas aquí y también quedan en Contabilidad.'],
    },
    {
      id: 'movimientos', donde: 'ban-movements', aire: 0, soloVer: true, al: (p) => p.verPestana('movimientos'),
      titulo: ['tour.banks.movementsTitle', 'Todo lo que entró y salió'],
      texto: ['tour.banks.movementsText', 'Lo que cobras y pagas por el banco llega aquí solo. Puedes buscar, filtrar por cuenta y exportarlo.'],
    },
    {
      id: 'transferencias', donde: 'ban-transfers', aire: 0, soloVer: true, al: (p) => p.verPestana('transferencias'),
      titulo: ['tour.banks.transfersTitle', 'Tus transferencias'],
      texto: ['tour.banks.transfersText', 'Cada una con su origen y su destino. La tuya ya está ahí.'],
    },
  ],
};
