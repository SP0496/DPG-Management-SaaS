package com.pgmanagement.saas.modules.auth.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OtpRequestResponse {

    private String challengeId;
    private String phone;
    private int expiresInSeconds;
    private int resendCooldownSeconds;
}
