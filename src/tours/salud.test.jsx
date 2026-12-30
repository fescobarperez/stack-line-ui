import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Agenda from '../modules/Agenda.jsx';
import Patients from '../modules/Patients.jsx';
import SaludCaja from '../modules/SaludCaja.jsx';
import SaludFollowUps from '../modules/SaludFollowUps.jsx';
import SaludReports from '../modules/SaludReports.jsx';
import {
  anterior, completo, empezar as empezarEn, escrituras, hasta, limpiar, paso, preparar, siguiente, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección Salud, cada uno sobre su pantalla de verdad. */
const PANTALLAS = {
  patients: Patients, agenda: Agenda, salud_billing: SaludCaja, salud_followup: SaludFollowUps, salud_reports: SaludReports,
};
const empezar = (id) => empezarEn(id, PANTALLAS[id]);
const yaCumplio = () => waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());
const marca = (id) => document.querySelector(`[data-tour="${id}"]`);
const escribir = (id, value) => fireEvent.change(marca(id).querySelector('input'), { target: { value } });
/** Elige una opción de la lista que tiene el campo marcado. */
const elegir = async (id, opcion) => {
  fireEvent.focus(within(marca(id)).getByRole('combobox'));
  const fila = await screen.findByRole('option', { name: opcion });
  fireEvent.mouseDown(fila);
  if (fila.isConnected) fireEvent.click(fila);
};
const soloElRecorrido = (id) => expect(escrituras().map((e) => e.ruta)).toEqual([`/api/me/tours/${id}`]);

const SIN_CITAS = {
  totals: {
    appointments: 0, completed: 0, noShow: 0, cancelled: 0, noShowRate: null, charges: 0, serviceValue: 0, chargesCash: 0,
    creditApplied: 0, packagesSold: 0, deposits: 0, cashIn: 0,
  },
  byDay: [], byProfessional: [], byService: [], overdueFollowUps: [],
};
const SIN_INSUMOS = { totals: { appointments: 0, withSupplies: 0, cost: 0, saleValue: 0, avgCost: 0 }, byType: [], byProfessional: [], byProduct: [] };
/** Una empresa que todavía no usa la clínica. */
const VACIA = {
  '/api/salud/patients': { content: [], totalSize: 0 }, '/api/salud/reports': SIN_CITAS, '/api/salud/reports/supplies': SIN_INSUMOS,
};

describe('Recorridos de Salud', () => {
  beforeEach(() => preparar((ruta) => VACIA[ruta.split('?')[0]]));
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    expect(await completo(id, PANTALLAS[id])).toEqual([]);
  });

  describe('Pacientes', () => {
    it('se busca, se registra uno y se recorre el expediente de quien ya tiene historia', async () => {
      await empezar('patients');
      await hasta('patients', 'nuevo');
      tocar('pat-new');
      await paso('Primero búscalo');
      escribir('pat-find', '5555 0177');
      await yaCumplio();
      expect(await screen.findByText('No hay clientes ni pacientes que coincidan.')).toBeInTheDocument();
      siguiente();
      await paso('Si no está, es nuevo');
      tocar('pat-register');
      await paso('Sus datos');
      escribir('pat-name', 'Rosa Alvarado');
      expect(document.querySelector('.tour-ask')).not.toBeNull();   // falta la fecha
      siguiente();   // la pone por la persona, sin tocarle el nombre
      await yaCumplio();
      expect(marca('pat-name').querySelector('input').value).toBe('Rosa Alvarado');
      siguiente();
      await paso('Regístralo');
      fireEvent.submit(marca('pat-save').closest('form'));
      await paso('Su expediente');
      expect(await screen.findByText('EJ-EXP-7', { selector: '.drawer-head span' })).toBeInTheDocument();
      expect(marca('pat-head')).toHaveTextContent('Rosa Alvarado');
      siguiente();
      await paso('Lo que no se puede olvidar');
      await waitFor(() => expect(marca('pat-head')).toHaveTextContent('Carmen López'));
      expect(marca('pat-alerts')).toHaveTextContent('Toma anticoagulante');
      expect(marca('pat-alerts')).toHaveTextContent('Alergia: Penicilina');
      siguiente();
      await paso('Sus datos clínicos');
      expect(marca('pat-body')).toHaveTextContent('Losartán');
      siguiente();
      await paso('Lo que se le ha atendido');
      await waitFor(() => expect(marca('pat-body')).toHaveTextContent('Venció hace 5 días'));
      siguiente();
      await paso('Su cuenta');
      await waitFor(() => expect(marca('pat-body')).toHaveTextContent('Q 150.00'));
      expect(marca('pat-body')).toHaveTextContent('3 de 5 sesiones disponibles');
      siguiente();
      await paso('¡Listo, ya conoces los expedientes!');
      soloElRecorrido('patients');
    });

    it('si al buscar se abre el expediente de alguien, al cerrarlo se vuelve a empezar el alta', async () => {
      await empezar('patients');
      await hasta('patients', 'antes');
      escribir('pat-find', 'Jorge');
      fireEvent.click(await screen.findByRole('button', { name: 'Abrir expediente' }));
      await waitFor(() => expect(marca('pat-head')).toHaveTextContent('Jorge Pérez'));
      fireEvent.click(within(marca('pat-head')).getByRole('button', { name: 'Cerrar' }));
      await paso('Registra un paciente');
    });

    it('de los datos se puede volver a la búsqueda', async () => {
      await empezar('patients');
      await hasta('patients', 'datos');
      anterior();
      await paso('Si no está, es nuevo');
      expect(marca('pat-register')).not.toBeNull();
    });
  });

  describe('Agenda', () => {
    it('se da una cita y se recibe a quien llegó, tocando la pantalla', async () => {
      await empezar('agenda');
      await hasta('agenda', 'nueva');
      tocar('age-new');
      await paso('¿Para quién es?');
      escribir('age-patient', 'carmen');
      fireEvent.click(await screen.findByRole('button', { name: /Carmen López/ }));
      await paso('¿Con quién y qué día?');
      await elegir('age-professional', /Dr\. Mario Paz/);
      expect(marca('age-professional').querySelector('input').value).toContain('Mario Paz');
      siguiente();   // si hoy ya no hay espacio, pone mañana
      await yaCumplio();
      if (screen.queryByRole('heading', { name: '¿Con quién y qué día?' })) siguiente();
      await paso('Toma un horario libre');
      fireEvent.click(within(marca('age-slots')).getAllByRole('option')[0]);
      await paso('Agéndala');
      tocar('age-save');
      await paso('Llegó un paciente');
      fireEvent.click(within(marca('age-today')).getByRole('button', { name: /Jorge Pérez/ }));
      await paso('Avisa que ya está');
      tocar('age-arrived');
      await paso('Pásalo a consulta');
      await waitFor(() => expect(marca('age-attend')).toHaveTextContent('Atender'));
      expect(screen.getByText('En sala', { selector: '.drawer-head *' })).toBeInTheDocument();
      siguiente();
      await paso('Y al salir, cóbrale');
      expect(marca('age-charge')).toHaveTextContent('Q 200.00');
      siguiente();
      await paso('¡Listo, ya sabes llevar la agenda!');
      soloElRecorrido('agenda');
    });

    it('si se abre una cita que ya se atendió, se pasa a la de quien llega', async () => {
      await empezar('agenda');
      await hasta('agenda', 'abrir');
      fireEvent.click(within(marca('age-today')).getByRole('button', { name: /Marta Ruiz/ }));
      await paso('Avisa que ya está');
      expect(document.querySelector('.drawer-title')).toHaveTextContent('Jorge Pérez');
    });
  });

  describe('Caja de la clínica', () => {
    it('se juntan dos hermanos en una factura a nombre de quien paga', async () => {
      await empezar('salud_billing');
      await hasta('salud_billing', 'marcar');
      const fila = (await screen.findByText('Sofía Méndez')).closest('tr, .tbl-card');
      fireEvent.click(within(fila).getByRole('checkbox'));
      await yaCumplio();
      fireEvent.click(await screen.findByRole('button', { name: 'Juntar 1 del mismo paciente o responsable' }));
      await waitFor(() => expect(marca('cob-visit')).toHaveTextContent('Diego Méndez'));
      siguiente();
      await paso('Su cuenta ya viene hecha');
      expect(marca('cob-visit')).toHaveTextContent('Mascarilla para nebulizar');
      siguiente();
      await paso('¿A nombre de quién?');
      expect(marca('cob-name').querySelector('input').value).toContain('Andrea Méndez');
      await yaCumplio();
      siguiente();
      await paso('¿Cómo te paga?');
      const recibido = marca('cob-change').previousElementSibling.querySelector('input');
      fireEvent.change(recibido, { target: { value: '300' } });
      expect(document.querySelector('.tour-ask')).not.toBeNull();   // no alcanza para Q 355
      fireEvent.change(recibido, { target: { value: '400' } });
      await yaCumplio();
      expect(marca('cob-change')).toHaveTextContent('Q 45.00');
      siguiente();
      await paso('Factúrala');
      tocar('cob-charge');
      await paso('Quedó cobrada');
      await waitFor(() => expect(marca('cob-result')).toHaveTextContent('Factura emitida por'));
      expect(marca('cob-result')).toHaveTextContent('Q 355.00');
      expect(marca('cob-result')).toHaveTextContent('Andrea Méndez');
      expect(marca('cob-queue')).not.toHaveTextContent('Sofía Méndez');
      expect(marca('cob-queue')).toHaveTextContent('Marta Ruiz');
      siguiente();
      await paso('¡Listo, ya sabes cobrar una cita!');
      soloElRecorrido('salud_billing');
    });
  });

  describe('Seguimiento', () => {
    it('se anota cómo sigue un paciente y se ve en su fila', async () => {
      await empezar('salud_followup');
      await hasta('salud_followup', 'llamar');
      const fila = within(marca('seg-overdue')).getByText('Carmen López').closest('tr');
      fireEvent.click(within(fila).getByRole('button', { name: 'Registrar cómo sigue' }));
      await paso('¿Cómo se siente?');
      fireEvent.click(within(marca('seg-feeling')).getByRole('radio', { name: 'Peor' }));
      fireEvent.change(marca('seg-note').querySelector('textarea'), { target: { value: 'Le duele la cabeza' } });
      await yaCumplio();
      siguiente();
      await paso('Guárdalo');
      tocar('seg-save');
      await paso('Y dale su cita');
      await waitFor(() => expect(marca('seg-overdue')).toHaveTextContent('Peor'));
      siguiente();
      await paso('¡Listo, que nadie se quede sin su control!');
      soloElRecorrido('salud_followup');
    });
  });

  describe('Reportes de salud', () => {
    it('sin citas enseña cifras de ejemplo y al salir vuelven las suyas', async () => {
      await empezar('salud_reports');
      await hasta('salud_reports', 'servicios');
      expect(screen.getByText('Cifras de ejemplo')).toBeInTheDocument();
      expect(marca('rsa-services')).toHaveTextContent('Consulta general');
      expect(marca('rsa-overdue')).toHaveTextContent('Carmen López');
    });

    it('con sus propias citas enseña las suyas', async () => {
      limpiar();
      await preparar((ruta) => (ruta.split('?')[0] === '/api/salud/reports'
        ? { ...SIN_CITAS, totals: { ...SIN_CITAS.totals, appointments: 1, completed: 1 }, byService: [{ typeId: 9, name: 'Ortodoncia', charges: 1, serviceValue: 90, cash: 90 }] }
        : VACIA[ruta.split('?')[0]]));
      await empezar('salud_reports');
      await hasta('salud_reports', 'servicios');
      expect(screen.queryByText('Cifras de ejemplo')).toBeNull();
      expect(marca('rsa-services')).toHaveTextContent('Ortodoncia');
      expect(marca('rsa-services')).not.toHaveTextContent('Consulta general');
    });
  });
});
