import { Test } from '@nestjs/testing';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { ReceiptPdfService } from './receipt-pdf.service';
import { WebhookService } from './webhook.service';
import { AppException } from '../../common/errors/app.exception';

describe('PaymentsController', () => {
  const payments = { createForInstallment: jest.fn(), list: jest.fn(), refund: jest.fn(), receipt: jest.fn() };
  const webhooks = { handle: jest.fn() };
  let controller: PaymentsController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        { provide: PaymentsService, useValue: payments },
        { provide: WebhookService, useValue: webhooks },
        { provide: ReceiptPdfService, useValue: {} },
      ],
    }).compile();
    controller = moduleRef.get(PaymentsController);
  });

  const customer = { type: 'customer' as const, id: 'c1', tenantId: 't1', branchId: null, name: 'C', mobile: '9876543210' };
  const staffWithout = { type: 'staff' as const, id: 's1', tenantId: 't1', homeTenantId: 't1', branchId: null, name: 'S', roles: ['X'], permissions: [] };

  it('passes the Idempotency-Key header to the service', async () => {
    payments.createForInstallment.mockResolvedValue({ id: 'p1' });
    await controller.create(customer, { installmentId: 'i1' }, 'key-12345678');
    expect(payments.createForInstallment).toHaveBeenCalledWith(customer, 'i1', 'key-12345678');
  });

  it('forwards the raw body to the webhook service and acknowledges', async () => {
    webhooks.handle.mockResolvedValue({ status: 'applied' });
    const raw = Buffer.from('{}');
    await expect(controller.webhook({ rawBody: raw, headers: { a: 'b' } } as any)).resolves.toEqual({ received: true, status: 'applied' });
    expect(webhooks.handle).toHaveBeenCalledWith(raw, { a: 'b' });
  });

  it('denies payment listing to staff without payments.read', () => {
    expect(() => controller.list(staffWithout, {} as any)).toThrow(AppException);
    expect(payments.list).not.toHaveBeenCalled();
  });
});
