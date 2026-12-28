// Quien ya tiene registros ve los suyos: aquí no se guarda nada. Quien no,
// vería la pantalla vacía: se le arma un día de ejemplo. Los id van en negativo.
import { ejemplos, hace, pagina } from './practice.js';

export function practicaAudit({ session, t, conEjemplos }) {
  if (!conEjemplos) return () => undefined;
  const n = ejemplos(t);
  const yo = session.user.name;
  const cajera = t('tour.audit.sampleCashier', 'Caja de la mañana');
  const registros = [
    [2, cajera, 'pos', 'sale_created', 'success', t('tour.audit.sampleSale', 'Venta a {{client}} por Q 184.00', { client: n.tienda }), 'EJ-FAC-0031'],
    [9, yo, 'inventory', 'stock_adjusted', 'warning', t('tour.audit.sampleAdjust', 'Ajuste de {{product}}: −2 por producto dañado', { product: n.aceite }), 'EJ-0008'],
    [16, yo, 'clients', 'crear', 'info', t('tour.audit.sampleClient', 'Se creó el cliente {{client}}', { client: n.comedor }), 'EJ-CLI-012', true],
    [24, cajera, 'pos', 'sale_cancelled', 'danger', t('tour.audit.sampleVoid', 'Venta anulada: se cobró dos veces'), 'EJ-FAC-0029'],
    [41, cajera, 'cash', 'cash_opened', 'info', t('tour.audit.sampleCash', 'Caja abierta con Q 500.00'), null],
    [43, cajera, 'auth', 'login', 'info', t('tour.audit.sampleLogin', 'Entró al sistema'), null],
  ].map(([minutos, userName, module, action, severity, description, entityRef, viaAgent = false], i) => ({
    id: -1 - i, occurredAt: hace(minutos), userId: userName === yo ? -1 : -2, userName, module, action, severity, description, entityRef,
    branchId: null, ipAddress: null, viaAgent, agentConversation: null, agentTool: null,
  }));

  return ({ path, method }) => (method === 'GET' && path.split('?')[0] === '/api/audit-log' ? pagina(registros) : undefined);
}
