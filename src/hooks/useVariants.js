// Hook de variantes de producto. Un "grupo" = un producto del catálogo con sus
// variantes. Todo sale de /api/product-variants. Backend real.
import { useState, useEffect, useCallback } from 'react';
import { listVariants } from '../api/wave2.js';
import i18n from 'i18next';

function mapVariant(v) {
  return {
    id: v.id,
    sku: v.sku || '',
    label: v.attributeValue || '',
    price: Number(v.price || 0),
    cost: Number(v.cost || 0),
    stock: Number(v.stock || 0),
    min: Number(v.minStock || 0),
    active: v.active !== false,
  };
}

function rows(page) {
  return Array.isArray(page) ? page : (page?.content ?? []);
}

export function useVariants() {
  const [state, setState] = useState({ groups: [], categories: [], loading: true, error: null });
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const variants = await listVariants();

      const map = new Map();
      for (const v of rows(variants)) {
        const pid = v.productId;
        if (!map.has(pid)) {
          const categoria = v.categoryName || '';
          map.set(pid, {
            id: 'p' + pid,
            productId: pid,
            name: v.productName || (i18n.t('common.product', 'Producto') + ' ' + pid),
            brand: categoria,
            cat: categoria.toLowerCase(),
            catLabel: categoria || '—',
            attrType: v.attributeType || 'tamaño',
            variants: [],
          });
        }
        map.get(pid).variants.push(mapVariant(v));
      }
      const groups = [...map.values()];
      const categories = [...new Set(groups.map((g) => g.cat).filter(Boolean))];
      setState({ groups, categories, loading: false, error: null });
    } catch (err) {
      setState({ groups: [], categories: [], loading: false, error: err });
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
