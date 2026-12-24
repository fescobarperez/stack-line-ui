// Convierte una solicitud aprobada en orden de compra: abre la orden ya llena
// con lo cotizado y la crea en el ERP.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PurchaseOrderModal from './PurchaseOrderModal.jsx';
import { createPurchaseOrder } from '../api/purchasing.js';
import { useBranches, useSuppliers } from '../hooks/useMasters.js';
import { listProducts } from '../api/catalog.js';
import { ordenDesdeSolicitud, payloadOrden } from '../lib/ordenCompra.js';

export default function RfqToOrderModal({ rfq, onDone, onClose, pushToast }) {
  const { t } = useTranslation();
  const { items: suppliers, loading: l1 } = useSuppliers();
  const { items: branches, loading: l2 } = useBranches();
  const [products, setProducts] = useState(null);
  const [busy, setBusy] = useState(false);

  // Lo pedido se busca por nombre en todo el catálogo, artículo por artículo.
  useEffect(() => {
    let vivo = true;
    Promise.all(rfq.items.map((i) => listProducts({ search: i.name })
      .then((r) => (Array.isArray(r) ? r : (r?.content ?? []))).catch(() => [])))
      .then((listas) => { if (vivo) setProducts([...new Map(listas.flat().map((p) => [p.id, p])).values()]); });
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El formulario se llena una sola vez, cuando ya hay con qué comparar.
  if (l1 || l2 || !products) return null;

  const crear = async (orden) => {
    setBusy(true);
    try {
      onDone(await createPurchaseOrder(payloadOrden(orden)));
    } catch (err) {
      pushToast?.(t('purchases.noSePudoCrearLaOc', 'No se pudo crear la OC:') + ' ' + err.message, 'danger');
      setBusy(false);
    }
  };

  return (
    <PurchaseOrderModal suppliers={suppliers} branches={branches} products={products} busy={busy}
      inicial={ordenDesdeSolicitud(rfq, suppliers, products)} onSave={crear} onClose={onClose} />
  );
}
