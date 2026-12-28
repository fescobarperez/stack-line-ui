// Recorrido de Usuarios y roles. Cómo se arma un paso está en pos.js.
import i18n from 'i18next';
import { practicaUsers } from './usersPractice.js';

const creando = { cuando: (p) => p.creandoUsuario, paso: 'nuevo' };

export default {
  id: 'users',
  version: 1,
  practica: practicaUsers,
  ocupado: ['tour.users.busy', 'Termina o cierra lo que tienes abierto antes de ver el recorrido.'],
  bienvenida: {
    titulo: ['tour.users.welcomeTitle', 'Conoce Usuarios y roles'],
    texto: ['tour.users.welcomeText', 'Cada persona entra con su propio correo y ve solo lo que su rol le deja. Te enseño a crear un usuario de práctica: no se guarda ni se le avisa a nadie.'],
    dura: ['tour.users.duration', 'Dos minutos'],
  },
  final: {
    titulo: ['tour.users.doneTitle', '¡Listo, ya sabes dar acceso!'],
    texto: ['tour.users.doneText', 'El usuario era de práctica. Ahora vuelves a los tuyos.'],
    boton: ['tour.users.doneButton', 'Ver mis usuarios'],
  },
  pasos: [
    {
      id: 'lista', donde: 'usr-list', aire: 0, soloVer: true,
      titulo: ['tour.users.listTitle', 'Quién puede entrar'],
      texto: ['tour.users.listText', 'El punto verde es quien está conectado. El candado saca un enlace para que esa persona cambie su contraseña, y el último botón le quita la entrada sin borrar lo que hizo.'],
    },
    {
      id: 'nuevo', donde: 'usr-new',
      titulo: ['tour.users.newTitle', 'Dale entrada a alguien'],
      texto: ['tour.users.newText', 'Uno por persona: así la Auditoría dice quién hizo cada cosa.'],
      falta: ['tour.users.newAsk', 'Toca «Nuevo usuario»'],
      hecho: (p) => p.creandoUsuario || p.usuarioCreado, ayuda: (p) => p.nuevoUsuario(),
    },
    {
      id: 'datos', donde: 'usr-name', hasta: 'usr-branch', espera: true, sin: creando, volver: (p) => p.cerrarUsuario(),
      titulo: ['tour.users.dataTitle', '¿Quién es y qué hace?'],
      texto: ['tour.users.dataText', 'Con el correo inicia sesión. El rol decide qué pantallas ve, y la sucursal, dónde trabaja.'],
      falta: ['tour.users.dataAsk', 'Llena nombre, correo, rol y sucursal'],
      hecho: (p) => p.conPersona,
      ayuda: (p) => p.ponerPersona({ name: i18n.t('tour.users.sampleNew', 'Caja de la tarde'), email: 'caja.tarde@ejemplo.com' }),
    },
    {
      id: 'autoriza', donde: 'usr-level', soloVer: true, sin: creando,
      titulo: ['tour.users.approvalTitle', '¿Aprueba algo?'],
      texto: ['tour.users.approvalText', 'Solo para quien autoriza descuentos, anulaciones y otros permisos: elige su nivel y las sucursales que cubre. A un cajero déjaselo vacío: le pedirá permiso a quien sí lo tenga.'],
    },
    {
      id: 'clave', donde: 'usr-password', espera: true, sin: creando,
      titulo: ['tour.users.passwordTitle', 'Su primera contraseña'],
      texto: ['tour.users.passwordText', 'Es temporal: díctasela y pídele que la cambie. Para esta práctica inventa cualquiera, no una tuya.'],
      falta: ['tour.users.passwordAsk', 'Escribe al menos 8 caracteres'],
      hecho: (p) => p.conClave, ayuda: (p) => p.ponerClave(),
    },
    {
      id: 'crear', donde: 'usr-save', sin: { cuando: (p) => p.creandoUsuario && p.conPersona && p.conClave, paso: 'datos' },
      titulo: ['tour.users.saveTitle', 'Créalo'],
      texto: ['tour.users.saveText', 'Ya puede entrar con su correo y esa contraseña.'],
      falta: ['tour.users.saveAsk', 'Toca «Crear usuario»'],
      hecho: (p) => p.usuarioCreado, ayuda: (p) => p.guardarUsuario(),
    },
    {
      id: 'pestana', donde: 'usr-roles-tab', sinAnterior: true,
      titulo: ['tour.users.rolesTitle', 'Ahora los roles'],
      texto: ['tour.users.rolesText', 'Ahí decides qué ve cada quien.'],
      falta: ['tour.users.rolesAsk', 'Toca «Roles & permisos»'],
      hecho: (p) => p.pestanaUsuarios === 'roles', ayuda: (p) => p.verPestanaUsuarios('roles'),
    },
    {
      id: 'permisos', donde: 'usr-roles', aire: 0, soloVer: true,
      al: (p) => p.verRol(i18n.t('tour.users.sampleRole', 'Cajero')), volver: (p) => p.verPestanaUsuarios('usuarios'),
      titulo: ['tour.users.permsTitle', 'Lo que puede hacer cada rol'],
      texto: ['tour.users.permsText', 'Por cada pantalla: verla, crear, editar o eliminar. Con el lápiz lo cambias, y «Nuevo rol» arma otro partiendo de uno parecido. A quien ya entró le aplica cuando vuelva a iniciar sesión.'],
    },
  ],
};
