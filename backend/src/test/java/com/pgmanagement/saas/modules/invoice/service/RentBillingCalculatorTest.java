package com.pgmanagement.saas.modules.invoice.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.property.entity.Property;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RentBillingCalculatorTest {

    private final RentBillingCalculator calculator = new RentBillingCalculator();

    @Test
    void midMonthCheckInAfterBillingDayProratesByActualDaysAndSetsDueDatePlusThreeDays() {
        Property property = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(1)
                .gracePeriodDays(5)
                .gstEnabled(false)
                .gstRateBps(0)
                .build();
        Booking booking = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2026, 12, 9))
                .status(BookingStatus.ACTIVE)
                .agreedMonthlyRent(new BigDecimal("9500.00"))
                .build();

        RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                booking, property, null, 950_000L, LocalDate.of(2026, 12, 1));

        assertTrue(calc.billable());
        assertTrue(calc.prorated());
        assertEquals(23, calc.occupiedDays());
        assertEquals(31, calc.totalMonthDays());
        assertEquals(LocalDate.of(2026, 12, 9), calc.periodStart());
        assertEquals(LocalDate.of(2026, 12, 31), calc.periodEnd());
        assertEquals(704_839L, calc.baseRentPaise());
        assertEquals(0L, calc.taxAmountPaise());
        assertEquals(LocalDate.of(2026, 12, 12), calc.dueDate());
    }

    @Test
    void midMonthCheckInBeforeBillingDayUsesPropertyDefaultBillingDay() {
        Property property = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(5)
                .build();
        Booking booking = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2026, 12, 3))
                .status(BookingStatus.ACTIVE)
                .build();

        RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                booking, property, null, 1_200_000L, LocalDate.of(2026, 12, 1));

        assertTrue(calc.billable());
        assertTrue(calc.prorated());
        assertEquals(29, calc.occupiedDays());
        assertEquals(LocalDate.of(2026, 12, 5), calc.dueDate());
    }

    @Test
    void subsequentMonthBillsFullRentOnPropertyBillingDayEvenInLeapFebruary() {
        Property property = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(5)
                .build();
        Booking booking = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2028, 1, 15))
                .status(BookingStatus.ACTIVE)
                .build();

        RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                booking, property, null, 1_000_000L, LocalDate.of(2028, 2, 1));

        assertTrue(calc.billable());
        assertFalse(calc.prorated());
        assertEquals(29, calc.occupiedDays());
        assertEquals(29, calc.totalMonthDays());
        assertEquals(1_000_000L, calc.baseRentPaise());
        assertEquals(LocalDate.of(2028, 2, 5), calc.dueDate());
    }

    @Test
    void midMonthCheckoutProratesThroughActualCheckoutDate() {
        Property property = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(5)
                .build();
        Booking booking = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2026, 11, 1))
                .actualCheckOutDate(LocalDate.of(2026, 12, 10))
                .status(BookingStatus.CHECKED_OUT)
                .build();

        RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                booking, property, null, 1_240_000L, LocalDate.of(2026, 12, 1));

        assertTrue(calc.billable());
        assertTrue(calc.prorated());
        assertEquals(10, calc.occupiedDays());
        assertEquals(31, calc.totalMonthDays());
        assertEquals(LocalDate.of(2026, 12, 1), calc.periodStart());
        assertEquals(LocalDate.of(2026, 12, 10), calc.periodEnd());
        assertEquals(400_000L, calc.baseRentPaise());
    }

    @Test
    void cancelledBookingsAreNeverBillable() {
        Property property = Property.builder().id(UUID.randomUUID()).defaultBillingDay(1).build();
        Booking cancelled = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2026, 12, 1))
                .status(BookingStatus.CANCELLED)
                .build();

        assertFalse(calculator.calculateForMonth(cancelled, property, null, 1_000_000L, LocalDate.of(2026, 12, 1)).billable());
    }

    @Test
    void gstRemainsZeroByDefaultAndAppliesOnlyWhenExplicitlyEnabledWithValidGstin() {
        OwnerProfile ownerWithGst = OwnerProfile.builder().gstNumber("29ABCDE1234F1Z5").build();
        Booking booking = Booking.builder()
                .id(UUID.randomUUID())
                .checkInDate(LocalDate.of(2026, 12, 1))
                .status(BookingStatus.ACTIVE)
                .build();

        Property gstOff = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(1)
                .gstEnabled(false)
                .gstRateBps(1200)
                .build();
        RentBillingCalculator.BillingCalculation exemptCalc = calculator.calculateForMonth(
                booking, gstOff, ownerWithGst, 1_000_000L, LocalDate.of(2026, 12, 1));
        assertEquals(0L, exemptCalc.taxAmountPaise());
        assertEquals(1_000_000L, exemptCalc.totalAmountPaise());

        Property gstOn = Property.builder()
                .id(UUID.randomUUID())
                .defaultBillingDay(1)
                .gstEnabled(true)
                .gstRateBps(1200)
                .build();
        RentBillingCalculator.BillingCalculation taxedCalc = calculator.calculateForMonth(
                booking, gstOn, ownerWithGst, 1_000_000L, LocalDate.of(2026, 12, 1));
        assertEquals(120_000L, taxedCalc.taxAmountPaise());
        assertEquals(1_120_000L, taxedCalc.totalAmountPaise());
    }
}
