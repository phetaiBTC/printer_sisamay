import { BadRequestException } from '@nestjs/common';
import { ConfigStore } from './config-store';
import { PrintAgentController } from './print-agent.controller';
import { PrinterDiscoveryService } from './printer-discovery.service';
import { PrintTransportService } from './print-transport.service';

const SALE = {
  saleNo: 'SAL-20260617-000001',
  cashierName: 'admin',
  status: 'COMPLETED',
  subtotal: 5000,
  taxAmount: 500,
  totalAmount: 5500,
  paidAmount: 5500,
  changeAmount: 0,
  createdAt: 'ພຸດ 17-06-2026',
  items: [{ productName: 'Lux', unitName: 'g', quantity: 1, salePrice: 5000, totalPrice: 5000 }],
  payments: [{ paymentMethod: 'CASH', amount: 5500 }],
};

describe('PrintAgentController', () => {
  let discovery: { listPrinters: jest.Mock };
  let config: { getDefaultPrinter: jest.Mock; setDefaultPrinter: jest.Mock };
  let transport: { print: jest.Mock };
  let controller: PrintAgentController;

  beforeEach(() => {
    discovery = { listPrinters: jest.fn() };
    config = { getDefaultPrinter: jest.fn(), setDefaultPrinter: jest.fn() };
    transport = { print: jest.fn().mockResolvedValue(undefined) };
    controller = new PrintAgentController(
      discovery as unknown as PrinterDiscoveryService,
      config as unknown as ConfigStore,
      transport as unknown as PrintTransportService,
    );
  });

  describe('GET /printers', () => {
    it('returns the discovered printers', async () => {
      discovery.listPrinters.mockResolvedValue([{ name: 'Cashier', isDefault: true }]);
      expect(await controller.printers()).toEqual([{ name: 'Cashier', isDefault: true }]);
    });
  });

  describe('POST /settings/printer', () => {
    it('persists the default printer', () => {
      const res = controller.saveDefaultPrinter({ defaultPrinter: 'Cashier' });
      expect(config.setDefaultPrinter).toHaveBeenCalledWith('Cashier');
      expect(res).toEqual({ success: true, defaultPrinter: 'Cashier' });
    });

    it('rejects a missing printer name', () => {
      expect(() => controller.saveDefaultPrinter({})).toThrow(BadRequestException);
      expect(config.setDefaultPrinter).not.toHaveBeenCalled();
    });
  });

  describe('POST /print/receipt', () => {
    it('prints the sale to the configured printer', async () => {
      config.getDefaultPrinter.mockReturnValue('Cashier');
      discovery.listPrinters.mockResolvedValue([{ name: 'Cashier', isDefault: true }]);
      const res = await controller.printReceipt({ sale: SALE });
      expect(res).toEqual({ success: true });
      const [name, data] = transport.print.mock.calls[0];
      expect(name).toBe('Cashier');
      expect(Buffer.isBuffer(data)).toBe(true);
      expect(data.length).toBeGreaterThan(0);
    });

    it('prints to the OS default when no printer is configured', async () => {
      config.getDefaultPrinter.mockReturnValue(undefined);
      const res = await controller.printReceipt({ sale: SALE });
      expect(res).toEqual({ success: true });
      const [name, data] = transport.print.mock.calls[0];
      expect(name).toBeUndefined();
      expect(Buffer.isBuffer(data)).toBe(true);
      expect(data.length).toBeGreaterThan(0);
    });

    it('rejects an invalid sale before printing', async () => {
      config.getDefaultPrinter.mockReturnValue('Cashier');
      discovery.listPrinters.mockResolvedValue([{ name: 'Cashier', isDefault: true }]);
      await expect(controller.printReceipt({ sale: { items: [] } })).rejects.toThrow(
        BadRequestException,
      );
      expect(transport.print).not.toHaveBeenCalled();
    });
  });
});
