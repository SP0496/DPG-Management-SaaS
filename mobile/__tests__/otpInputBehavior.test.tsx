import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { OtpVerificationScreen } from '../src/screens/auth/OtpVerificationScreen';
import { AppLockScreen } from '../src/screens/auth/AppLockScreen';
import { SecuritySettingsSection } from '../src/components/SecuritySettingsSection';
import { SecurityProvider } from '../src/context/SecurityContext';
import { useAuth } from '../src/context/AuthContext';
import * as pinRecoveryAuth from '../src/services/pinRecoveryAuth';

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/pinRecoveryAuth', () => ({
  requestPinRecoveryOtp: jest.fn(async () => ({
    provider: 'backend',
    phone: '+919800000001',
    challengeId: 'ch-test',
    resendCooldownSeconds: 30,
  })),
  verifyPinRecoveryOtp: jest.fn(async () => undefined),
}));

const mockedUseAuth = useAuth as jest.Mock;

function makeNavigation() {
  return {
    canGoBack: () => true,
    goBack: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    setOptions: jest.fn(),
  } as any;
}

function makeAuthValue(overrides: Record<string, unknown> = {}) {
  return {
    pendingPhone: '9800000001',
    resendCooldown: 0,
    isSubmitting: false,
    authError: null,
    clearAuthError: jest.fn(),
    verifyOtp: jest.fn(async () => true),
    resendOtp: jest.fn(async () => true),
    ...overrides,
  };
}

function renderOtp(tenant = false, authOverrides: Record<string, unknown> = {}) {
  const auth = makeAuthValue(authOverrides);
  mockedUseAuth.mockReturnValue(auth);
  const navigation = makeNavigation();
  const route = {
    key: 'otp',
    name: 'OtpVerification',
    params: { registering: false, tenant },
  } as any;
  const view = render(<OtpVerificationScreen navigation={navigation} route={route} />);
  return { ...view, auth, navigation };
}

describe('OtpVerificationScreen 6-box OTP behavior', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('fills 6 separate boxes when receiving a single-event 6-digit autofill (never puts all 6 digits in box 0)', () => {
    const { getByTestId, auth } = renderOtp(false);

    fireEvent.changeText(getByTestId('otp-input'), '123456');

    expect(getByTestId('otp-input').props.value).toBe('1');
    expect(getByTestId('otp-input-1').props.value).toBe('2');
    expect(getByTestId('otp-input-2').props.value).toBe('3');
    expect(getByTestId('otp-input-3').props.value).toBe('4');
    expect(getByTestId('otp-input-4').props.value).toBe('5');
    expect(getByTestId('otp-input-5').props.value).toBe('6');

    fireEvent.press(getByTestId('verify-otp-button'));
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(auth.verifyOtp).toHaveBeenCalledWith('123456');
  });

  it('distributes pasted formatted OTP with spaces or hyphens into boxes 1-6 from first and middle boxes', () => {
    const first = renderOtp(false);
    fireEvent.changeText(first.getByTestId('otp-input'), '123 456');
    expect(first.getByTestId('otp-input').props.value).toBe('1');
    expect(first.getByTestId('otp-input-5').props.value).toBe('6');
    fireEvent.press(first.getByTestId('verify-otp-button'));
    expect(first.auth.verifyOtp).toHaveBeenCalledWith('123456');

    const middle = renderOtp(true);
    fireEvent.changeText(middle.getByTestId('otp-input-2'), '65-43-21');
    expect(middle.getByTestId('otp-input').props.value).toBe('6');
    expect(middle.getByTestId('otp-input-1').props.value).toBe('5');
    expect(middle.getByTestId('otp-input-2').props.value).toBe('4');
    expect(middle.getByTestId('otp-input-3').props.value).toBe('3');
    expect(middle.getByTestId('otp-input-4').props.value).toBe('2');
    expect(middle.getByTestId('otp-input-5').props.value).toBe('1');
    fireEvent.press(middle.getByTestId('verify-otp-button'));
    expect(middle.auth.verifyOtp).toHaveBeenCalledWith('654321');
  });

  it('types one digit per box, replaces a filled box digit, and submits exact 6 digits once', () => {
    const { getByTestId, auth } = renderOtp(true);

    ['1', '2', '3', '4', '5', '6'].forEach((d, idx) => {
      const id = idx === 0 ? 'otp-input' : `otp-input-${idx}`;
      fireEvent.changeText(getByTestId(id), d);
    });

    // Replace digit in box 1 via Android appended value ('29') and box 3 via direct value ('8')
    fireEvent.changeText(getByTestId('otp-input-1'), '29');
    fireEvent.changeText(getByTestId('otp-input-3'), '8');

    expect(getByTestId('otp-input-1').props.value).toBe('9');
    expect(getByTestId('otp-input-3').props.value).toBe('8');

    fireEvent.press(getByTestId('verify-otp-button'));
    fireEvent.press(getByTestId('verify-otp-button'));
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(auth.verifyOtp).toHaveBeenCalledWith('193856');
  });

  it('keeps digits only and never accepts more than 6 digits', () => {
    const { getByTestId, auth } = renderOtp(false);

    fireEvent.changeText(getByTestId('otp-input'), '12a#34b56789');
    expect(getByTestId('otp-input').props.value).toBe('1');
    expect(getByTestId('otp-input-1').props.value).toBe('2');
    expect(getByTestId('otp-input-2').props.value).toBe('3');
    expect(getByTestId('otp-input-3').props.value).toBe('4');
    expect(getByTestId('otp-input-4').props.value).toBe('5');
    expect(getByTestId('otp-input-5').props.value).toBe('6');

    fireEvent.press(getByTestId('verify-otp-button'));
    expect(auth.verifyOtp).toHaveBeenCalledWith('123456');
  });

  it('clears filled box on Backspace, and on empty box moves back and clears the previous digit', () => {
    const { getByTestId } = renderOtp(false);

    fireEvent.changeText(getByTestId('otp-input'), '123456');

    // Backspace on filled last box clears box 5 only
    fireEvent(getByTestId('otp-input-5'), 'keyPress', { nativeEvent: { key: 'Backspace' } });
    expect(getByTestId('otp-input-5').props.value).toBe('');
    expect(getByTestId('otp-input-4').props.value).toBe('5');

    // Backspace on now-empty box 5 clears previous box 4
    fireEvent(getByTestId('otp-input-5'), 'keyPress', { nativeEvent: { key: 'Backspace' } });
    expect(getByTestId('otp-input-4').props.value).toBe('');
    expect(getByTestId('otp-input-3').props.value).toBe('4');
  });

  it('clears all 6 boxes when Resend OTP succeeds', async () => {
    const { getByTestId, auth } = renderOtp(false);

    fireEvent.changeText(getByTestId('otp-input'), '123456');
    fireEvent.press(getByTestId('resend-otp-button'));

    await waitFor(() => expect(auth.resendOtp).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getByTestId('otp-input').props.value).toBe(''));
    expect(getByTestId('otp-input-5').props.value).toBe('');
  });

  it('clears authError when typing or pressing Backspace after an invalid OTP', () => {
    const clearAuthError = jest.fn();
    const { getByTestId } = renderOtp(false, { authError: 'Invalid OTP', clearAuthError });

    fireEvent.changeText(getByTestId('otp-input'), '1');
    expect(clearAuthError).toHaveBeenCalledTimes(1);

    fireEvent(getByTestId('otp-input'), 'keyPress', { nativeEvent: { key: 'Backspace' } });
    expect(clearAuthError).toHaveBeenCalledTimes(2);
  });

  it('fills partial paste starting from the focused box without overflowing past box 6', () => {
    const { getByTestId } = renderOtp(false);

    fireEvent.changeText(getByTestId('otp-input-2'), '4567');
    expect(getByTestId('otp-input-2').props.value).toBe('4');
    expect(getByTestId('otp-input-3').props.value).toBe('5');
    expect(getByTestId('otp-input-4').props.value).toBe('6');
    expect(getByTestId('otp-input-5').props.value).toBe('7');
  });
});

describe('Forgot PIN OTP input sanitization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAuth.mockReturnValue({
      ...makeAuthValue(),
      user: {
        id: 'user-1',
        email: null,
        phone: '+919800000001',
        fullName: 'QA User',
        role: 'OWNER',
        active: true,
      },
      signOut: jest.fn(),
    });
  });

  it('sanitizes formatted paste with spaces, hyphens, letters, and >6 digits in AppLockScreen', async () => {
    const view = render(
      <SecurityProvider isAuthenticated={true}>
        <AppLockScreen />
      </SecurityProvider>
    );

    await act(async () => {
      fireEvent.press(view.getByTestId('forgot-pin-button'));
    });

    const input = view.getByTestId('forgot-pin-otp-input');
    fireEvent.changeText(input, '123 456');
    expect(input.props.value).toBe('123456');

    fireEvent.changeText(input, '65-43a21b99');
    expect(input.props.value).toBe('654321');
    expect(pinRecoveryAuth.requestPinRecoveryOtp).toHaveBeenCalledWith('+919800000001');
  });

  it('sanitizes formatted paste with spaces, hyphens, letters, and >6 digits in SecuritySettingsSection', async () => {
    const view = render(
      <SecurityProvider isAuthenticated={true}>
        <SecuritySettingsSection />
      </SecurityProvider>
    );

    fireEvent.press(view.getByTestId('settings-set-pin-button'));
    fireEvent.changeText(view.getByTestId('set-new-pin-input'), '1234');
    fireEvent.changeText(view.getByTestId('set-confirm-pin-input'), '1234');
    await act(async () => {
      fireEvent.press(view.getByTestId('save-new-pin-modal-button'));
    });

    await act(async () => {
      fireEvent.press(view.getByTestId('settings-forgot-pin-button'));
    });

    const input = view.getByTestId('settings-forgot-otp-input');
    fireEvent.changeText(input, '123 456');
    expect(input.props.value).toBe('123456');

    fireEvent.changeText(input, '12a-34b56789');
    expect(input.props.value).toBe('123456');
  });
});
