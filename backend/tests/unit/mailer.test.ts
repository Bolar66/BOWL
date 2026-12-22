import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const smtp = vi.hoisted(() => ({ verify: vi.fn(async () => true), sendMail: vi.fn(async () => ({})), createTransport: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: smtp.createTransport } }));

const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const NAMES = ['BREVO_API_KEY', 'MAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'];

// The settings are read when the module is loaded
async function mailerWith(env: Record<string, string>) {
  vi.resetModules();
  for (const name of NAMES) vi.stubEnv(name, env[name]);
  vi.stubEnv('NODE_ENV', env.NODE_ENV ?? 'production');
  return import('../../src/utils/mailer');
}

beforeEach(() => {
  request.mockReset().mockImplementation(async () => new Response('{"messageId":"<1@example>"}', { status: 201 }));
  smtp.createTransport.mockReset().mockReturnValue({ verify: smtp.verify, sendMail: smtp.sendMail });
  smtp.verify.mockReset().mockResolvedValue(true);
  vi.stubGlobal('fetch', request);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('sending with Brevo', () => {
  const settings = { BREVO_API_KEY: 'test-key', MAIL_FROM: 'BOWL <bowl@example.com>' };

  it('sends the message over HTTPS from the confirmed sender', async () => {
    const { sendMail } = await mailerWith(settings);
    await sendMail('player@example.com', 'Subject', 'Text');
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init).toMatchObject({ method: 'POST', headers: { 'api-key': 'test-key' } });
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'BOWL', email: 'bowl@example.com' }, to: [{ email: 'player@example.com' }], subject: 'Subject', textContent: 'Text',
    });
  });

  it('a refused message is an error that does not repeat the address', async () => {
    const { sendMail } = await mailerWith(settings);
    request.mockResolvedValueOnce(new Response('{"code":"invalid_parameter","message":"player@example.com is not valid"}', { status: 400 }));
    await expect(sendMail('player@example.com', 'Subject', 'Text')).rejects.toThrow(/^Brevo answered 400 invalid_parameter$/);
  });

  it('a key that does not work turns the promises off until it works', async () => {
    const { checkMail, mailAvailable } = await mailerWith(settings);
    request.mockResolvedValueOnce(new Response('{"code":"unauthorized"}', { status: 401 }));
    await checkMail();
    expect(mailAvailable()).toBe(false);
    await checkMail();
    expect(mailAvailable()).toBe(true);
  });
});

describe('sending with SMTP', () => {
  const settings = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'user', SMTP_PASS: 'pass' };

  it.each([[undefined, 465, true, false], ['2525', 2525, false, true]])('port %s: the connection is always encrypted', async (SMTP_PORT, port, secure, requireTLS) => {
    await mailerWith({ ...settings, ...(SMTP_PORT ? { SMTP_PORT } : {}) });
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port, secure, requireTLS }));
  });

  it('a blocked port is noticed', async () => {
    const { checkMail, mailAvailable } = await mailerWith(settings);
    smtp.verify.mockRejectedValueOnce(new Error('Connection timeout'));
    await checkMail();
    expect(mailAvailable()).toBe(false);
  });
});

describe('without settings', () => {
  it('nothing is promised in production, and development prints the message', async () => {
    expect((await mailerWith({})).mailAvailable()).toBe(false);
    expect((await mailerWith({ NODE_ENV: 'development' })).mailAvailable()).toBe(true);
  });
});
