package com.pgmanagement.saas.modules.invoice.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.property.entity.Property;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;

/**
 * Deterministic rent proration, due-date, and optional GST calculator.
 * Follows actual calendar days in the billing month, sets first-month due dates
 * to checkInDate + 3 days when checking in after property.defaultBillingDay,
 * and applies 0% GST unless explicitly configured with a valid Owner GSTIN.
 */
@Component
public class RentBillingCalculator {

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy");

    public BillingCalculation calculateForMonth(
            Booking booking,
            Property property,
            OwnerProfile ownerProfile,
            long agreedMonthlyRentPaise,
            LocalDate targetMonth) {
        if (booking == null || property == null || targetMonth == null) {
            return BillingCalculation.notBillable();
        }
        if (booking.getStatus() == BookingStatus.CANCELLED) {
            return BillingCalculation.notBillable();
        }

        LocalDate monthStart = targetMonth.withDayOfMonth(1);
        LocalDate monthEnd = monthStart.withDayOfMonth(monthStart.lengthOfMonth());
        LocalDate checkIn = booking.getCheckInDate();
        if (checkIn == null || checkIn.isAfter(monthEnd)) {
            return BillingCalculation.notBillable();
        }

        LocalDate checkOut = booking.getActualCheckOutDate();
        if (booking.getStatus() == BookingStatus.CHECKED_OUT && checkOut == null) {
            return BillingCalculation.notBillable();
        }

        LocalDate billFrom = booking.isIncludeJoiningDay() ? checkIn : checkIn.plusDays(1);
        LocalDate periodStart = billFrom.isAfter(monthStart) ? billFrom : monthStart;
        LocalDate periodEnd = (checkOut != null && checkOut.isBefore(monthEnd)) ? checkOut : monthEnd;
        if (periodEnd.isBefore(periodStart)) {
            return BillingCalculation.notBillable();
        }

        int totalMonthDays = monthStart.lengthOfMonth();
        int occupiedDays = (int) ChronoUnit.DAYS.between(periodStart, periodEnd) + 1;
        boolean prorated = occupiedDays < totalMonthDays;

        long baseRentPaise = prorated
                ? BigDecimal.valueOf(agreedMonthlyRentPaise)
                        .multiply(BigDecimal.valueOf(occupiedDays))
                        .divide(BigDecimal.valueOf(totalMonthDays), 0, RoundingMode.HALF_UP)
                        .longValue()
                : agreedMonthlyRentPaise;

        long taxPaise = calculateTaxPaise(property, ownerProfile, baseRentPaise);
        long totalPaise = baseRentPaise + taxPaise;

        int safeBillingDay = Math.min(Math.max(1, property.getDefaultBillingDay()), totalMonthDays);
        LocalDate defaultDueDate = monthStart.withDayOfMonth(safeBillingDay);
        boolean isCheckInMonth = !checkIn.isBefore(monthStart) && !checkIn.isAfter(monthEnd);
        LocalDate dueDate = (isCheckInMonth && checkIn.isAfter(defaultDueDate))
                ? checkIn.plusDays(3)
                : defaultDueDate;

        String lineDesc = prorated
                ? "Prorated Monthly Rent (" + periodStart.format(DATE_FMT) + " - "
                        + periodEnd.format(DATE_FMT) + ", " + occupiedDays + "/" + totalMonthDays + " days)"
                : "Monthly Rent (" + monthStart.format(MONTH_FMT) + ")";

        return new BillingCalculation(
                true,
                monthStart,
                periodStart,
                periodEnd,
                occupiedDays,
                totalMonthDays,
                prorated,
                agreedMonthlyRentPaise,
                baseRentPaise,
                taxPaise,
                totalPaise,
                dueDate,
                lineDesc
        );
    }

    public long calculateTaxPaise(Property property, OwnerProfile ownerProfile, long taxableAmountPaise) {
        if (property == null || !property.isGstEnabled() || property.getGstRateBps() <= 0 || taxableAmountPaise <= 0) {
            return 0L;
        }
        if (ownerProfile == null || ownerProfile.getGstNumber() == null || ownerProfile.getGstNumber().isBlank()) {
            return 0L;
        }
        return BigDecimal.valueOf(taxableAmountPaise)
                .multiply(BigDecimal.valueOf(property.getGstRateBps()))
                .divide(BigDecimal.valueOf(10_000), 0, RoundingMode.HALF_UP)
                .longValue();
    }

    public record BillingCalculation(
            boolean billable,
            LocalDate billingMonth,
            LocalDate periodStart,
            LocalDate periodEnd,
            int occupiedDays,
            int totalMonthDays,
            boolean prorated,
            long agreedMonthlyRentPaise,
            long baseRentPaise,
            long taxAmountPaise,
            long totalAmountPaise,
            LocalDate dueDate,
            String baseLineDescription) {

        public static BillingCalculation notBillable() {
            return new BillingCalculation(false, null, null, null, 0, 0, false, 0L, 0L, 0L, 0L, null, null);
        }
    }
}
