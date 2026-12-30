// Stackline — Datos del cliente entre la ficha y el ERP.
//
// La ficha manda todos sus campos en cada guardado: un campo que se muestra y
// no se envía se pierde sin avisar (así se perdían las notas internas).

const texto = (v) => (v ?? '').trim() || null;

/** Lo que edita la ficha, a partir del cliente del ERP. Sin nulos: son inputs controlados. */
export function fichaDeCliente(c = {}) {
  return {
    name: c.name ?? '', nit: c.nit ?? 'CF', clientType: c.clientType || 'CF',
    address: c.address ?? '', phone: c.phone ?? '', email: c.email ?? '',
    creditLimit: String(c.creditLimit ?? 0), paymentTerms: String(c.paymentTerms ?? 0),
    status: c.status || 'active', birthDate: c.birthDate ?? '', notes: c.notes ?? '',
    priceListId: c.priceList ? String(c.priceList.id) : '',
  };
}

/** Lo que se guarda. El saldo inicial no va: la ficha no lo muestra y el ERP lo conserva. */
export function datosDeCliente(f) {
  return {
    name: f.name.trim(), nit: texto(f.nit), clientType: f.clientType || 'CF',
    address: texto(f.address), phone: texto(f.phone), email: texto(f.email),
    creditLimit: parseFloat(f.creditLimit) || 0,
    paymentTerms: parseInt(f.paymentTerms, 10) || 0,
    status: f.status || 'active',
    // Vacíos y no nulos: nulo significa «déjalo como estaba» y no se podrían borrar.
    notes: f.notes ?? '', birthDate: f.birthDate || '',
    // 0 = sin lista: paga el precio público.
    priceListId: Number(f.priceListId) || 0,
  };
}

/** La ficha de un cliente nuevo con lo que ya dijo el prospecto. */
export function fichaDeProspecto(l, t) {
  const notas = [
    l.companyName && t('leads.noteContact', 'Contacto: {{name}}', { name: l.name }),
    l.interest && t('leads.noteInterest', 'Interés: {{interest}}', { interest: l.interest }),
    l.message,
  ].filter(Boolean);
  return fichaDeCliente({ name: l.companyName || l.name, phone: l.phone, email: l.email, notes: notas.join('\n') });
}

/**
 * Qué parte de su límite usaría el cliente con una venta al crédito, en %.
 * Se calcula igual que en el ERP (ClientCreditPolicy). null si no tiene límite.
 */
export function usoDelCredito(cliente, total) {
  const limite = Number(cliente?.creditLimit) || 0;
  if (limite <= 0) return null;
  return Number(((((Number(cliente.balance) || 0) + total) / limite) * 100).toFixed(3));
}

/** Enlace de WhatsApp de un teléfono; a los de 8 dígitos les falta el 502. null si no parece uno. */
export function enlaceWhatsApp(telefono) {
  const d = String(telefono ?? '').replace(/\D/g, '');
  if (d.length < 8) return null;
  return `https://wa.me/${d.length === 8 ? `502${d}` : d}`;
}
