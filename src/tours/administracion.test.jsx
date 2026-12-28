import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Audit from '../modules/Audit.jsx';
import Config from '../modules/Config.jsx';
import FixedAssets from '../modules/FixedAssets.jsx';
import Maintenance from '../modules/Maintenance.jsx';
import Payroll from '../modules/Payroll.jsx';
import Users from '../modules/Users.jsx';
import {
  abrir, anterior, anotado, completo, empezar as empezarEn, escrituras, hasta, limpiar, paso, preparar, siguiente, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección Administración, cada uno sobre su pantalla de verdad. */
const PANTALLAS = { maintenance: Maintenance, users: Users, payroll: Payroll, fixedassets: FixedAssets, audit: Audit, config: Config };
/** Lo que sí se lee del ERP durante la práctica: nada de otra persona ni de otro registro. */
const DE_VERDAD = {
  users: ['/api/auth/permission-catalog'],                       // el mismo para todas las empresas
  config: ['/api/settings', '/api/company/mail-settings', '/api/company'],       // se practica sobre los valores propios
};
const empezar = (id) => empezarEn(id, PANTALLAS[id]);
const pendiente = () => document.querySelector('.tour-ask');
const yaCumplio = () => waitFor(() => expect(pendiente()).toBeNull());
const marca = (id) => document.querySelector(`[data-tour="${id}"]`);
const campo = (id, i = 0) => marca(id).querySelectorAll('input:not([role="combobox"]):not([type="checkbox"])')[i];
const escribir = (id, value, i = 0) => fireEvent.change(campo(id, i), { target: { value } });

describe('Recorridos de Administración', () => {
  beforeEach(() => preparar());
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    const leidos = await completo(id, PANTALLAS[id]);
    expect(leidos.filter((r) => !(DE_VERDAD[id] ?? []).includes(r))).toEqual([]);
  });

  describe('Mantenimientos', () => {
    it('se agrega un proveedor: solo pide la razón social y respeta lo que ya se escribió', async () => {
      await empezar('maintenance');
      await paso('¿Dónde la usas?');
      fireEvent.click(within(marca('maint-tabs')).getByText(/Inventario/i));
      await paso('Elige la pantalla');
      fireEvent.click(within(marca('maint-menu')).getByRole('button', { name: 'Compras y OCs' }));
      await paso('Agrega uno');
      tocar('maint-add');
      await paso('¿Quién te vende?');
      expect(pendiente()).not.toBeNull();
      escribir('cat-nit', '1234567-8');
      expect(pendiente()).not.toBeNull();
      siguiente();   // completa lo que falta
      await yaCumplio();
      expect([campo('cat-name').value, campo('cat-nit').value]).toEqual(['Importadora del Valle', '1234567-8']);
      siguiente();
      await paso('Guárdalo');
      tocar('cat-save');
      await paso('Tu lista');
      await waitFor(() => expect(marca('maint-list')).toHaveTextContent('Importadora del Valle'));
      expect(escrituras()).toEqual([]);
    });

    it('«Anterior» cierra la ventana, y si se va a otra lista lo regresa', async () => {
      await empezar('maintenance');
      await hasta('maintenance', 'datos');
      anterior();
      await paso('Agrega uno');
      expect(document.querySelector('.modal-overlay')).toBeNull();
      fireEvent.click(within(marca('maint-tabs')).getByText(/Administración/i));
      await paso('¿Dónde la usas?');
    });
  });

  describe('Usuarios y roles', () => {
    it('se crea un usuario a mano, con su contraseña, y se ven los permisos de Cajero', async () => {
      await empezar('users');
      await hasta('users', 'nuevo');
      tocar('usr-new');
      await paso('¿Quién es y qué hace?');
      escribir('usr-name', 'Caja del domingo');
      expect(pendiente()).not.toBeNull();
      siguiente();   // lo que falta: correo, rol y sucursal
      await yaCumplio();
      expect(campo('usr-name').value).toBe('Caja del domingo');
      expect(marca('usr-branch').querySelector('input').value).toBe('Central');
      siguiente();
      await paso('¿Aprueba algo?');
      siguiente();
      await paso('Su primera contraseña');
      const clave = () => marca('usr-password').querySelector('input');
      expect(clave()).toHaveAttribute('autocomplete', 'new-password');
      fireEvent.change(clave(), { target: { value: 'corta' } });
      expect(pendiente()).not.toBeNull();
      siguiente();
      await yaCumplio();
      expect(clave().value.length).toBeGreaterThanOrEqual(8);
      siguiente();
      await paso('Créalo');
      tocar('usr-save');
      await paso('Ahora los roles');
      expect(marca('usr-list')).toHaveTextContent('Caja del domingo');
      tocar('usr-roles-tab');
      await paso('Lo que puede hacer cada rol');
      await waitFor(() => expect(marca('usr-roles')).toHaveTextContent('Vende, cobra y cierra su caja'));
      expect(escrituras()).toEqual([]);
    });

    it('nunca pone el rol que ve todo el sistema', async () => {
      await empezar('users');
      await hasta('users', 'datos');
      siguiente();
      await yaCumplio();
      expect(within(document.querySelector('.modal')).getByRole('combobox', { name: /^Rol/ }).value).toBe('Cajero');
    });

    it('cancelar regresa al botón, y «Anterior» desde los permisos, a los usuarios', async () => {
      await empezar('users');
      await hasta('users', 'clave');
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      await paso('Dale entrada a alguien');
      await hasta('users', 'permisos');
      anterior();
      await paso('Ahora los roles');
      expect(marca('usr-roles')).toBeNull();
    });
  });

  describe('Planilla', () => {
    it('se agrega un empleado, se genera la planilla con él y se cierra', async () => {
      await empezar('payroll');
      await hasta('payroll', 'nuevo');
      tocar('pay-new');
      await paso('¿Quién es y cuánto gana?');
      escribir('emp-name', 'Empleado de limpieza');
      expect(pendiente()).not.toBeNull();
      siguiente();
      await yaCumplio();
      expect([campo('emp-code').value, campo('emp-name').value]).toEqual(['EJ-004', 'Empleado de limpieza']);
      siguiente();
      await paso('Créalo');
      tocar('emp-save');
      await paso('Su sueldo, ya calculado');
      // 4,500 + 250 de bonificación − 217.35 de IGSS; no llega a pagar ISR.
      await waitFor(() => expect(marca('pay-detail')).toHaveTextContent('Empleado de limpieza'));
      expect(marca('pay-detail')).toHaveTextContent('4,532.65');
      siguiente();
      await paso('Genera la del mes');
      tocar('pay-generate');
      await paso('Revisa y procésala');
      tocar('gen-process');
      await paso('Ciérrala al pagar');
      tocar('gen-close');
      await paso('Queda en el historial');
      expect(marca('pay-history').querySelectorAll('tbody tr')).toHaveLength(3);
      siguiente();
      await paso('¡Listo, ya sabes llevar la planilla!');
      expect(escrituras()).toEqual([anotado('payroll', 'completed')]);
    });

    it('cerrar la ventana antes de tiempo regresa al botón', async () => {
      await empezar('payroll');
      await hasta('payroll', 'cerrar');
      fireEvent.click(within(marca('gen-foot')).getAllByRole('button', { name: 'Cerrarla después' })[0]);
      await paso('Genera la del mes');
      await hasta('payroll', 'procesar');
      anterior();
      await paso('Genera la del mes');
      expect(document.querySelector('.modal-overlay')).toBeNull();
    });
  });

  describe('Activos fijos', () => {
    it('se registra uno y aparece en la lista y en la depreciación', async () => {
      await empezar('fixedassets');
      await hasta('fixedassets', 'nuevo');
      tocar('fa-new');
      await paso('¿Qué es y cuánto costó?');
      escribir('as-name', 'Vitrina');
      expect(pendiente()).not.toBeNull();
      siguiente();
      await yaCumplio();
      expect(campo('as-name').value).toBe('Vitrina');
      siguiente();
      await paso('Lo que perderá de valor');
      siguiente();
      await paso('Regístralo');
      tocar('as-save');
      await paso('Tus activos');
      await waitFor(() => expect(marca('fa-list')).toHaveTextContent('Vitrina'));
      siguiente();
      await paso('La cuenta del mes');
      tocar('fa-tab-depr');
      await paso('Lo que bajó cada uno');
      await waitFor(() => expect(marca('fa-depr')).toHaveTextContent('Camión de reparto'));
      anterior();
      await paso('La cuenta del mes');
      expect(marca('fa-depr')).toBeNull();
      expect(escrituras()).toEqual([]);
    });
  });

  describe('Auditoría', () => {
    const registro = { id: 77, occurredAt: new Date().toISOString(), userId: 5, userName: 'Ana', module: 'pos', action: 'sale_created', severity: 'success', description: 'Venta de verdad', entityRef: 'FAC-1', branchId: 1, viaAgent: false };

    it('con registros propios los enseña, sin cifras de ejemplo', async () => {
      limpiar();
      await preparar((ruta) => (ruta === '/api/audit-log' ? { content: [registro], totalSize: 1, totalPages: 1, pageNumber: 0 } : undefined));
      await empezar('audit');
      await hasta('audit', 'abrir');
      expect(screen.queryByText('Cifras de ejemplo')).toBeNull();
      fireEvent.click(within(marca('aud-list')).getByText('Venta de verdad'));
      await paso('Todo lo que se sabe');
      expect(marca('aud-detail')).toHaveTextContent('FAC-1');
      anterior();
      await paso('Lo más nuevo va primero');
      expect(marca('aud-detail')).toBeNull();
      expect(escrituras()).toEqual([]);
    });

    it('sin registros enseña un día de ejemplo y lo dice', async () => {
      await empezar('audit');
      await paso('Cómo va el día');
      expect(screen.getByText('Cifras de ejemplo')).toBeInTheDocument();
      expect(marca('aud-list').querySelectorAll('tbody tr')).toHaveLength(6);
      expect(marca('aud-list')).toHaveTextContent('Vía TINO');
    });
  });

  describe('Configuración', () => {
    const ajustes = [['company.tagline', 'Lo de siempre'], ['tax.iva_rate', '5']].map(([settingKey, settingValue]) => ({ settingKey, settingValue }));
    const conAjustes = async () => { limpiar(); await preparar((ruta) => (ruta === '/api/settings' ? ajustes : undefined)); };
    const lema = () => marca('cfg-tagline')?.querySelector('input');

    it('se practica con los valores propios y al terminar siguen como estaban', async () => {
      await conAjustes();
      await empezar('config');
      await hasta('config', 'marca');
      await waitFor(() => expect(lema().value).toBe('Lo de siempre'));
      fireEvent.change(lema(), { target: { value: 'Otro lema' } });
      await yaCumplio();
      expect(marca('cfg-brand')).toHaveTextContent('Otro lema');
      siguiente();
      await paso('Cada tema tiene su sección');
      fireEvent.click(within(marca('cfg-menu')).getByRole('button', { name: 'Impuestos' }));
      await paso('El IVA de tus ventas');
      expect(marca('cfg-taxes').querySelector('input[type="number"]').value).toBe('5');
      siguiente();
      await paso('Nada cambia hasta que guardas');
      fireEvent.submit(marca('cfg-save').closest('form'));
      await paso('¡Listo, ya sabes ajustarlo!');
      expect(escrituras()).toEqual([anotado('config', 'completed')]);
      fireEvent.click(screen.getByRole('button', { name: 'Ver mi configuración' }));
      await waitFor(() => expect(lema()?.value).toBe('Lo de siempre'));
    });

    it('con cambios sin guardar no empieza, para no perderlos', async () => {
      const aviso = await abrir('config', Config);
      fireEvent.click(screen.getByRole('button', { name: 'Omitir' }));
      fireEvent.change(lema(), { target: { value: 'A medias' } });
      fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(aviso).toHaveBeenCalledWith('Guarda o descarta tus cambios antes de ver el recorrido.');
      expect(lema().value).toBe('A medias');
    });
  });
});
