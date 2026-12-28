import { describe, expect, it } from 'vitest';
import { ordenDesdeSolicitud, payloadOrden } from './ordenCompra.js';

const proveedores = [{ id: 3, name: 'Maderas del Norte', nit: '123456-7' }, { id: 4, name: 'Ferretería Sol', nit: 'CF' }];
const productos = [{ id: 10, sku: 'TAB-1', name: 'Tablón de pino', cost: 80 }];
const rfq = (extra = {}) => ({
  id: 'RFQ-9', projectId: null, supplier: { name: 'MADERAS del norte', nit: '1234567' },
  items: [{ id: 1, name: 'tablon de pino', qty: 4, unitPrice: 0, discount: 0 },
    { id: 2, name: 'Barniz marino', qty: 2.5, unitPrice: 100, discount: 10 }],
  ...extra,
});

describe('ordenDesdeSolicitud', () => {
  it('reconoce al proveedor por NIT y el producto por nombre, sin tildes ni mayúsculas', () => {
    const o = ordenDesdeSolicitud(rfq(), proveedores, productos);
    expect(o.supplierId).toBe('3');
    expect(o.proveedorSinRegistrar).toBe('');
    // Sin precio cotizado se propone el costo del catálogo.
    expect(o.items[0]).toMatchObject({ productId: 10, sku: 'TAB-1', qtyOrdered: 4, unitCost: '80' });
  });

  it('lo que no está en el catálogo queda por elegir, con el precio cotizado y su descuento', () => {
    const o = ordenDesdeSolicitud(rfq(), proveedores, productos);
    expect(o.items[1]).toEqual({ pedido: 'Barniz marino', productId: null, sku: '', name: '', qtyOrdered: 2.5, unitCost: '90', presentacion: null });
  });

  it('dice qué proveedor no está registrado; «CF» no identifica a nadie', () => {
    const o = ordenDesdeSolicitud(rfq({ supplier: { name: 'Nuevo', nit: 'CF' } }), proveedores, productos);
    expect(o).toMatchObject({ supplierId: '', proveedorSinRegistrar: 'Nuevo' });
  });
});

describe('payloadOrden', () => {
  it('manda números y deja nulo lo que no se eligió', () => {
    const p = payloadOrden({ supplierId: '', branchId: '1', projectId: '7', notes: 'x', items: [{ productId: 10, qtyOrdered: '2.5', unitCost: '90' }] });
    expect(p).toMatchObject({ supplierId: null, branchId: 1, projectId: 7, items: [{ productId: 10, qtyOrdered: 2.5, unitCost: 90 }] });
  });
});
