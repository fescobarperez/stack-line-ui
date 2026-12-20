import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { consultarReceptor } from '../api/fel.js';
import { cuiValido, esConsumidorFinal, nitValido, normalizarNit } from '../lib/nit.js';

/**
 * Consulta a la SAT (por medio del certificador) el nombre fiscal de un NIT.
 *
 * - No vuelve a consultar el mismo NIT: salir del campo dos veces no gasta
 *   dos consultas.
 * - Un NIT con el verificador mal se rechaza aquí, sin ir a la red. Un CUI
 *   válido no es error, pero tampoco se consulta: el certificador solo hace NIT.
 * - Si llegan respuestas fuera de orden, gana la del último NIT pedido.
 *
 * `resultado` es lo que devolvió el backend ({ estado, nit, nombre, mensaje })
 * o { estado: 'CONSULTANDO' } mientras espera; null si no hay nada que decir.
 */
export function useConsultaNit() {
  const [resultado, setResultado] = useState(null);
  const ultimo = useRef('');
  const turno = useRef(0);

  const consultar = useCallback(async (nitCrudo) => {
    const nit = normalizarNit(nitCrudo);
    if (!nit || esConsumidorFinal(nit)) {
      ultimo.current = nit;
      turno.current += 1;
      setResultado(null);
      return null;
    }
    if (nit === ultimo.current) return null;
    ultimo.current = nit;
    // Un CUI es válido para facturar, pero el certificador solo consulta NIT.
    if (!nitValido(nit) && cuiValido(nit)) {
      turno.current += 1;
      setResultado(null);
      return null;
    }
    if (!nitValido(nit)) {
      const r = { estado: 'NIT_INVALIDO', nit };
      setResultado(r);
      return r;
    }
    const mio = ++turno.current;
    setResultado({ estado: 'CONSULTANDO', nit });
    try {
      const r = await consultarReceptor(nit);
      if (mio !== turno.current) return null;
      setResultado(r);
      return r;
    } catch (err) {
      if (mio !== turno.current) return null;
      const r = { estado: 'ERROR', nit, mensaje: err.message };
      setResultado(r);
      return r;
    }
  }, []);

  const limpiar = useCallback(() => {
    ultimo.current = '';
    turno.current += 1;
    setResultado(null);
  }, []);

  return { resultado, consultar, limpiar };
}

const mismoNombre = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/**
 * Aviso bajo el campo NIT con lo que dijo la SAT. Sin certificador
 * configurado no dice nada: la consulta es una ayuda, no un requisito.
 */
export function NitHint({ resultado, nombreActual, onUsar }) {
  const { t } = useTranslation();
  if (!resultado) return null;
  const { estado, nombre, mensaje } = resultado;

  if (estado === 'CONSULTANDO') {
    return <div className="nit-hint muted" role="status">{t('nit.checking', 'Consultando la SAT…')}</div>;
  }
  if (estado === 'ENCONTRADO' && nombre) {
    if (mismoNombre(nombre, nombreActual)) {
      return (
        <div className="nit-hint ok" role="status">
          <Icon name="check" size={14} />{t('nit.matches', 'Nombre según la SAT')}
        </div>
      );
    }
    return (
      <div className="nit-hint info" role="status">
        <span>{t('nit.satName', 'SAT:')} <strong>{nombre}</strong></span>
        {onUsar && (
          <button type="button" className="nit-hint-use" onClick={() => onUsar(nombre)}>
            {t('nit.useName', 'Usar este nombre')}
          </button>
        )}
      </div>
    );
  }
  if (estado === 'NO_ENCONTRADO') {
    return <div className="nit-hint warn" role="status">{t('nit.notFound', 'La SAT no tiene registrado ese NIT.')}</div>;
  }
  if (estado === 'NIT_INVALIDO') {
    return <div className="nit-hint error" role="alert">{t('nit.invalid', 'NIT o CUI inválido: revisa el dígito verificador.')}</div>;
  }
  if (estado === 'ERROR') {
    return (
      <div className="nit-hint muted" role="status">
        {mensaje || t('nit.error', 'No se pudo consultar la SAT; escribe el nombre a mano.')}
      </div>
    );
  }
  return null;
}
