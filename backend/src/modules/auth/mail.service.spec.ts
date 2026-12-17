import nodemailer from 'nodemailer';
import { MailService } from './mail.service';
import { loadConfig } from '../../config/configuration';

jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: jest.fn() } }));
const sendMail = jest.fn();
const message = { to: 'admin@example.test', subject: 'Reset password', text: 'reset link' };
const config = () => ({ ...loadConfig(), mail: { provider: 'smtp' as const, host: 'smtp.example.test', port: 587, secure: false, from: 'store@example.test' } });
beforeEach(() => { jest.clearAllMocks(); (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail }); });
it('requires STARTTLS and sends only the configured sender', async () => {
  sendMail.mockResolvedValue({ accepted: [message.to], rejected: [] });
  expect(await new MailService(config()).send(message)).toBe(true);
  expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: true, disableFileAccess: true, disableUrlAccess: true }));
  expect(sendMail).toHaveBeenCalledWith({ ...message, from: 'store@example.test' });
});
it('reports rejection or provider failure without throwing recipient-specific errors', async () => {
  sendMail.mockResolvedValue({ accepted: [], rejected: [message.to] });
  expect(await new MailService(config()).send(message)).toBe(false);
  sendMail.mockRejectedValue(new Error('provider error with private details'));
  expect(await new MailService(config()).send(message)).toBe(false);
});
it('does not send external mail in development console mode', async () => {
  expect(await new MailService(loadConfig()).send(message)).toBe(true);
  expect(sendMail).not.toHaveBeenCalled();
});
