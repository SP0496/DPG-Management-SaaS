package com.pgmanagement.saas.modules.booking.event;

import java.time.LocalDate;
import java.util.UUID;

public record BookingCheckedOutEvent(UUID bookingId, LocalDate actualCheckOutDate) {
}
