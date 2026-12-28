package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.booking.entity.Booking;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class UnicodeSearchTest extends AbstractIntegrationTest {
    @PersistenceContext EntityManager em;
    @Autowired ResidentProfileRepository residents;
    @Autowired InvoiceRepository invoices;
    @Autowired BookingRepository bookings;
    private AuthSession owner;
    private UUID ownerId;
    private UUID propertyId;

    @BeforeEach
    void fixtures() throws Exception {
        owner = authenticateAllowlistedOwnerOne();
        ownerId = UUID.fromString(owner.userId());
        var first = property(ownerId, "First");
        propertyId = first.getId();
        seedStay(first, 1, "Alice Élodie İpek Αθήνα सीमा Νίκος");
        seedStay(first, 2, "ALICE ÉLODIE ıpek Νίκοσ");
        seedStay(first, 3, "Other");
        seedStay(property(ownerId, "Second"), 4, "Alice Élodie Νίκος");
        seedStay(property(UUID.fromString(authenticateAllowlistedOwnerTwo().userId()), "Other"), 5, "Alice Élodie Νίκος");
        em.flush();
        em.clear();
    }

    private JsonNode read(String resource, String term, int page) throws Exception {
        var request = get("/" + resource + "/search").header("Authorization", "Bearer " + owner.accessToken())
                .param("propertyId", propertyId.toString()).param("size", "1").param("page", String.valueOf(page));
        if (term != null) request.param("search", term);
        if (resource.equals("invoices")) request.param("overdueOnly", "true");
        var response = mockMvc.perform(request).andExpect(status().isOk()).andReturn().getResponse();
        return objectMapper.readTree(response.getContentAsByteArray()).path("data");
    }

    @Test
    void repositoriesAcceptRawMixedCaseAndRespectOwnership() {
        var page = PageRequest.of(0, 10);
        assertEquals(3, residents.search(ownerId, null, "ÉLoDiE", page).getTotalElements());
        assertEquals(2, residents.searchByAssignment(ownerId, propertyId, false, null, "ÉLoDiE", page).getTotalElements());
        assertEquals(2, bookings.search(ownerId, true, null, propertyId, "ÉLoDiE", page).getTotalElements());
        assertEquals(2, invoices.search(ownerId, true, propertyId, null, "ÉLoDiE", page).getTotalElements());
    }

    @Test
    void englishAndEmptyTerms() throws Exception {
        for (String term : new String[]{"alice", "ALICE", " AlIcE ", "", "  ", null}) {
            int count = term == null || term.isBlank() ? 3 : 2;
            assertEquals(count, read("residents", term, 0).path("totalElements").asInt());
        }
    }

    @Test
    void sigmaFormsMatchAcrossScopedSearches() throws Exception {
        var page = PageRequest.of(0, 10);
        for (String term : new String[]{"ΟΣ", "ος", "οσ"}) {
            assertEquals(3, residents.search(ownerId, null, term, page).getTotalElements(), term);
            assertEquals(2, invoices.search(ownerId, true, propertyId, null, term, page).getTotalElements(), term);
            for (String resource : new String[]{"residents", "bookings", "invoices"}) {
                assertEquals(2, read(resource, term, 0).path("totalElements").asInt(), resource + " " + term);
            }
        }
    }

    @Test
    void internationalNames() throws Exception {
        for (String term : new String[]{"ΑΘΉΝΑ", "αθήνα", "सीमा"}) {
            assertEquals(1, read("residents", term, 0).path("totalElements").asInt(), term);
        }
    }

    @Test
    void dottedAndDotlessNamesRemainDistinctOnH2() throws Exception {
        var dotted = read("residents", "İPEK", 0);
        var dotless = read("residents", "ıpek", 0);
        assertEquals(1, dotted.path("totalElements").asInt());
        assertEquals(1, dotless.path("totalElements").asInt());
        assertNotEquals(dotted.path("items").get(0).path("id"), dotless.path("items").get(0).path("id"));
    }

    @Test
    void scopedUnicodePagesIncludeOverdueSearch() throws Exception {
        for (String resource : new String[]{"residents", "bookings", "invoices"}) {
            var first = read(resource, "ÉloDie", 0);
            var second = read(resource, "élodie", 1);
            assertEquals(2, first.path("totalElements").asInt(), resource);
            assertEquals(1, first.path("items").size());
            assertEquals(1, second.path("items").size());
            assertNotEquals(first.path("items").get(0).path("id"), second.path("items").get(0).path("id"));
        }
    }

    private Property property(UUID ownerId, String name) {
        var property = Property.builder().ownerId(ownerId).name(name).propertyType(PropertyType.CO_LIVING)
                .addressLine1("Fixture Road").city("Pune").state("MH").postalCode("411001")
                .emergencyContact("9000000000").build();
        em.persist(property);
        return property;
    }

    private void seedStay(Property property, int i, String label) {
        UUID owner = property.getOwnerId();
        UUID id = property.getId();
        var day = LocalDate.of(2026, 1, 1);
        var rent = BigDecimal.valueOf(10000);
        var user = User.builder().phone("+91977700000" + i).fullName(label).role(Role.RESIDENT).build();
        em.persist(user);
        em.persist(ResidentProfile.builder().userId(user.getId()).ownerId(owner).build());
        var room = Room.builder().ownerId(owner).propertyId(id).roomNumber("F" + i)
                .sharingType(SharingType.SINGLE).baseMonthlyRent(rent).build();
        em.persist(room);
        var bed = Bed.builder().ownerId(owner).propertyId(id).roomId(room.getId()).bedCode("B" + i)
                .status(BedStatus.OCCUPIED).build();
        em.persist(bed);
        var booking = Booking.builder().ownerId(owner).propertyId(id).roomId(room.getId()).bedId(bed.getId())
                .residentId(user.getId()).notes(label).checkInDate(day).agreedMonthlyRent(rent).build();
        em.persist(booking);
        var invoice = RentInvoice.builder().ownerId(owner).propertyId(id).residentId(user.getId())
                .bookingId(booking.getId()).invoiceNumber("FIX-" + i).notes(label).status(InvoiceStatus.OVERDUE)
                .billingMonth(day).dueDate(day.plusDays(4))
                .baseRent(rent).totalAmount(rent).baseRentPaise(1000000L).totalAmountPaise(1000000L).build();
        em.persist(invoice);
    }
}
