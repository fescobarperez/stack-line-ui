// Se busca, se registra un paciente y se abre un expediente con historia. Los
// expedientes son de ejemplo: en la bitácora de los de verdad no queda nada.
import { addDays, toInstant, todayGt } from '../lib/agenda.js';
import { CARMEN, DOCTORA, clinicaDePractica, controlesDeEjemplo } from './clinicaPractice.js';

export function practicaPatients({ t, session, logra }) {
  const clinica = clinicaDePractica({ t, session });
  const { profesionales, tipos, puede } = clinica;
  const dia = (dias, hora = '12:00') => toInstant(addDays(todayGt(), dias), hora);
  const datos = new Map();   // lo que se escribió de cada paciente nuevo
  let ultimo = null;

  const datosClinicos = (id) => (id !== CARMEN.id ? {} : {
    bloodType: 'O+', alerts: t('tour.patients.sampleAlert', 'Toma anticoagulante'),
    allergies: [{ kind: 'medicamento', allergen: t('tour.patients.sampleAllergen', 'Penicilina'), reaction: t('tour.patients.sampleReaction', 'Ronchas y falta de aire'), severity: 'severa' }],
    history: [{ kind: 'cronica', description: t('tour.clinic.pressure', 'Presión alta'), cie10Code: 'I10', occurred: '2015' }],
    medications: [['Losartán', '50 mg'], ['Warfarina', '5 mg']]
      .map(([name, dose]) => ({ name, dose, frequency: t('tour.patients.sampleFrequency', 'Una vez al día') })),
    vaccines: [],
  });

  const expediente = (p) => {
    const { client = {}, patient = {}, clinical } = datos.get(p.id) ?? {};
    const clinicalVisible = puede('clinical_record', 'ver');
    return {
      client: {
        id: p.id, name: p.name, nit: p.nit, phone: p.phone, email: p.email, address: null,
        clientType: 'CF', creditLimit: 0, paymentTerms: 0, openingBalance: 0, status: 'active', ...client,
      },
      patient: {
        docType: p.docType, docNumber: p.docNumber, preferredName: null, birthDate: p.birthDate, sex: p.sex, nationality: 'Guatemalteca',
        reminderChannel: 'whatsapp', acceptsMessages: true, primaryProfessionalId: DOCTORA, specialtyData: {}, ...patient,
        id: p.id, recordNumber: p.recordNumber, age: p.age, status: p.status, createdAt: datos.has(p.id) ? new Date().toISOString() : dia(-400),
      },
      guardians: p.payer ? [{ ...p.payer, relationship: t('tour.clinic.mother', 'Madre'), legalGuardian: true, payer: true }] : [],
      emergencyContacts: patient.emergencyContacts ?? [], consents: [],
      clinicalVisible, clinical: clinicalVisible ? clinical ?? datosClinicos(p.id) : null,
    };
  };

  const consulta = (id, dias, resto) => ({
    id, appointmentId: id - 100, status: 'firmada', createdAt: dia(dias), signedAt: dia(dias), professionalId: DOCTORA, professionalName: profesionales[0].name,
    caseId: -1, dxCode: 'I10', dxDescription: t('tour.clinic.pressure', 'Presión alta'), vitals: {}, ...resto,
  });
  const historia = () => {
    const { patientId, ...control } = controlesDeEjemplo(t, puede).find((c) => c.patientId === CARMEN.id);
    return {
      drafts: [],
      cases: [{
        id: -1, title: t('tour.clinic.pressure', 'Presión alta'), status: 'abierto', openedAt: dia(-120), closedAt: null, outcome: null,
        followUps: [{ ...control, status: 'pendiente', appointmentId: null }],
        encounters: [consulta(-2, -35, { response: 'mejoro', rxCount: 1 }), consulta(-1, -120, { response: null, rxCount: 2 })],
      }],
    };
  };
  const cobro = (id, dias, resto) => ({
    id, appointmentId: id - 100, typeName: tipos[0].name, appointmentStartsAt: dia(dias, '09:00'), method: 'venta', price: tipos[0].price, discount: 0,
    total: tipos[0].price, creditAmount: 0, cashAmount: tipos[0].price, serviceValue: tipos[0].price, paymentMethod: 'efectivo', status: 'vigente', createdAt: dia(dias), ...resto,
  });
  const cuenta = () => ({
    patientId: CARMEN.id, creditBalance: 150,
    packages: [{
      id: -1, packageId: -1, name: t('tour.patients.samplePackage', '5 sesiones de nutrición'), typeId: -3, typeName: tipos[2].name,
      sessionsTotal: 5, sessionsUsed: 2, sessionsLeft: 3, price: 1000, saleId: -1, purchasedAt: dia(-60), expiresOn: addDays(todayGt(), 120), status: 'activo', usable: true,
    }],
    charges: [
      cobro(-3, -14, { typeName: tipos[2].name, method: 'paquete', total: 0, cashAmount: 0, serviceValue: 200, packageName: t('tour.patients.samplePackage', '5 sesiones de nutrición') }),
      cobro(-2, -35, { saleNumber: 'EJ-212' }), cobro(-1, -120, { saleNumber: 'EJ-168' }),
    ],
    credits: [{ id: -1, kind: 'anticipo', amount: 150, notes: null, createdAt: dia(-14) }],
  });
  const vacias = { 'clinical-history': { cases: [], drafts: [] }, account: { creditBalance: 0, packages: [], charges: [], credits: [] } };

  return (pedido) => {
    const { path, method, body } = pedido;
    const ruta = path.split('?')[0];
    if (method === 'POST' && ruta === '/api/salud/patients') {
      // Dos toques seguidos no registran dos.
      if (ultimo?.client.name === body.client.name) return ultimo;
      const { name, nit, phone, email } = body.client;
      const nuevo = clinica.agregarPaciente({ name, nit, phone, email, sex: body.patient.sex, birthDate: body.patient.birthDate, docType: body.patient.docType, docNumber: body.patient.docNumber });
      datos.set(nuevo.id, body);
      ultimo = expediente(nuevo);
      logra('registrado');
      return ultimo;
    }
    if (method !== 'GET') return undefined;
    // El alta ofrece a los usuarios como profesional de cabecera.
    if (ruta === '/api/users') return profesionales.map((p) => ({ id: p.userId, name: p.name, status: 'active' }));
    const [, id, parte] = ruta.match(/^\/api\/salud\/patients\/(-\d+)(?:\/(clinical-history|account))?$/) ?? [];
    const paciente = id && clinica.pacientes().find((p) => p.id === Number(id));
    if (!paciente) return clinica.responde(pedido);
    if (!parte) return expediente(paciente);
    if (paciente.id !== CARMEN.id) return vacias[parte];
    return parte === 'account' ? cuenta() : historia();
  };
}
