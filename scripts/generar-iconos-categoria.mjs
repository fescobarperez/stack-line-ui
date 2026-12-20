#!/usr/bin/env node
/**
 * Genera src/lib/categoryIcons.js: el set de íconos a color que ofrece el
 * selector de ícono de las categorías (Mantenimientos → Categorías).
 *
 * Los dibujos son Fluent Emoji (estilo «Flat») de Microsoft, licencia MIT:
 * https://github.com/microsoft/fluentui-emoji. Se toman del paquete
 * @iconify-json/fluent-emoji-flat, que no es dependencia del proyecto: solo
 * hace falta para regenerar este archivo.
 *
 * Para agregar o quitar íconos, edita GRUPOS y vuelve a generar:
 *   npm pack @iconify-json/fluent-emoji-flat && tar -xzf iconify-json-fluent-emoji-flat-*.tgz
 *   node scripts/generar-iconos-categoria.mjs package
 *
 * La categoría guarda el emoji tal cual (🛋️): quien no conozca este set (el
 * agente, otra pantalla) igual muestra algo con sentido.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// [emoji, nombre, palabras de búsqueda]
const GRUPOS = [
  ['muebles', 'Muebles y hogar', [
    ['🛋️', 'Sofá', 'sala sillón mueble living'],
    ['🪑', 'Silla', 'comedor asiento mueble'],
    ['🛏️', 'Cama', 'dormitorio recámara cuarto'],
    ['🚪', 'Puerta', 'puertas entrada closet'],
    ['🪟', 'Ventana', 'ventanas vidrio'],
    ['🪞', 'Espejo', 'baño tocador decoración'],
    ['🗄️', 'Gabinete', 'archivero cajones closet ropero'],
    ['🛁', 'Bañera', 'baño tina'],
    ['🚽', 'Inodoro', 'baño sanitario'],
    ['🚿', 'Ducha', 'baño regadera'],
    ['🪜', 'Escalera', 'gradas escalones'],
    ['🖼️', 'Cuadro', 'marco moldura decoración pared'],
    ['🕰️', 'Reloj', 'decoración repisa'],
    ['🪴', 'Planta', 'maceta decoración'],
    ['💡', 'Bombilla', 'iluminación lámpara luz'],
    ['🕯️', 'Vela', 'decoración aroma'],
    ['🧺', 'Canasta', 'cesto lavandería ropa'],
    ['🧹', 'Escoba', 'limpieza aseo'],
  ]],
  ['cocina', 'Cocina y comedor', [
    ['🍳', 'Sartén', 'cocina cocinas integrales'],
    ['🍽️', 'Plato y cubiertos', 'comedor vajilla cocina'],
    ['🔪', 'Cuchillo', 'cocina'],
    ['🥄', 'Cuchara', 'cocina cubiertos'],
    ['🫖', 'Tetera', 'cocina té'],
    ['☕', 'Café', 'taza cafetería'],
    ['🥘', 'Olla', 'cocina comida'],
    ['🧂', 'Salero', 'cocina condimentos'],
  ]],
  ['construccion', 'Materiales y herramientas', [
    ['🪵', 'Madera', 'tronco tablón maderas wpc'],
    ['🧱', 'Ladrillo', 'muro pared construcción wpc acanalado'],
    ['🔨', 'Martillo', 'herramienta carpintería'],
    ['🪚', 'Serrucho', 'sierra carpintería corte'],
    ['🪛', 'Destornillador', 'herramienta tornillo'],
    ['🔧', 'Llave inglesa', 'herramienta mantenimiento'],
    ['🔩', 'Tuerca y tornillo', 'herrajes accesorios ferretería'],
    ['⚙️', 'Engranaje', 'mecanismo bisagra herrajes'],
    ['🧰', 'Caja de herramientas', 'herramientas ferretería'],
    ['🪝', 'Gancho', 'herrajes colgador perchero'],
    ['🧲', 'Imán', 'cierre magnético herrajes'],
    ['📏', 'Regla', 'medidas medida'],
    ['📐', 'Escuadra', 'medidas diseño planos'],
    ['🖌️', 'Pincel', 'pintura acabados barniz'],
    ['🎨', 'Paleta de colores', 'pintura acabados color'],
    ['🪣', 'Cubeta', 'pintura balde'],
    ['🏗️', 'Construcción', 'obra grúa proyecto'],
    ['🚧', 'Barrera', 'cerca valla cercado'],
    ['🔒', 'Candado', 'cerradura seguridad chapa'],
    ['🔑', 'Llave', 'cerradura chapa'],
    ['⛓️', 'Cadena', 'herrajes'],
  ]],
  ['exterior', 'Casa y exterior', [
    ['🏠', 'Casa', 'hogar vivienda'],
    ['🏡', 'Casa con jardín', 'exterior pérgola patio'],
    ['⛩️', 'Arco', 'pérgola portal arcos'],
    ['🏢', 'Edificio', 'oficina corporativo'],
    ['🏘️', 'Casas', 'residencial condominio'],
    ['⛺', 'Carpa', 'toldo exterior'],
    ['🏕️', 'Campamento', 'exterior toldo pérgola'],
    ['☂️', 'Sombrilla', 'terraza exterior'],
    ['☀️', 'Sol', 'terraza exterior'],
    ['🌳', 'Árbol', 'jardín exterior'],
    ['🌲', 'Pino', 'jardín madera'],
    ['🌿', 'Hojas', 'jardín plantas'],
    ['🌻', 'Girasol', 'jardín flores'],
    ['🌷', 'Tulipán', 'flores jardín'],
    ['⛲', 'Fuente', 'jardín agua'],
    ['🔥', 'Fuego', 'chimenea asador parrilla'],
  ]],
  ['ninos', 'Niños y bebé', [
    ['👶', 'Bebé', 'bebés cuna'],
    ['🍼', 'Biberón', 'bebé'],
    ['🧸', 'Osito', 'juguetes peluche niños'],
    ['🧒', 'Niño', 'niños infantil'],
    ['🪀', 'Yoyo', 'juguetes'],
    ['🧩', 'Rompecabezas', 'juegos juguetes'],
    ['🎲', 'Dado', 'juegos mesa'],
    ['🎮', 'Control', 'videojuegos juegos'],
    ['⚽', 'Pelota', 'deportes fútbol'],
    ['🛝', 'Resbaladero', 'juegos parque columpio'],
    ['🪁', 'Barrilete', 'juguetes cometa'],
    ['🚲', 'Bicicleta', 'deportes'],
    ['🎈', 'Globo', 'fiesta cumpleaños'],
  ]],
  ['ropa', 'Ropa y accesorios', [
    ['👕', 'Camisa', 'ropa playera'],
    ['👗', 'Vestido', 'ropa dama'],
    ['👔', 'Corbata', 'ropa formal caballero'],
    ['🧥', 'Abrigo', 'chaqueta ropa'],
    ['👖', 'Pantalón', 'jeans ropa'],
    ['👟', 'Tenis', 'zapatos calzado'],
    ['👠', 'Tacón', 'zapatos calzado dama'],
    ['👜', 'Bolso', 'cartera accesorios'],
    ['🧢', 'Gorra', 'accesorios'],
    ['🧦', 'Calcetines', 'ropa'],
    ['👒', 'Sombrero', 'accesorios'],
  ]],
  ['oficina', 'Oficina y tecnología', [
    ['💼', 'Maletín', 'oficina muebles de oficina negocios'],
    ['🖥️', 'Computadora', 'tecnología escritorio'],
    ['💻', 'Laptop', 'tecnología computadora'],
    ['🖨️', 'Impresora', 'oficina'],
    ['📱', 'Celular', 'teléfono tecnología'],
    ['📁', 'Carpeta', 'oficina archivo'],
    ['📎', 'Clip', 'papelería oficina'],
    ['✏️', 'Lápiz', 'papelería escolar'],
    ['📚', 'Libros', 'librería escolar'],
    ['📦', 'Paquete', 'caja envíos bodega'],
    ['🏷️', 'Etiqueta', 'precio ofertas'],
    ['🧾', 'Recibo', 'factura'],
    ['🔌', 'Enchufe', 'eléctrico electricidad'],
    ['🔋', 'Batería', 'eléctrico pila'],
  ]],
  ['salud', 'Salud y cuidado', [
    ['🩺', 'Estetoscopio', 'consulta médico clínica'],
    ['💊', 'Medicina', 'farmacia pastilla'],
    ['💉', 'Jeringa', 'vacunas inyección'],
    ['🩹', 'Curita', 'curación'],
    ['🦷', 'Diente', 'dental odontología'],
    ['🧴', 'Loción', 'cuidado personal crema'],
    ['🧼', 'Jabón', 'limpieza higiene'],
    ['🪥', 'Cepillo de dientes', 'higiene'],
    ['🐾', 'Huellas', 'mascotas veterinaria'],
    ['🐶', 'Perro', 'mascotas'],
    ['🐱', 'Gato', 'mascotas'],
  ]],
  ['tienda', 'Comida y tienda', [
    ['🛒', 'Carrito', 'compras supermercado'],
    ['🍞', 'Pan', 'panadería'],
    ['🥩', 'Carne', 'carnicería'],
    ['🍎', 'Manzana', 'frutas'],
    ['🥦', 'Brócoli', 'verduras'],
    ['🧀', 'Queso', 'lácteos'],
    ['🥛', 'Leche', 'lácteos'],
    ['🍰', 'Pastel', 'repostería postres'],
    ['🍦', 'Helado', 'postres'],
    ['🥤', 'Bebida', 'refresco bebidas'],
    ['🍬', 'Dulces', 'golosinas'],
  ]],
  ['general', 'General', [
    ['⭐', 'Estrella', 'destacados favoritos'],
    ['✨', 'Brillos', 'nuevo novedades'],
    ['🎁', 'Regalo', 'regalos promociones'],
    ['❤️', 'Corazón', 'favoritos'],
    ['💎', 'Diamante', 'premium lujo'],
    ['🏆', 'Trofeo', 'mejores'],
    ['🛠️', 'Herramientas', 'servicios mantenimiento instalación'],
    ['🚚', 'Camión', 'envíos transporte entrega'],
    ['💰', 'Dinero', 'ventas pagos'],
    ['♻️', 'Reciclaje', 'ecológico'],
  ]],
];

const [, , origen] = process.argv;
if (!origen) {
  console.error('Uso: node scripts/generar-iconos-categoria.mjs <carpeta del paquete @iconify-json/fluent-emoji-flat>');
  process.exit(1);
}
const { icons } = JSON.parse(readFileSync(join(origen, 'icons.json'), 'utf8'));
const chars = JSON.parse(readFileSync(join(origen, 'chars.json'), 'utf8'));
const info = JSON.parse(readFileSync(join(origen, 'package.json'), 'utf8'));

// chars.json usa los códigos sin el selector de variante (FE0F).
const clave = (emoji) => [...emoji].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xfe0f)
  .map((cp) => cp.toString(16)).join('-');

const faltan = [];
const vistos = new Set();
const salida = GRUPOS.map(([id, nombre, lista]) => ({
  id,
  nombre,
  iconos: lista.flatMap(([emoji, etiqueta, palabras]) => {
    const k = clave(emoji);
    if (vistos.has(k)) throw new Error(`Emoji repetido: ${emoji}`);
    vistos.add(k);
    const icono = icons[chars[k]];
    if (!icono) { faltan.push(emoji); return []; }
    return [{ emoji, nombre: etiqueta, palabras, svg: icono.body }];
  }),
}));
if (faltan.length) {
  console.error(`No están en el set: ${faltan.join(' ')}`);
  process.exit(1);
}

const destino = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'categoryIcons.js');
writeFileSync(destino, `// GENERADO por scripts/generar-iconos-categoria.mjs: no editar a mano.
// Fluent Emoji Flat (Microsoft, licencia MIT) vía ${info.name}@${info.version}.
// https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE
/* eslint-disable */
export const GRUPOS_ICONOS = ${JSON.stringify(salida, null, 1)};
`);
const total = salida.reduce((n, g) => n + g.iconos.length, 0);
console.log(`${total} íconos en ${salida.length} grupos → ${destino}`);
