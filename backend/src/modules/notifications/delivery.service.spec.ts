import axios from 'axios';
import { DeliveryService } from './delivery.service';
jest.mock('axios');
const post = axios.post as jest.Mock;
describe('External notification delivery', () => {
  let db: any;
  let service: DeliveryService;
  let job: any;
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.PUSH_ENABLED = 'true';
    job = { id: 'job', attempts: 1, channel: 'PUSH', notification: { id: 'notice', type: 'OFFER', title: 'Offer', body: 'Details', data: { link: '//untrusted.test' }, customer: { id: 'customer', status: 'ACTIVE', notificationPreference: { pushEnabled: true, offers: true }, devices: [{ token: 'ExpoPushToken[test]', platform: 'EXPO' }] } } };
    db = { notificationDelivery: { findUniqueOrThrow: jest.fn(async () => job), update: jest.fn() }, pushDevice: { deleteMany: jest.fn() } };
    service = new DeliveryService(db);
  });
  afterEach(() => { process.env.PUSH_ENABLED = 'false'; });
  it('rechecks topic consent before sending an already queued message', async () => {
    job.notification.customer.notificationPreference.offers = false;
    await service.deliver('job');
    expect(post).not.toHaveBeenCalled();
    expect(db.notificationDelivery.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'SKIPPED' }) }));
  });
  it('records acceptance without claiming device delivery and rejects external links', async () => {
    post.mockResolvedValue({ data: { data: [{ status: 'ok', id: 'ticket' }] } });
    await service.deliver('job');
    expect(post.mock.calls[0][1][0].data.link).toBe('/notifications');
    expect(db.notificationDelivery.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'ACCEPTED', lastError: null } }));
  });
  it('removes unregistered tokens and schedules bounded retries', async () => {
    post.mockResolvedValue({ data: { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] } });
    await service.deliver('job');
    expect(db.pushDevice.deleteMany).toHaveBeenCalledWith({ where: { token: 'ExpoPushToken[test]', customerId: 'customer' } });
    expect(db.notificationDelivery.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'QUEUED', availableAt: expect.any(Date) }) }));
  });
  it('stops after five failed attempts without persisting provider secrets', async () => {
    job.attempts = 5;
    post.mockRejectedValue(new Error('Authorization: secret'));
    await service.deliver('job');
    expect(db.notificationDelivery.update.mock.calls[0][0].data.status).toBe('FAILED');
    expect(JSON.stringify(db.notificationDelivery.update.mock.calls)).not.toContain('secret');
  });
});
