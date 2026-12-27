package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceItem;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceItemType;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.entity.PropertyType;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.room.entity.Bed;
import com.pgmanagement.saas.modules.room.entity.BedStatus;
import com.pgmanagement.saas.modules.room.entity.Room;
import com.pgmanagement.saas.modules.room.entity.SharingType;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ScopedReadTest extends AbstractIntegrationTest {
    @PersistenceContext
    EntityManager em;

    private JsonNode read(AuthSession owner, String path) throws Exception {
        var response = mockMvc.perform(get(path).header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isOk()).andReturn().getResponse();
        return objectMapper.readTree(response.getContentAsByteArray()).path("data");
    }

    @Test
    void pagesRespectOwnershipPropertyAndStableOrder() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        AuthSession other = authenticateAllowlistedOwnerTwo();
        UUID ownerId = UUID.fromString(owner.userId());
        Property first = property(ownerId, "First");
        seedStay(first, 1);
        seedStay(first, 2);
        seedStay(property(ownerId, "Second"), 3);
        em.flush();
        em.clear();

        var dashboard = read(owner, "/owners/dashboard?propertyId=" + first.getId());
        for (String key : new String[]{"totalRooms", "totalBeds", "occupiedBeds", "totalResidents",
                "pendingKycCount", "activeBookings"}) {
            assertEquals(2, dashboard.path(key).asInt(), key);
        }
        assertEquals(3, read(owner, "/owners/dashboard").path("totalResidents").asInt());

        String scope = "?size=1&propertyId=" + first.getId();
        for (String path : new String[]{"/bookings/search", "/invoices/search", "/residents/search"}) {
            var page = read(owner, path + scope);
            assertEquals(2, page.path("totalElements").asInt());
            assertEquals(1, page.path("items").size());
            var firstId = page.path("items").get(0).path("id");
            assertEquals(firstId, read(owner, path + scope).path("items").get(0).path("id"));
            assertNotEquals(firstId, read(owner, path + scope + "&page=1").path("items").get(0).path("id"));
            var empty = read(other, path + scope + "&page=1");
            assertEquals(0, empty.path("totalElements").asInt());
            assertFalse(empty.path("hasPrevious").asBoolean());
        }
        assertEquals(2, read(owner, "/bookings/search" + scope + "&search=aCtIve").path("totalElements").asInt());
        var invoices = read(owner, "/invoices/search" + scope + "&search=fix-2");
        assertEquals(1, invoices.path("totalElements").asInt());
        assertEquals(1, invoices.path("items").get(0).path("items").size());
        assertEquals(0, read(owner, "/residents/search?unassignedOnly=true").path("totalElements").asInt());
    }

    private Property property(UUID ownerId, String name) {
        var property = Property.builder().ownerId(ownerId).name(name).propertyType(PropertyType.CO_LIVING)
                .addressLine1("Fixture Road").city("Pune").state("MH").postalCode("411001")
                .emergencyContact("9000000000").build();
        em.persist(property);
        return property;
    }

    private void seedStay(Property property, int i) {
        UUID owner = property.getOwnerId();
        UUID id = property.getId();
        var day = LocalDate.of(2026, 1, 1);
        var rent = BigDecimal.valueOf(10000);
        var user = User.builder().phone("+91977700000" + i).fullName("Fixture " + i).role(Role.RESIDENT).build();
        em.persist(user);
        em.persist(ResidentProfile.builder().userId(user.getId()).ownerId(owner).build());
        var room = Room.builder().ownerId(owner).propertyId(id).roomNumber("F" + i)
                .sharingType(SharingType.SINGLE).baseMonthlyRent(rent).build();
        em.persist(room);
        var bed = Bed.builder().ownerId(owner).propertyId(id).roomId(room.getId()).bedCode("B" + i)
                .status(BedStatus.OCCUPIED).build();
        em.persist(bed);
        var booking = Booking.builder().ownerId(owner).propertyId(id).roomId(room.getId()).bedId(bed.getId())
                .residentId(user.getId()).checkInDate(day).agreedMonthlyRent(rent).build();
        em.persist(booking);
        var invoice = RentInvoice.builder().ownerId(owner).propertyId(id).residentId(user.getId())
                .bookingId(booking.getId()).invoiceNumber("FIX-" + i).billingMonth(day).dueDate(day.plusDays(4))
                .baseRent(rent).totalAmount(rent).baseRentPaise(1000000L).totalAmountPaise(1000000L).build();
        em.persist(invoice);
        em.persist(InvoiceItem.builder().ownerId(owner).invoiceId(invoice.getId()).itemType(InvoiceItemType.BASE_RENT)
                .description("Rent").amountPaise(1000000L).build());
    }
}
