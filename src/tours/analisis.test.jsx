import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import PriceLists from '../modules/PriceLists.jsx';
import Projects from '../modules/Projects.jsx';
import Promotions from '../modules/Promotions.jsx';
import Quotes from '../modules/Quotes.jsx';
import Reports from '../modules/Reports.jsx';
import {
  anterior, completo, empezar as empezarEn, escrituras, hasta, lecturas, limpiar, paso, preparar, siguiente, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección Análisis, cada uno sobre su pantalla de verdad. */
const PANTALLAS = { reports: Reports, quotes: Quotes, projects: Projects, promotions: Promotions, pricelists: PriceLists };
const empezar = (id) => empezarEn(id, PANTALLAS[id]);
const yaCumplio = () => waitFor(() => expect(document.querySelector('.tour-ask')).toBeNull());

describe('Recorridos de Análisis', () => {
  beforeEach(() => preparar());
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    const leidos = await completo(id, PANTALLAS[id]);
    // La tasa del IVA y los días de vigencia son ajustes, no datos que se enseñen.
    expect(leidos.filter((ruta) => !ruta.startsWith('/api/settings'))).toEqual([]);
  });

  describe('Cotizaciones', () => {
    it('el total sale de los materiales y la ganancia, y las cuotas suman lo mismo', async () => {
      await empezar('quotes');
      await hasta('quotes', 'lineas');
      fireEvent.click((await screen.findAllByRole('button', { name: 'Carpeta como línea' }))[1]);   // Pintura: 555
      await yaCumplio();
      siguiente();
      await paso('El precio y tu ganancia');
      const [precio] = document.querySelectorAll('[data-tour="quo-lines"] input[type="number"]');
      expect(precio.value).toBe('555');
      fireEvent.change(precio, { target: { value: '600' } });
      fireEvent.change(document.querySelector('[data-tour="quo-profit"] input[type="number"]'), { target: { value: '100' } });
      await yaCumplio();
      siguiente();
      await paso('Créala');
      tocar('quo-create');
      await paso('Ábrela');
      fireEvent.click(await screen.findByText('EJ-COT-3'));
      await paso('De dónde sale el total');
      expect(document.querySelector('[data-tour="quo-total"]')).toHaveTextContent('Total' + 'Q 784.00');   // (600 + 100) más IVA
      siguiente();
      await paso('¿Cómo te lo van a pagar?');
      const plan = within(document.querySelector('[data-tour="quo-plan"]'));
      fireEvent.click(plan.getByRole('button', { name: 'Generar plan' }));
      await yaCumplio();
      expect(plan.getByText('Q 261.34')).toBeInTheDocument();
      expect(plan.getAllByText('Q 261.33')).toHaveLength(2);
      siguiente();
      await paso('Envíasela a tu cliente');
      tocar('quo-send');
      await paso('Cuando te diga que sí');
      tocar('quo-approve');
      await paso('Y por último, factúrala');
      expect(escrituras()).toEqual([]);
    });

    it('«Anterior» desde los materiales deja elegir otro proyecto, y desde ahí no crear nada', async () => {
      await empezar('quotes');
      await hasta('quotes', 'lineas');
      anterior();
      await paso('¿Para qué proyecto es?');
      expect(document.querySelector('[data-tour="quo-tree"]')).toBeNull();
      anterior();
      await paso('Haz una cotización');
      expect(document.querySelector('.modal-backdrop')).toBeNull();
    });
  });

  describe('Reportería', () => {
    const VENTAS = {
      totalSales: 112, totalTickets: 1, avgTicket: 112, trend: [{ date: '2026-12-27', total: 112, tickets: 1 }],
      topProducts: [{ sku: 'P-7', name: 'Puerta real', quantity: 1, total: 112 }],
    };

    it('la empresa que ya vende ve sus cifras, y se salta las compras si no tiene', async () => {
      await preparar((ruta) => (ruta === '/api/reports/sales' ? VENTAS : undefined));
      await empezar('reports');
      expect(await hasta('reports', 'ventas')).toEqual(['periodo', 'reportes', 'ventas']);
      expect(screen.getByText('Puerta real')).toBeInTheDocument();
      expect(screen.queryByText(/práctica|de ejemplo/)).not.toBeInTheDocument();
      expect(await hasta('reports')).toEqual(['ventas', 'detalle', 'margenes', 'proyectos', 'sat', 'exportar']);
      expect(lecturas('/api/reports/sales')).toHaveLength(2);
    });

    it('la que no ha vendido ve un ejemplo, y cada paso abre su reporte', async () => {
      await empezar('reports');
      await hasta('reports', 'compras');
      expect(screen.getByText('Cifras de ejemplo')).toBeInTheDocument();
      expect(screen.getByText('EJ-OC-3')).toBeInTheDocument();
      anterior();
      await paso('Venta por venta');
      expect(await screen.findByText('Detalle de ventas')).toBeInTheDocument();
    });
  });

  describe('Proyectos', () => {
    it('se crea uno y se le agregan materiales tocando la pantalla', async () => {
      await empezar('projects');
      await hasta('projects', 'nuevo');
      tocar('pro-new');
      await paso('¿Qué trabajo es y para quién?');
      const datos = within(document.querySelector('[data-tour="pro-form"]'));
      fireEvent.change(datos.getByPlaceholderText('Ej. Cocina Casa Pérez'), { target: { value: 'Bodega nueva' } });
      fireEvent.focus(datos.getByRole('combobox', { name: 'Cliente' }));
      fireEvent.mouseDown(await screen.findByRole('option', { name: 'Comedor La Esquina' }));
      fireEvent.click(screen.queryByRole('option', { name: 'Comedor La Esquina' }) ?? document.body);
      await yaCumplio();
      siguiente();
      await paso('Créalo');
      tocar('pro-create');
      await paso('Ábrelo');
      fireEvent.click(await screen.findByText('Bodega nueva'));
      await paso('Qué materiales lleva');
      tocar('pro-material');
      await paso('Elige los que vas a usar');
      fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar Bisagra' }));
      await yaCumplio();
      siguiente();
      await paso('Agrégalos');
      tocar('pro-add');
      await paso('Ponle precio');
      const panel = within(document.querySelector('.project-materials-panel'));
      expect(panel.getByText('Bisagra')).toBeInTheDocument();
      expect(document.querySelector('.material-picker-modal')).toBeNull();
      siguiente();
      await paso('¿Cuánto te está dejando?');
      expect(document.querySelector('[data-tour="pro-money"]')).toHaveTextContent('Q 15,890.00');
      expect(escrituras()).toEqual([]);
    });
  });

  describe('Promociones', () => {
    it('sin nombre o sin descuento no sigue, y al pausarla queda en la lista', async () => {
      await empezar('promotions');
      await hasta('promotions', 'nueva');
      tocar('promo-new');
      await paso('¿Qué vas a dar?');
      const [nombre, valor] = document.querySelectorAll('[data-tour="promo-form"] input');
      fireEvent.change(nombre, { target: { value: 'Martes de pintura' } });
      expect(document.querySelector('.tour-ask')).not.toBeNull();
      fireEvent.change(valor, { target: { value: '20' } });
      await yaCumplio();
      siguiente();
      await paso('¿A qué y a quién?');
      expect(screen.getByText(/Paso 2/)).toBeInTheDocument();
      siguiente();
      await paso('¿Desde cuándo y hasta cuándo?');
      expect(screen.getByText(/Paso 3/)).toBeInTheDocument();
      siguiente();
      await paso('Actívala');
      tocar('promo-create');
      await paso('Ábrela');
      fireEvent.click(await screen.findByText('Martes de pintura'));
      await paso('Páusala cuando quieras');
      expect(document.querySelector('.drawer')).toHaveTextContent('20%');
      tocar('promo-pause');
      await paso('Cuál te funciona');
      fireEvent.click(screen.getByRole('button', { name: 'Activas y pausadas (3)' }));
      expect((await screen.findByText('Martes de pintura')).closest('tr')).toHaveTextContent('Pausada');
      expect(escrituras()).toEqual([]);
    });

    it('un 2x1 pide de qué producto es, y «Siguiente» lo elige', async () => {
      await empezar('promotions');
      await hasta('promotions', 'nueva');
      tocar('promo-new');
      await paso('¿Qué vas a dar?');
      fireEvent.click(screen.getByRole('button', { name: /NxM/ }));
      expect(document.querySelector('.tour-ask')).not.toBeNull();
      fireEvent.change(document.querySelector('[data-tour="promo-form"] input'), { target: { value: 'Dos por uno' } });
      await yaCumplio();
      siguiente();
      await paso('¿A qué y a quién?');
      expect(document.querySelector('.tour-ask')).toHaveTextContent('Elige la categoría o el producto');
      siguiente();
      await yaCumplio();
      siguiente();
      await paso('¿Desde cuándo y hasta cuándo?');
      expect(document.querySelector('[data-tour="promo-form"]')).toHaveTextContent('Abarrotes');
      siguiente();
      await paso('Actívala');
      tocar('promo-create');
      await paso('Ábrela');
      expect((await screen.findByText('Dos por uno')).closest('tr')).toHaveTextContent('Activa');
      expect(escrituras()).toEqual([]);
    });
  });

  describe('Listas de precios', () => {
    it('se crea una y se le pone precio propio a un producto, tocando la pantalla', async () => {
      await empezar('pricelists');
      await hasta('pricelists', 'nueva');
      tocar('plist-new');
      await paso('¿Cuánto les rebajas?');
      const [nombre, rebaja] = document.querySelectorAll('[data-tour="plist-form"] input');
      fireEvent.change(nombre, { target: { value: 'Constructoras' } });
      expect(document.querySelector('.tour-ask')).not.toBeNull();
      fireEvent.change(rebaja, { target: { value: '12.5' } });
      await yaCumplio();
      expect(screen.getByText(/Lo que cuesta Q 100.00 sale en Q 87.50/)).toBeInTheDocument();
      siguiente();
      await paso('Guárdala');
      tocar('plist-save');
      await paso('Ábrela');
      fireEvent.click(await screen.findByText('Constructoras'));
      await paso('¿Uno va a otro precio?');
      siguiente();
      await yaCumplio();
      expect(document.querySelector('[data-tour="plist-own"]')).toHaveTextContent('Público Q 65.00 · con la rebaja de la lista Q 56.88');
      siguiente();
      await paso('Guarda el precio');
      tocar('plist-own-save');
      await paso('Siempre se cobra el más bajo');
      expect((await screen.findByText('Q 52.00')).closest('tr')).toHaveTextContent('Café molido');
      expect(escrituras()).toEqual([]);
    });
  });
});
