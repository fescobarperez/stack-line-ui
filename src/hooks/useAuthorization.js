// Stackline — Hook de autorizaciones
//
// Punto único de entrada para cualquier módulo que necesite una aprobación.
// El llamador no sabe si se resolverá con PIN en sitio o por bandeja: eso lo
// decide el tipo configurado en el backend.
//
//   const { require: requireAuth, dialog } = useAuthorization();
//
//   const auth = await requireAuth({
//     type: 'pos_discount', branchId,
//     amount: descManual, percent: descManualPct,
//     payload: { items },
//   });
//   if (!auth.granted) return;      // rechazada o cancelada
//   // ...continuar; auth.id es la autorización para adjuntar al documento
//
// `dialog` es el nodo del diálogo de PIN: se monta una vez en el módulo.
//
// Si la operación puede fallar después de autorizada (una venta sin
// existencias, por ejemplo), el módulo la guarda con `conservar(auth)` y
// reintentar lo mismo no vuelve a pedir la contraseña. Al completarse, o al
// abandonarla, `olvidar()`: una autorización vale para una sola operación.
import { useCallback, useRef, useState } from 'react';
import { evaluateAuthorization, createAuthorization } from '../api/authorizations.js';
import { usePendingAuthorizations } from './useOperations.js';

// Lo que vio el superior al autorizar. Si algo de esto cambia (el monto, los
// productos, el cliente o el nivel que se exige), ya es otra autorización.
const claveDe = (req, nivel) => JSON.stringify([
  req.type, req.branchId ?? null, req.amount ?? null, req.currency ?? null,
  req.percent ?? null, req.reference ?? null, req.payload ?? null, nivel ?? null,
]);

export function useAuthorization() {
  // Solicitud en curso pendiente de credencial, con su resolve() en espera.
  const [prompt, setPrompt] = useState(null);
  // Concedidas que todavía no respaldan ninguna operación, por tipo: { id, clave }.
  // Una factura de proyecto puede llevar dos: la del contrato y la del crédito.
  const sinUsar = useRef({});

  const require = useCallback(async (req) => {
    const { type, branchId, amount, currency, percent, payload, reference } = req;

    // 1. El consumidor nunca decide si hace falta: pregunta al motor.
    const check = await evaluateAuthorization({ type, branchId, amount, currency, percent });
    if (!check.required) return { granted: true, id: null, skipped: true };

    const clave = claveDe(req, check.levelName);
    if (sinUsar.current[type]?.clave === clave) {
      return { granted: true, id: sinUsar.current[type].id, type, clave, reused: true };
    }

    const body = {
      type, branchId, amount, currency, percent, reference,
      payload: payload ? JSON.stringify(payload) : '{}',
    };

    // 2. Modo bandeja: queda pendiente y el módulo no puede continuar ahora.
    if (check.resolutionMode === 'tray') {
      const created = await createAuthorization(body);
      // Sube el contador del escudo en cuanto entra a la bandeja.
      usePendingAuthorizations.refresh();
      return { granted: false, pending: true, id: created.id, level: check.levelName };
    }

    // 3. Modo PIN (o 'both'): se pide credencial de un superior aquí mismo.
    return new Promise((resolve) => {
      setPrompt({
        level: check.levelName,
        solicitud: { type, percent },
        onSubmit: async (email, password, motivo) => {
          const created = await createAuthorization({
            ...body, approverEmail: email, approverPassword: password, approverComment: motivo || null,
          });
          setPrompt(null);
          resolve({ granted: created.status === 'approved', id: created.id, type, clave, request: created });
        },
        onCancel: () => { setPrompt(null); resolve({ granted: false, cancelled: true }); },
      });
    });
  }, []);

  const conservar = useCallback((auth) => {
    if (auth?.granted && auth.id && auth.clave) sinUsar.current[auth.type] = { id: auth.id, clave: auth.clave };
  }, []);
  const olvidar = useCallback(() => { sinUsar.current = {}; }, []);

  return { require, prompt, conservar, olvidar };
}

export default useAuthorization;
