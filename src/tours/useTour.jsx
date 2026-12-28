// Cuándo sale un recorrido, en qué va y qué se guarda de él.
//
//   bienvenida → pasos (en práctica) → final
//
// Al empezar, la pantalla se vuelve a montar limpia y en práctica; al salir,
// otra vez limpia y de verdad. Por eso no empieza si hay trabajo a medias.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { iniciarPractica } from '../api/client.js';
import { getTours, saveTour } from '../api/tours.js';
import { TourContext } from './TourContext.js';
import TourOverlay from './TourOverlay.jsx';
import { TOURS } from './index.js';

/**
 * @param {object}   p
 * @param {object}   p.session
 * @param {string}   p.route      la pantalla abierta
 * @param {boolean}  p.permitida  si quien entró la puede ver
 * @param {Function} p.pushToast
 * @returns {{ practicando, vuelta, abrir, envolver, recorrido }}
 *   `vuelta` va en la `key` de la pantalla; `envolver` le da a la pantalla cómo publicar su estado.
 */
export function useTour({ session, route, permitida, pushToast }) {
  const { t } = useTranslation();
  const guia = permitida ? TOURS[route] ?? null : null;
  const pantalla = useRef(null);
  const apagar = useRef(null);
  const vistos = useRef(null);   // null = todavía no se pregunta
  // null = cerrado. `pasos` son los que aplican; `i` es -1 en la bienvenida y pasos.length al final.
  const [abierto, setAbierto] = useState(null);
  const [vuelta, setVuelta] = useState(0);
  const practicando = Boolean(abierto?.practica);

  const terminarPractica = useCallback(() => {
    if (!apagar.current) return;
    apagar.current();
    apagar.current = null;
    setVuelta((v) => v + 1);
  }, []);

  // Al cambiar de pantalla o cerrar sesión se deja sin anotar: no lo vio completo ni lo omitió.
  useEffect(() => () => {
    apagar.current?.();
    apagar.current = null;
    setAbierto(null);
  }, [route]);

  // La primera vez sale solo.
  const id = guia?.id;
  useEffect(() => {
    if (!id) return undefined;
    let vivo = true;
    const ofrecer = async () => {
      if (!vistos.current) {
        const r = await getTours();
        vistos.current = { activos: r?.enabled === true, por: new Map((r?.seen ?? []).map((s) => [s.tour, s.version])) };
      }
      const { activos, por } = vistos.current;
      // Si ya empezó a trabajar mientras llegaba la respuesta, no se le interrumpe.
      if (!vivo || !activos || (por.get(id) ?? 0) >= TOURS[id].version || pantalla.current?.busy !== false || TOURS[id].ocupada?.(pantalla.current)) return;
      setAbierto((a) => a ?? { i: -1, pasos: [] });
    };
    // Sin respuesta no sale solo; la ayuda lo sigue abriendo.
    ofrecer().catch(() => {});
    return () => { vivo = false; };
  }, [id]);

  const anotar = useCallback((status, lastStep = null) => {
    vistos.current?.por.set(guia.id, guia.version);
    // Si no se pudo guardar volverá a salir otro día: no vale un aviso de error.
    saveTour(guia.id, { version: guia.version, status, lastStep }).catch(() => {});
  }, [guia]);

  const abrir = useCallback(() => {
    if (!guia) { pushToast(t('tour.none', 'Esta pantalla todavía no tiene un recorrido guiado.')); return; }
    if (pantalla.current?.busy || guia.ocupada?.(pantalla.current ?? {})) { pushToast(t(...guia.ocupado)); return; }
    setAbierto((a) => a ?? { i: -1, pasos: [] });
  }, [guia, pushToast, t]);

  const empezar = () => {
    const p = pantalla.current ?? {};
    // Al repetir, la pantalla es la de la práctica: lo que se decidió la primera vez sigue valiendo.
    const conEjemplos = abierto.practica ? abierto.conEjemplos : Boolean(p.sinDatos);
    const pasos = abierto.practica ? abierto.pasos : guia.pasos.filter((x) => !x.si || conEjemplos || x.si(p));
    terminarPractica();
    // Sin lo de la vuelta anterior: la pantalla nueva publica lo suyo al montarse.
    pantalla.current = null;
    // La práctica anota lo que ya se hizo (anular, emitir): se sabe antes de que la pantalla vuelva a cargar.
    const logra = (que) => { pantalla.current = { ...pantalla.current, [que]: true }; };
    apagar.current = iniciarPractica(guia.practica({ session, t, conEjemplos, logra }));
    setVuelta((v) => v + 1);
    setAbierto({ i: 0, practica: true, conEjemplos, pasos });
  };

  const omitir = () => {
    const paso = abierto.pasos[abierto.i];
    terminarPractica();
    anotar('skipped', paso?.id);
    setAbierto(null);
  };

  const ir = (i) => {
    setAbierto({ ...abierto, i });
    // El final se ve sobre lo que dejó la práctica, que se apaga al cerrarlo.
    if (i === abierto.pasos.length) anotar('completed');
  };

  const cerrarFinal = () => { terminarPractica(); setAbierto(null); };

  return {
    practicando,
    vuelta,
    abrir,
    envolver: (hijos) => <TourContext.Provider value={pantalla}>{hijos}</TourContext.Provider>,
    recorrido: guia && abierto && (
      <TourOverlay guia={guia} pasos={abierto.pasos} i={abierto.i} pantalla={pantalla} conEjemplos={abierto.conEjemplos}
        onEmpezar={empezar} onIr={ir} onOmitir={omitir} onCerrar={cerrarFinal} />
    ),
  };
}
