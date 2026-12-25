// La empresa del código que se escribe en el login: confirma que existe y en qué
// ambiente se está entrando, antes de mandar la contraseña. Es solo una ayuda:
// si el ERP no contesta o pide esperar, no se muestra nada y se puede entrar igual.
import { useEffect, useState } from 'react';
import { lookupCompany } from '../api/auth.js';

const PAUSA = 500;
const NADA = { company: null, notFound: false };

export function useCompanyLookup(rawCode) {
  // El mismo código que manda login(), para que los dos busquen lo mismo.
  const code = rawCode.trim().toUpperCase();
  const [result, setResult] = useState({ code: '', ...NADA });

  useEffect(() => {
    if (!code) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      lookupCompany(code, { signal: controller.signal })
        .then((company) => { if (!controller.signal.aborted) setResult({ code, company, notFound: false }); })
        .catch((e) => { if (!controller.signal.aborted) setResult({ code, company: null, notFound: e.status === 404 }); });
    }, PAUSA);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [code]);

  // Una respuesta solo vale para el código que la pidió.
  return code && result.code === code ? result : NADA;
}
