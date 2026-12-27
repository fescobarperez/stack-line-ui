// Stackline — Una consulta al ERP que depende de un filtro
//
// Al cambiar el filtro se vuelve a pedir. Si la respuesta del filtro anterior
// llega después que la del nuevo, se descarta: la pantalla, y lo que se exporta
// desde ella, dirían unas fechas sobre los datos de otras. Mientras carga, `data`
// conserva lo anterior y `loading` avisa.
//
//   useConsulta(useCallback(() => getDashboard(days), [days]), EMPTY)
//
// `vacio` es lo que hay antes de la primera respuesta y cuando falla; va en una
// constante, no se arma en cada render.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useConsulta(pedir, vacio = null) {
  const [state, setState] = useState({ data: vacio, loading: true, error: null });
  const vigente = useRef(0);

  const reload = useCallback(async () => {
    const turno = ++vigente.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await pedir();
      if (turno === vigente.current) setState({ data, loading: false, error: null });
    } catch (error) {
      if (turno === vigente.current) setState({ data: vacio, loading: false, error });
    }
  }, [pedir, vacio]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
