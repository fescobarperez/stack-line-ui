import { describe, expect, it } from 'vitest';
import { mapUser, statusPayload } from './users.js';

const delErp = {
  id: 7, name: 'Ana López', email: 'ana@clinica.gt', roleId: 3, roleName: 'Médico', branchId: 1, branchName: 'Central',
  status: 'active', lastSeenAt: null, managerId: 2, managerName: 'Jefa', authLevelId: 4, authLevelName: 'Supervisor',
  branchIds: [1, 5], phone: '50255551234', whatsappStaff: true, whatsappAlerts: false,
};

describe('usuarios', () => {
  it('la lista trae el jefe, el nivel y las sucursales que cubre', () => {
    const u = mapUser(delErp);
    expect(u).toMatchObject({ managerId: 2, authLevelId: 4, branchIds: [1, 5], role: 'Médico', branch: 'Central' });
    expect(mapUser({ id: 1, name: 'X' })).toMatchObject({ managerId: null, authLevelId: null, branchIds: [] });
  });

  it('«en línea» es lo que dice el ERP; sin el dato, no lo está', () => {
    expect(mapUser({ ...delErp, online: true }).online).toBe(true);
    expect(mapUser(delErp).online).toBe(false);
  });

  it('desactivar no borra el jefe, el nivel ni las sucursales', () => {
    expect(statusPayload(mapUser(delErp), 'inactive')).toEqual({
      name: 'Ana López', email: 'ana@clinica.gt', password: null, roleId: 3, branchId: 1, status: 'inactive',
      managerId: 2, authLevelId: 4, branchIds: [1, 5],
    });
  });
});
