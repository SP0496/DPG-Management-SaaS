package com.pgmanagement.saas.modules.auth.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * Response payload returned exclusively by the development/test OTP retrieval endpoint.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DevOtpResponse {

    private String challengeId;
    private String phone;
    private String otp;
    private Instant expiresAt;
}
