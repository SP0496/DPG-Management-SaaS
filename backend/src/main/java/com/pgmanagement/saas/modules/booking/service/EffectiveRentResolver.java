package com.pgmanagement.saas.modules.booking.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.RentRevisionAgreement;
import com.pgmanagement.saas.modules.booking.entity.RentRevisionStatus;
import com.pgmanagement.saas.modules.booking.entity.ResidentAssignment;
import com.pgmanagement.saas.modules.booking.repository.RentRevisionAgreementRepository;
import com.pgmanagement.saas.modules.booking.repository.ResidentAssignmentRepository;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * Resolves the effective agreed monthly rent in paise for a booking and billing month,
 * honoring resident assignment overrides and accepted rent revision agreements.
 */
@Component
@RequiredArgsConstructor
public class EffectiveRentResolver {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");

    private final ResidentAssignmentRepository residentAssignmentRepository;
    private final RentRevisionAgreementRepository rentRevisionAgreementRepository;

    @Transactional(readOnly = true)
    public long resolveEffectiveAgreedRentPaise(Booking booking, LocalDate billingMonth) {
        LocalDate normalizedMonth = billingMonth != null
                ? billingMonth.withDayOfMonth(1)
                : LocalDate.now(INDIA_ZONE).withDayOfMonth(1);
        long resolvedPaise = residentAssignmentRepository.findByBookingId(booking.getId())
                .map(ResidentAssignment::getAgreedMonthlyRentPaise)
                .orElseGet(() -> MoneyUtils.toPaise(booking.getAgreedMonthlyRent()));

        List<RentRevisionAgreement> accepted = rentRevisionAgreementRepository
                .findAllByBookingIdAndStatusOrderByEffectiveDateAsc(booking.getId(), RentRevisionStatus.ACCEPTED);
        for (RentRevisionAgreement revision : accepted) {
            if (!normalizedMonth.isBefore(revision.getEffectiveDate().withDayOfMonth(1))) {
                resolvedPaise = revision.getProposedRentPaise();
            }
        }
        return resolvedPaise;
    }
}
