package com.pgmanagement.saas.modules.auth.controller;

import com.pgmanagement.saas.modules.auth.dto.request.FirebaseLoginRequest;
import com.pgmanagement.saas.modules.auth.dto.request.OtpRequestDto;
import com.pgmanagement.saas.modules.auth.dto.request.OtpVerifyDto;
import com.pgmanagement.saas.modules.auth.dto.request.RefreshTokenRequest;
import com.pgmanagement.saas.modules.auth.dto.response.AuthResponse;
import com.pgmanagement.saas.modules.auth.dto.response.OtpRequestResponse;
import com.pgmanagement.saas.modules.auth.service.AuthService;
import com.pgmanagement.saas.modules.resident.service.ResidentInvitationService;
import com.pgmanagement.saas.modules.users.dto.response.UserResponse;
import com.pgmanagement.saas.shared.dto.ApiResponse;
import com.pgmanagement.saas.shared.security.TenantContext;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
@Tag(name = "Authentication", description = "Backend OTP authentication, Firebase Phone verification, token refresh, and identity endpoints")
public class AuthController {

    private final AuthService authService;
    private final ResidentInvitationService invitations;

    public record InvitationCheck(@NotBlank @Size(max = 32) String phone,
                                  @NotBlank @Size(max = 128) String inviteCode) {
        @Override public String toString() { return "InvitationCheck[redacted]"; }
    }

    @PostMapping("/invitations/verify")
    public ResponseEntity<ApiResponse<ResidentInvitationService.Verification>> verifyInvitation(
            @Valid @RequestBody InvitationCheck request) {
        return ResponseEntity.ok(ApiResponse.success(invitations.precheck(request.phone(), request.inviteCode())));
    }

    @PostMapping("/otp/request")
    @Operation(summary = "Request a 6-digit SMS OTP challenge sent to an Indian mobile number (+91)")
    public ResponseEntity<ApiResponse<OtpRequestResponse>> requestOtp(@Valid @RequestBody OtpRequestDto request) {
        OtpRequestResponse response = authService.requestBackendOtp(request);
        return ResponseEntity.ok(ApiResponse.success(response, "OTP challenge created"));
    }

    @PostMapping("/otp/verify")
    @Operation(summary = "Verify backend SMS OTP code, resolve PostgreSQL user and role, and issue API JWT tokens")
    public ResponseEntity<ApiResponse<AuthResponse>> verifyOtp(@Valid @RequestBody OtpVerifyDto request) {
        AuthResponse response = authService.verifyBackendOtpLogin(request);
        String message = response.isNewUser() ? "Account provisioned and signed in" : "Signed in successfully";
        return ResponseEntity.ok(ApiResponse.success(response, message));
    }

    @PostMapping("/firebase/verify")
    @Operation(summary = "Verify a Firebase Phone OTP ID token, resolve PostgreSQL user and role, and issue API JWT tokens")
    public ResponseEntity<ApiResponse<AuthResponse>> verifyFirebaseOtp(@Valid @RequestBody FirebaseLoginRequest request) {
        AuthResponse response = authService.verifyFirebaseLogin(request);
        String message = response.isNewUser() ? "Account provisioned and signed in" : "Signed in successfully";
        return ResponseEntity.ok(ApiResponse.success(response, message));
    }

    @PostMapping({"/token/refresh", "/refresh"})
    @Operation(summary = "Rotate refresh token and issue a fresh JWT access token")
    public ResponseEntity<ApiResponse<AuthResponse>> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        AuthResponse response = authService.refresh(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Token refreshed successfully"));
    }

    @PostMapping("/logout")
    @Operation(summary = "Revoke refresh token session and current access token")
    public ResponseEntity<ApiResponse<Void>> logout(
            @Valid @RequestBody RefreshTokenRequest request,
            @RequestHeader(value = "Authorization", required = false) String authorizationHeader) {
        String bearerToken = (authorizationHeader != null && authorizationHeader.startsWith("Bearer "))
                ? authorizationHeader.substring(7).trim()
                : null;
        authService.logout(request, bearerToken);
        return ResponseEntity.ok(ApiResponse.ok("Logged out successfully"));
    }

    @GetMapping("/me")
    @Operation(summary = "Get current authenticated account summary")
    public ResponseEntity<ApiResponse<UserResponse>> me() {
        return ResponseEntity.ok(ApiResponse.success(authService.currentUser(TenantContext.currentUserId())));
    }
}
