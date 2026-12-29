package com.pgmanagement.saas.modules.auth.dto.request;

import jakarta.validation.constraints.NotBlank;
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
public class OtpRequestDto {

    @NotBlank(message = "Mobile number is required")
    private String phone;

    @Size(max = 120, message = "Full name must not exceed 120 characters")
    private String fullName;

    @Size(max = 128, message = "Invite code must not exceed 128 characters")
    private String inviteCode;
}
