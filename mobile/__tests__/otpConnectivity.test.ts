import { requestBackendOtp } from '../src/api/authApi';
import { mapBackendOtpError } from '../src/services/backendOtpAuth';

// Expo inlines EXPO_PUBLIC values at bundle time. Exercise the manifest supplied to the app.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiBaseUrl: 'http://127.0.0.1:8080/api/v1/' } } },
}));

describe('Owner OTP transport', () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    globalThis.fetch = jest.fn();
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const send = () => requestBackendOtp({ phone: '+919800000001' });

  it('uses the configured API path and distinguishes transport failures', async () => {
    jest.mocked(fetch).mockRejectedValueOnce(new TypeError('network failure'));
    await expect(send()).rejects.toMatchObject({status: 0, message: expect.stringMatching(/Cannot connect/)});
    expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:8080/api/v1/auth/otp/request',
      expect.objectContaining({method: 'POST', headers: expect.not.objectContaining({ Authorization: expect.anything() })}));
  });

  it('keeps client validation useful and hides server internals', async () => {
    const reply = (status: number, message: string) => ({
      ok: false, status, text: async () => JSON.stringify({ message }),
    } as Response);
    jest.mocked(fetch).mockResolvedValueOnce(reply(400, 'Invalid phone number'))
      .mockResolvedValueOnce(reply(503, 'private diagnostic'));
    await expect(send()).rejects.toMatchObject({status: 400, message: 'Invalid phone number'});
    await expect(send()).rejects.toMatchObject({status: 503, message: 'GrihaSutra server error (HTTP 503). Please try again later.'});
    expect(mapBackendOtpError({status: 404, message: 'Not found'})).toContain('HTTP 404');
  });
});
