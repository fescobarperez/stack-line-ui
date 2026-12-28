// Lo que se ve de un recorrido: la pantalla oscura con la luz sobre el paso
// actual, y la tarjeta de Tino con Omitir, Anterior y Siguiente.
//
// Fuera de la luz no se puede tocar nada; dentro, se usa la pantalla de verdad.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import TinoCharacter from '../assistant/TinoCharacter.jsx';
import { huecoDe, juntos, loTapa, lugarDe, mismoHueco, visibleEn } from './geometry.js';

/** Si lo que hay que iluminar no aparece en este tiempo, la tarjeta sale igual, sin luz. */
const SIN_LUZ_MS = 1500;
const AVANZA_MS = 180;
const PRACTICA = ['tour.practice', 'Modo práctica · nada se guarda'];
/** Lo que se abre encima de la pantalla. Una ventana va sobre el panel lateral. */
const VENTANAS = '.modal-overlay, .modal-backdrop, .confirm-overlay';
const PANEL = '.drawer';

const seVe = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const buscar = (id) => [...document.querySelectorAll(`[data-tour="${id}"]`)].find(seVe) ?? null;
/** Si hay algo encima de `el`: mientras esté, el recorrido espera. */
const estaTapado = (el) => {
  const ventanas = [...document.querySelectorAll(VENTANAS)];
  const encima = ventanas.length ? ventanas : [...document.querySelectorAll(PANEL)];
  return encima.some((v) => !(el && v.contains(el)));
};
/** Lo que se ve del elemento: en una ventana con mucho contenido, sin lo que queda detrás de su pie. */
const aLaVista = (el) => visibleEn(el.getBoundingClientRect(), el.closest('.modal-body, .drawer-body')?.getBoundingClientRect());
const ventana = () => ({ ancho: window.innerWidth, alto: window.innerHeight });
const escribiendo = (el) => Boolean(el?.closest?.('input, textarea, select, [contenteditable="true"]'));

export default function TourOverlay({ guia, pasos, i, pantalla, conEjemplos, onEmpezar, onIr, onOmitir, onCerrar }) {
  const paso = pasos[i];
  if (paso) {
    return <Paso key={paso.id} pasos={pasos} i={i} pantalla={pantalla} onIr={onIr} onOmitir={onOmitir}
      cinta={guia.cinta ? guia.cinta(conEjemplos) : PRACTICA} />;
  }
  return i < 0
    ? <Bienvenida guia={guia} onEmpezar={onEmpezar} onOmitir={onOmitir} />
    : <Final guia={guia} onRepetir={onEmpezar} onCerrar={onCerrar} />;
}

/** Escape cierra; el foco entra al diálogo y no se va a lo que quedó atrás. */
function Centro({ children, onEscape }) {
  const caja = useRef(null);
  const escape = useRef(onEscape);
  useEffect(() => { escape.current = onEscape; });
  useEffect(() => {
    caja.current?.querySelector('.btn.accent')?.focus();
    const tecla = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); escape.current(); return; }
      if (e.key !== 'Tab') return;
      const botones = [...caja.current.querySelectorAll('button')];
      const n = botones.indexOf(document.activeElement);
      e.preventDefault();
      botones[(n + (e.shiftKey ? -1 : 1) + botones.length) % botones.length]?.focus();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);
  return (
    <div className="tour tour-center">
      <div className="tour-welcome" ref={caja} role="dialog" aria-modal="true" aria-labelledby="tour-title">{children}</div>
    </div>
  );
}

function Bienvenida({ guia, onEmpezar, onOmitir }) {
  const { t } = useTranslation();
  const { titulo, texto, dura } = guia.bienvenida;
  return (
    <Centro onEscape={onOmitir}>
      <TinoCharacter pose="hello" size={132} />
      <h2 id="tour-title" className="headline-small">{t(...titulo)}</h2>
      <p className="body-large">{t(...texto)}</p>
      {dura && <span className="tour-time label-medium"><Icon name="clock" size={16} />{t(...dura)}</span>}
      <div className="tour-buttons">
        <Button variant="ghost" onClick={onOmitir}>{t('tour.skip', 'Omitir')}</Button>
        <Button variant="accent" size="lg" onClick={onEmpezar}>{t('tour.start', 'Empezar')}</Button>
      </div>
    </Centro>
  );
}

function Final({ guia, onRepetir, onCerrar }) {
  const { t } = useTranslation();
  const { titulo, texto, boton } = guia.final;
  return (
    <Centro onEscape={onCerrar}>
      <TinoCharacter pose="done" size={132} />
      <h2 id="tour-title" className="headline-small">{t(...titulo)}</h2>
      <p className="body-large">{t(...texto)}</p>
      <div className="tour-buttons">
        <Button variant="ghost" onClick={onRepetir}>{t('tour.repeat', 'Repetir')}</Button>
        <Button variant="accent" size="lg" onClick={onCerrar}>{t(...boton)}</Button>
      </div>
    </Centro>
  );
}

function Paso({ pasos, i, pantalla, cinta, onIr, onOmitir }) {
  const { t } = useTranslation();
  const paso = pasos[i];
  const tarjeta = useRef(null);
  const [hueco, setHueco] = useState(null);
  const [sinLuz, setSinLuz] = useState(false);
  const [espera, setEspera] = useState(false);          // hay una ventana encima que no es del paso
  const [cumplido, setCumplido] = useState(!paso.hecho);
  const [lugar, setLugar] = useState(null);
  const [espacio, setEspacio] = useState(0);
  // El bucle y el teclado usan siempre lo último sin tener que reiniciarse.
  const ir = useRef(onIr);
  useEffect(() => { ir.current = onIr; });

  // Sigue al elemento y nota cuándo se cumplió el paso. Va cuadro a cuadro
  // porque la pantalla se mueve por su cuenta: desplaza, cambia de vista, abre.
  useEffect(() => {
    const estado = () => pantalla.current ?? {};
    const numero = (id) => pasos.findIndex((x) => x.id === id);
    let cuadro = 0;
    let avanza = 0;
    let ultimo = null;
    let entro = false;
    let desplazado = false;
    let desde = performance.now();
    // Al volver a un paso ya cumplido no se salta solo: se avanza con «Siguiente».
    let yaEstaba = false;

    const mirar = () => {
      cuadro = requestAnimationFrame(mirar);
      const p = estado();
      // Recién montada, la pantalla tarda un cuadro en publicar lo suyo.
      if (p.busy === undefined) return;
      if (!entro) {
        entro = true;
        yaEstaba = Boolean(paso.hecho?.(p));
        if (paso.ver) p.ver?.(paso.ver);
        paso.al?.(p);
        return;
      }
      const hecho = Boolean(paso.hecho?.(p));
      if (!hecho) yaEstaba = false;
      if (hecho && !paso.espera && !yaEstaba) {
        cancelAnimationFrame(cuadro);
        avanza = setTimeout(() => ir.current(i + 1), AVANZA_MS);
        return;
      }
      setCumplido(!paso.hecho || hecho);

      const el = buscar(paso.donde);
      const tapado = estaTapado(el);
      setEspera(tapado);
      if (tapado) { desde = performance.now(); return; }
      // Quitó el producto o cerró el cobro: se regresa a donde se hace.
      if (paso.sin && !hecho && !paso.sin.cuando(p)) {
        cancelAnimationFrame(cuadro);
        ir.current(numero(paso.sin.paso));
        return;
      }
      const fin = el && paso.hasta ? buscar(paso.hasta) : null;
      if (el && !desplazado) {
        desplazado = true;
        const { top, bottom } = juntos(el.getBoundingClientRect(), fin?.getBoundingClientRect());
        fin?.scrollIntoView?.({ block: 'nearest' });
        // Lo que no cabe entero se ve desde el principio.
        el.scrollIntoView?.({ block: bottom - top > window.innerHeight * 0.7 ? 'start' : 'nearest' });
      }
      if (el) desde = performance.now();
      setSinLuz(!el && performance.now() - desde > SIN_LUZ_MS);
      const nuevo = el ? huecoDe(juntos(aLaVista(el), fin && aLaVista(fin)), ventana(), paso.aire) : null;
      if (!mismoHueco(ultimo, nuevo)) { ultimo = nuevo; setHueco(nuevo); }
    };
    cuadro = requestAnimationFrame(mirar);
    return () => { cancelAnimationFrame(cuadro); clearTimeout(avanza); };
  }, [paso, pasos, i, pantalla]);

  const visible = !espera && (hueco || sinLuz);
  useLayoutEffect(() => {
    if (!visible || !tarjeta.current) return;
    const { offsetWidth: w, offsetHeight: h } = tarjeta.current;
    const donde = lugarDe(hueco, { w, h }, ventana());
    setLugar(donde);
    // Lo muy alto queda en parte bajo la tarjeta. Se conserva hasta el final
    // del paso: si no, al bajar dejaría de hacer falta y la pantalla saltaría.
    if (hueco && !paso.soloVer && loTapa(hueco, donde, { w, h })) setEspacio(h + 28);
  }, [visible, hueco, cumplido, paso.soloVer]);

  // Ese espacio al final de la pantalla deja bajar para usar lo que quedó tapado.
  useEffect(() => {
    if (!espacio) return undefined;
    const raiz = document.documentElement;
    raiz.style.setProperty('--tour-room', `${espacio}px`);
    raiz.dataset.tourRoom = '';
    return () => { raiz.style.removeProperty('--tour-room'); delete raiz.dataset.tourRoom; };
  }, [espacio]);

  // Al salir la tarjeta, el foco va a ella salvo que ya esté en lo iluminado
  // (el buscador, el monto): ahí se quiere seguir escribiendo.
  const colocada = Boolean(visible && lugar);
  useEffect(() => {
    if (!colocada) return;
    const escribe = [paso.donde, paso.hasta].some((id) => id && buscar(id)?.contains(document.activeElement));
    if (!escribe) tarjeta.current?.focus({ preventScroll: true });
  }, [colocada, paso.donde, paso.hasta]);

  const siguiente = () => {
    if (cumplido) onIr(i + 1);
    else paso.ayuda(pantalla.current ?? {});
  };
  const puedeVolver = i > 0 && !paso.sinAnterior;
  const anterior = () => {
    if (!puedeVolver) return;
    paso.volver?.(pantalla.current ?? {});
    onIr(i - 1);
  };
  const teclas = useRef(null);
  useEffect(() => {
    teclas.current = (e) => {
      if (!visible || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') { e.stopPropagation(); onOmitir(); return; }
      if (escribiendo(e.target)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); siguiente(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); anterior(); }
    };
  });
  useEffect(() => {
    const tecla = (e) => teclas.current?.(e);
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  const aviso = cinta && (
    <div className="tour-practice label-medium" role="status">
      <Icon name="school" size={16} />{t(...cinta)}
    </div>
  );
  // Con una ventana encima se deja usarla; el paso sigue al cerrarla.
  if (espera) return <div className="tour">{aviso}</div>;
  // Mientras no hay qué iluminar tampoco se puede tocar: sería fuera del paso.
  if (!visible) return <div className="tour tour-block">{aviso}</div>;

  const h = hueco;
  const conTecla = paso.tecla && pantalla.current?.teclado;
  return (
    <div className="tour">
      {h ? (
        <>
          <div className="tour-light" style={{ left: h.x, top: h.y, width: h.w, height: h.h }} data-ask={!cumplido || undefined} />
          {paso.soloVer && <i className="tour-shield" style={{ left: h.x, top: h.y, width: h.w, height: h.h }} />}
          <i className="tour-shield" style={{ left: 0, top: 0, right: 0, height: h.y }} />
          <i className="tour-shield" style={{ left: 0, top: h.y + h.h, right: 0, bottom: 0 }} />
          <i className="tour-shield" style={{ left: 0, top: h.y, width: h.x, height: h.h }} />
          <i className="tour-shield" style={{ left: h.x + h.w, top: h.y, right: 0, height: h.h }} />
        </>
      ) : <i className="tour-shield tour-dark" />}
      {aviso}
      <div className="tour-card" ref={tarjeta} tabIndex={-1} role="dialog" aria-labelledby="tour-title" aria-describedby="tour-text"
        data-side={lugar?.lado} data-ready={lugar ? '' : undefined} style={lugar ? { left: lugar.left, top: lugar.top } : undefined}>
        <div className="tour-head">
          <div className="tour-tino"><TinoCharacter pose={paso.falta ? 'hello' : 'idle'} size={64} /></div>
          <div>
            <div className="tour-count label-small">{t('tour.count', 'Paso {{n}} de {{total}}', { n: i + 1, total: pasos.length })}</div>
            <h3 id="tour-title" className="title-medium">{t(...paso.titulo)}{conTecla && <kbd className="pos-kbd">{paso.tecla}</kbd>}</h3>
            <p id="tour-text" className="body-medium">{t(...paso.texto)}</p>
          </div>
        </div>
        {!cumplido && <div className="tour-ask label-large"><Icon name="touch_app" size={20} />{t(...paso.falta)}</div>}
        <div className="tour-progress" aria-hidden="true">
          {pasos.map((x, n) => <span key={x.id} data-state={n < i ? 'done' : n === i ? 'now' : undefined} />)}
        </div>
        <div className="tour-buttons">
          <Button size="sm" variant="ghost" className="tour-skip" onClick={onOmitir}>{t('tour.skip', 'Omitir')}</Button>
          {puedeVolver && <Button size="sm" onClick={anterior}>{t('tour.previous', 'Anterior')}</Button>}
          {/* En los pasos que piden hacer algo, «Siguiente» lo hace por la persona. */}
          <Button size="sm" variant="accent" onClick={siguiente}>{t('tour.next', 'Siguiente')}</Button>
        </div>
      </div>
    </div>
  );
}
