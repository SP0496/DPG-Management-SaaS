package com.pgmanagement.saas.modules.auth.sms;

/**
 * Pluggable SMS gateway abstraction allowing seamless migration between
 * providers (2Factor, MSG91, AWS SNS, Twilio, Mock, etc.).
 */
public interface SmsProvider {

    /**
     * Unique identifier for the provider (e.g. "2factor", "mock").
     */
    String getProviderName();

    /**
     * Dispatches an OTP verification message to an E.164 normalized mobile number.
     * Implementations MUST NOT log or expose plaintext OTP values or credentials.
     *
     * @param e164Phone E.164 formatted Indian phone number (+91XXXXXXXXXX)
     * @param otpCode Numeric verification code
     */
    void sendOtp(String e164Phone, String otpCode);
}
