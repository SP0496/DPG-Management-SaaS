import * as authApi from '../src/api/authApi';
import * as firebasePhoneAuth from '../src/services/firebasePhoneAuth';
import {
  requestPinRecoveryOtp,
  verifyPinRecoveryOtp,
} from '../src/services/pinRecoveryAuth';

jest.mock('../src/api/authApi', () => ({
  requestBackendOtp: jest.fn(),
  verifyBackendOtpWithServer: jest.fn(),
  verifyFirebaseTokenWithBackend: jest.fn(),
  logoutBackendSession: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/services/firebasePhoneAuth', () => ({
  sendFirebasePhoneOtp: jest.fn(),
  confirmFirebaseOtpAndGetIdToken: jest.fn(),
}));

const mockedAuthApi = authApi as jest.Mocked<typeof authApi>;
const mockedFirebase = firebasePhoneAuth as jest.Mocked<typeof firebasePhoneAuth>;

const currentUser = {
  id: 'user-owner-1',
  phone: '+919876543210',
};

describe('pinRecoveryAuth (Task 2: provider-aware Forgot PIN OTP)', () => {
  const originalProvider = process.env.EXPO_PUBLIC_AUTH_PROVIDER;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'backend';
  });

  afterAll(() => {
    if (originalProvider === undefined) {
      delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    } else {
      process.env.EXPO_PUBLIC_AUTH_PROVIDER = originalProvider;
    }
  });

  it('uses backend OTP provider and never calls Firebase when EXPO_PUBLIC_AUTH_PROVIDER=backend', async () => {
    mockedAuthApi.requestBackendOtp.mockResolvedValue({
      challengeId: 'ch-1',
      phone: '+919876543210',
      expiresInSeconds: 300,
      resendCooldownSeconds: 30,
    });
    mockedAuthApi.verifyBackendOtpWithServer.mockResolvedValue({
      accessToken: 'temp-access',
      refreshToken: 'temp-refresh',
      tokenType: 'Bearer',
      expiresInMs: 900000,
      newUser: false,
      user: {
        id: 'user-owner-1',
        email: null,
        fullName: 'Test User',
        phone: '+919876543210',
        role: 'OWNER',
        active: true,
      },
    });

    const challenge = await requestPinRecoveryOtp('9876543210');
    expect(challenge.provider).toBe('backend');
    expect(mockedAuthApi.requestBackendOtp).toHaveBeenCalledWith({ phone: '+919876543210' });
    expect(mockedFirebase.sendFirebasePhoneOtp).not.toHaveBeenCalled();

    await verifyPinRecoveryOtp(challenge, '123456', currentUser);
    expect(mockedAuthApi.verifyBackendOtpWithServer).toHaveBeenCalledWith({
      phone: '+919876543210',
      otp: '123456',
      challengeId: 'ch-1',
    });
    expect(mockedAuthApi.logoutBackendSession).toHaveBeenCalledWith('temp-refresh');
    expect(mockedFirebase.confirmFirebaseOtpAndGetIdToken).not.toHaveBeenCalled();
  });

  it('uses Firebase OTP provider when EXPO_PUBLIC_AUTH_PROVIDER=firebase', async () => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'firebase';
    const fakeConfirm = { confirm: jest.fn() } as unknown as firebasePhoneAuth.PhoneConfirmationHandle;
    mockedFirebase.sendFirebasePhoneOtp.mockResolvedValue(fakeConfirm);
    mockedFirebase.confirmFirebaseOtpAndGetIdToken.mockResolvedValue('fb-id-token');
    mockedAuthApi.verifyFirebaseTokenWithBackend.mockResolvedValue({
      accessToken: 'temp-fb-access',
      refreshToken: 'temp-fb-refresh',
      tokenType: 'Bearer',
      expiresInMs: 900000,
      newUser: false,
      user: {
        id: 'user-owner-1',
        email: null,
        fullName: 'Test User',
        phone: '+919876543210',
        role: 'OWNER',
        active: true,
      },
    });

    const challenge = await requestPinRecoveryOtp('+919876543210');
    expect(challenge.provider).toBe('firebase');
    expect(mockedFirebase.sendFirebasePhoneOtp).toHaveBeenCalledWith('9876543210', false);
    expect(mockedAuthApi.requestBackendOtp).not.toHaveBeenCalled();

    await verifyPinRecoveryOtp(challenge, '654321', currentUser);
    expect(mockedFirebase.confirmFirebaseOtpAndGetIdToken).toHaveBeenCalledWith(
      fakeConfirm,
      '654321'
    );
    expect(mockedAuthApi.verifyFirebaseTokenWithBackend).toHaveBeenCalledWith({
      firebaseIdToken: 'fb-id-token',
    });
    expect(mockedAuthApi.logoutBackendSession).toHaveBeenCalledWith('temp-fb-refresh');
  });

  it('rejects invalid OTP with a readable message', async () => {
    mockedAuthApi.requestBackendOtp.mockResolvedValue({
      challengeId: 'ch-invalid',
      phone: '+919876543210',
      expiresInSeconds: 300,
      resendCooldownSeconds: 30,
    });
    mockedAuthApi.verifyBackendOtpWithServer.mockRejectedValue({
      status: 400,
      message: 'Invalid verification code. 2 attempts remaining.',
    });

    const challenge = await requestPinRecoveryOtp('9876543210');
    await expect(verifyPinRecoveryOtp(challenge, '000000', currentUser)).rejects.toThrow(
      'Invalid verification code. 2 attempts remaining.'
    );
  });

  it('rejects expired OTP with expiration guidance', async () => {
    mockedAuthApi.requestBackendOtp.mockResolvedValue({
      challengeId: 'ch-exp',
      phone: '+919876543210',
      expiresInSeconds: 300,
      resendCooldownSeconds: 30,
    });
    mockedAuthApi.verifyBackendOtpWithServer.mockRejectedValue({
      status: 400,
      message: 'OTP challenge expired',
    });

    const challenge = await requestPinRecoveryOtp('9876543210');
    await expect(verifyPinRecoveryOtp(challenge, '111111', currentUser)).rejects.toThrow(
      /expired/i
    );
  });

  it('surfaces backend resend cooldown errors', async () => {
    mockedAuthApi.requestBackendOtp.mockRejectedValue({
      status: 429,
      message: 'Please wait 42 seconds before requesting another verification code.',
    });

    await expect(requestPinRecoveryOtp('9876543210')).rejects.toThrow(/wait 42 seconds/i);
  });

  it('rejects an OTP verified for a different account (user ID or phone mismatch)', async () => {
    mockedAuthApi.requestBackendOtp.mockResolvedValue({
      challengeId: 'ch-other',
      phone: '+919876543210',
      expiresInSeconds: 300,
      resendCooldownSeconds: 30,
    });
    mockedAuthApi.verifyBackendOtpWithServer.mockResolvedValue({
      accessToken: 'other-access',
      refreshToken: 'other-refresh',
      tokenType: 'Bearer',
      expiresInMs: 900000,
      newUser: false,
      user: {
        id: 'user-OTHER-999',
        email: null,
        fullName: 'Other User',
        phone: '+919999999999',
        role: 'RESIDENT',
        active: true,
      },
    });

    const challenge = await requestPinRecoveryOtp('9876543210');
    await expect(verifyPinRecoveryOtp(challenge, '123456', currentUser)).rejects.toThrow(
      'Verification code does not match the signed-in account.'
    );
    expect(mockedAuthApi.logoutBackendSession).toHaveBeenCalledWith('other-refresh');
  });

  it('rejects a challenge created for a different phone before calling the server', async () => {
    await expect(
      verifyPinRecoveryOtp(
        { provider: 'backend', phone: '+919111111111', challengeId: 'ch-mismatch', resendCooldownSeconds: 30 },
        '123456',
        currentUser
      )
    ).rejects.toThrow('Verification code does not match the signed-in account.');
    expect(mockedAuthApi.verifyBackendOtpWithServer).not.toHaveBeenCalled();
  });
});
