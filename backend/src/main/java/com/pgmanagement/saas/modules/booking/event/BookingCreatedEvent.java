package com.pgmanagement.saas.modules.booking.event;

import java.util.UUID;

public record BookingCreatedEvent(UUID bookingId) {
}
