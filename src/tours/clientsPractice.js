// Unos clientes de ejemplo y dos prospectos sin atender. Se registra un cliente
// y se convierte un prospecto: a nadie se le escribe ni se guarda nada.
import { carteraDePractica } from './carteraPractice.js';
import { hace, pagina } from './practice.js';

export function practicaClients({ t, logra }) {
  const cartera = carteraDePractica({ t, logra });
  const lista = { id: -1, name: t('tour.pricelists.sampleWholesale', 'Mayorista'), percentOff: 10, active: true, clients: 1, ownPrices: 0 };
  const prospectos = [
    {
      id: -1, source: 'tino_whatsapp', name: 'Ana Morales', companyName: t('tour.clients.sampleRestaurant', 'Restaurante El Patio'), phone: '5555-0142', email: null,
      interest: t('tour.clients.sampleInterest', 'Pedido mensual'), message: t('tour.clients.sampleMessage', '¿A cómo me dejan el café y el aceite si les compro cada mes?'),
      wantsDemo: false, status: 'nuevo', createdAt: hace(40), clientId: null, clientName: null,
    },
    {
      id: -2, source: 'web_form', name: 'Luis Ortiz', companyName: null, phone: null, email: 'luis@example.com',
      interest: t('tour.clients.sampleInterest2', 'Entrega a domicilio'), message: null,
      wantsDemo: false, status: 'contactado', createdAt: hace(60 * 26), clientId: null, clientName: null,
    },
  ];

  return (pedido) => {
    const { path, method, body } = pedido;
    const ruta = path.split('?')[0];
    if (method === 'GET' && ruta === '/api/leads') return pagina(prospectos.map((p) => ({ ...p })));
    if (method === 'GET' && ruta === '/api/salud/patients/lookup') return [];
    if (method === 'GET' && ruta === '/api/price-lists') return [lista];
    if (method === 'POST' && ruta === '/api/clients') {
      const nuevo = cartera.agregar({ ...body, priceList: body.priceListId ? { id: lista.id, name: lista.name, applies: true } : null });
      logra('registrado');
      return nuevo;
    }
    const uno = method === 'PATCH' && prospectos.find((p) => ruta === `/api/leads/${p.id}/status`);
    if (!uno) return cartera.responde(pedido);
    Object.assign(uno, { status: body.status, clientId: body.clientId ?? null, clientName: cartera.cliente(body.clientId)?.name ?? null });
    if (body.status === 'convertido') logra('convertido');
    return { ...uno };
  };
}
