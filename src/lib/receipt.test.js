import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';

const api = vi.hoisted(() => ({ listSettings: vi.fn(), markReceiptPrinted: vi.fn(async () => {}) }));
vi.mock('../api/wave2.js', () => ({ listSettings: api.listSettings }));
vi.mock('../api/receivables.js', () => ({ markReceiptPrinted: api.markReceiptPrinted }));
import { printReceipt } from './receipt.js';

describe('recibo de caja impreso', () => {
  const hoja = { document: { write: vi.fn(), close: vi.fn() } };
  const pago = { id: 7, receiptNumber: 'REC-000001', clientName: 'Ana', amount: 100, method: 'Efectivo' };
  beforeEach(() => {
    sessionStorage.setItem('maya_session', JSON.stringify({ company: { name: 'Registrada' } }));
    vi.spyOn(window, 'open').mockReturnValue(hoja);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); sessionStorage.clear(); });
  const imprimir = async () => { await printReceipt(pago); return new DOMParser().parseFromString(hoja.document.write.mock.calls.at(-1)[0], 'text/html').querySelector('.head').textContent.replace(/\s+/g, ' '); };

  it('lleva la razón social, el NIT y la dirección de Configuración', async () => {
    api.listSettings.mockResolvedValue([{ settingKey: 'company.legal_name', settingValue: 'Maderas, S.A.' }, { settingKey: 'company.nit', settingValue: '1-9' }, { settingKey: 'company.address', settingValue: 'Zona 1' }]);
    const texto = await imprimir();
    expect(texto).toContain('Maderas, S.A. NIT 1-9 Zona 1');
    expect(api.markReceiptPrinted).toHaveBeenCalledWith(7);
  });

  it('si no se pueden leer, sale igual con el nombre registrado', async () => {
    api.listSettings.mockRejectedValue(new Error('sin red'));
    expect(await imprimir()).toContain('Registrada RECIBO DE CAJA REC-000001');
  });
});
