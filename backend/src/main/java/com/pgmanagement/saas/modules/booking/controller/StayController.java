package com.pgmanagement.saas.modules.booking.controller;

import com.pgmanagement.saas.modules.booking.dto.request.GiveNoticeRequest;
import com.pgmanagement.saas.modules.booking.service.StayService;
import com.pgmanagement.saas.modules.booking.service.StayService.*;
import com.pgmanagement.saas.shared.dto.ApiResponse;
import com.pgmanagement.saas.shared.security.TenantContext;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/bookings/{id}/stay")
@RequiredArgsConstructor
@PreAuthorize("hasRole('OWNER')")
public class StayController {
    private final StayService stays;

    @GetMapping
    @PreAuthorize("hasAnyRole('OWNER','RESIDENT')")
    public ApiResponse<Details> get(@PathVariable UUID id) {
        return ApiResponse.success(stays.get(id, TenantContext.currentUserId(), TenantContext.currentRole()));
    }

    @PostMapping("/confirm-joining")
    @PreAuthorize("hasRole('RESIDENT')")
    public ApiResponse<Details> confirmJoining(@PathVariable UUID id, @Valid @RequestBody Confirmation request) {
        return ApiResponse.success(stays.confirmJoining(id, TenantContext.currentUserId(), request));
    }

    @PostMapping("/activate")
    public ApiResponse<Details> activate(@PathVariable UUID id, @Valid @RequestBody JoiningCredit request) {
        return ApiResponse.success(stays.activate(id, TenantContext.currentUserId(), request));
    }

    @PostMapping("/review")
    public ApiResponse<Details> review(@PathVariable UUID id, @Valid @RequestBody GiveNoticeRequest request) {
        return ApiResponse.success(stays.review(id, TenantContext.currentUserId(), request));
    }

    @PostMapping("/settle")
    public ApiResponse<Details> settle(@PathVariable UUID id, @Valid @RequestBody Inspection request) {
        return ApiResponse.success(stays.settle(id, TenantContext.currentUserId(), request));
    }

    @PostMapping("/settlement-credit")
    public ApiResponse<Details> credit(@PathVariable UUID id, @Valid @RequestBody SettlementCredit request) {
        return ApiResponse.success(stays.recordSettlementCredit(id, TenantContext.currentUserId(), request));
    }

    @PostMapping("/refund")
    public ApiResponse<Details> refund(@PathVariable UUID id, @Valid @RequestBody Evidence request) {
        return ApiResponse.success(stays.refund(id, TenantContext.currentUserId(), request));
    }
}
