import { isValidIndianMobile, isValidOtp } from '../utils/validation';

export function formatIndianPhoneE164(phone10Digits: string): string {
  const digits = phone10Digits.replace(/\D/g, '');
  if (!isValidIndianMobile(digits)) {
    throw new Error('Enter a valid 10-digit Indian mobile number starting with 6-9.');
  }
  return `+91${digits}`;
}

export function validateOtpCode(otp: string): string {
  const cleaned = otp.replace(/\D/g, '');
  if (!isValidOtp(cleaned)) {
    throw new Error('Enter the 6-digit verification code sent via SMS.');
  }
  return cleaned;
}

export function mapBackendOtpError(error: unknown): string {
  const errObj = error as { status?: number; message?: string } | null;
  const message = errObj?.message ?? '';

  if (errObj?.status === 404) return 'The verification service was not found (HTTP 404). Check the API address.';
  if (errObj?.status === 429 && !message.includes('wait')) {
    return 'Too many verification requests. Please wait before trying again.';
  }
  if (/invitation/i.test(message)) return message;

  if (message.includes('wait') || message.includes('cooldown') || message.includes('seconds')) {
    return message;
  }
  if (message.includes('Hourly') || message.includes('limit exceeded')) {
    return 'Hourly OTP request limit reached. Please wait before requesting another code.';
  }
  if (message.includes('expired') || message.includes('not found')) {
    return 'Verification code has expired. Tap Resend OTP to receive a new code.';
  }
  if (message.includes('Maximum') || message.includes('attempts exceeded')) {
    return 'Maximum verification attempts exceeded. Please request a new OTP.';
  }
  if (message.includes('Invalid verification code')) {
    return message;
  }
  if (message.includes('disabled') || message.includes('locked')) {
    return 'This account is locked or disabled. Please contact support.';
  }
  return message || 'Unable to complete verification. Please check your connection and retry.';
}
