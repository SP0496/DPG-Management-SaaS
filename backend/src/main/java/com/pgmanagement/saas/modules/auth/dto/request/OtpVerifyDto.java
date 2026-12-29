package com.pgmanagement.saas.modules.auth.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@lombok.ToString(onlyExplicitlyIncluded = true)
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OtpVerifyDto {

    @NotBlank(message = "Mobile number is required")
    private String phone;

    @NotBlank(message = "Verification code is required")
    @Pattern(regexp = "^\\d{6}$", message = "Verification code must be exactly 6 numeric digits")
    private String otp;

    private String challengeId;

    @Size(max = 120, message = "Full name must not exceed 120 characters")
    private String fullName;

    @jakarta.validation.constraints.Email(message = "Enter a valid email address")
    @jakarta.validation.constraints.Size(max = 255)
    private String registrationEmail;

    @Size(max = 128, message = "Invite code must not exceed 128 characters")
    private String inviteCode;
}
