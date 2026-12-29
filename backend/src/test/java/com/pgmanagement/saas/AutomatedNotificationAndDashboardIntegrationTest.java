package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import com.pgmanagement.saas.modules.invoice.repository.BillingJobRunRepository;
import com.pgmanagement.saas.modules.invoice.service.RentAutomationService;
import com.pgmanagement.saas.modules.notification.repository.NotificationRepository;
import com.pgmanagement.saas.modules.notification.service.AutomatedNotificationService;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "app.billing.automation.enabled=true",
        "app.billing.automation.run-on-startup=true"
})
class AutomatedNotificationAndDashboardIntegrationTest extends AbstractIntegrationTest {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");

    @Autowired
    private AutomatedNotificationService automatedNotificationService;

    @Autowired
    private RentAutomationService rentAutomationService;

    @Autowired
    private BillingJobRunRepository billingJobRunRepository;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private OwnerProfileRepository ownerProfileRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManager entityManager;


    @Test
    void dueOverdueSevenDayCadencePreferencesAndRestartCatchUpAreStrictlyDeduplicated() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner1, "Cadence PG", "Bengaluru", 10, 2, 0);
        String roomId = createRoom(owner1, propId, "201", 2, "SINGLE", 10000);
        String bed1Id = addBed(owner1, roomId, "201-A");
        String bed2Id = addBed(owner1, roomId, "201-B");

        JsonNode res1 = onboardResident(owner1, "+919844000001", "Asha Cadence");
        JsonNode res2 = onboardResident(owner1, "+919844000002", "Bala OptOut");
        String booking1Id = createBooking(owner1, res1.path("userId").asText(), bed1Id, 10000);
        String booking2Id = createBooking(owner1, res2.path("userId").asText(), bed2Id, 10000);

        AuthSession res1Session = authenticateEstablishedResident("uid-asha", "+919844000001", null);
        AuthSession res2Session = authenticateEstablishedResident("uid-bala", "+919844000002", null);

        // Resident 2 disables due reminders via preferences API
        mockMvc.perform(put("/notifications/preferences")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dueRemindersEnabled\":false,\"overdueRemindersEnabled\":true,\"overdueRepeatDays\":7}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dueRemindersEnabled", is(false)));

        LocalDate today = LocalDate.now(INDIA_ZONE);
        LocalDate dueDate = today.plusDays(10);
        LocalDate billingMonth = dueDate.withDayOfMonth(1);

        createManualInvoice(owner1, booking1Id, billingMonth, dueDate);
        createManualInvoice(owner1, booking2Id, billingMonth, dueDate);

        UUID res1Id = UUID.fromString(res1.path("userId").asText());
        UUID res2Id = UUID.fromString(res2.path("userId").asText());
        long baselineRes1 = notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size();
        long baselineRes2 = notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size();

        // 1. Two days before due date -> res1 notified once; res2 opted out -> 0
        automatedNotificationService.runDueAndOverdueReminders(dueDate.minusDays(2));
        automatedNotificationService.runDueAndOverdueReminders(dueDate.minusDays(1));
        assertEquals(baselineRes1 + 1, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
        assertEquals(baselineRes2, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size());

        // 2. Due date -> res1 receives due-today notification once
        automatedNotificationService.runDueAndOverdueReminders(dueDate);
        automatedNotificationService.runDueAndOverdueReminders(dueDate.plusDays(1));
        assertEquals(baselineRes1 + 2, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());

        // 3. Past grace period (dueDate + 2 + 1 = overdueStart) -> initial overdue sent once
        LocalDate overdueStart = dueDate.plusDays(3);
        automatedNotificationService.runDueAndOverdueReminders(overdueStart);
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(4));
        assertEquals(baselineRes1 + 3, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
        assertEquals(baselineRes2 + 1, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size());

        // 4. 7-day cadence & backend restart catch-up (+8 days lands in same cycle 1 -> no duplicate!)
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(7));
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(8));
        assertEquals(baselineRes1 + 4, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());

        // 5. Cycle 2 at +14 days
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(14));
        assertEquals(baselineRes1 + 5, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
    }

    @Test
    void automatedBillingStatusIsOwnerIsolatedBlocksResidentsAndSanitizesFailures() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        String prop1 = createProperty(owner1, "Telemetry PG 1", "Bengaluru", 1, 2, 300);
        String room1 = createRoom(owner1, prop1, "101", 1, "SINGLE", 10000);
        String bed1 = addBed(owner1, room1, "101-A");
        JsonNode res1 = onboardResident(owner1, "+919844000081", "Tenant One");
        createBooking(owner1, res1.path("userId").asText(), bed1, 10000);
        AuthSession res1Session = authenticateEstablishedResident("uid-t1", "+919844000081", null);

        String prop2 = createProperty(owner2, "Telemetry PG 2", "Pune", 1, 2, 0);
        String room2 = createRoom(owner2, prop2, "201", 2, "SINGLE", 9000);
        String bed2 = addBed(owner2, room2, "201-A");
        JsonNode res2 = onboardResident(owner2, "+919844000082", "Tenant Two");
        createBooking(owner2, res2.path("userId").asText(), bed2, 9000);

        // Residents cannot access /owners/dashboard
        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isForbidden());

        // Trigger automated monthly cycle for next month so both owners get 1 automated invoice in the SAME BillingJobRun
        LocalDate futureMonth = LocalDate.now(INDIA_ZONE).plusMonths(1).withDayOfMonth(1);
        rentAutomationService.runAutomatedBillingCycle("SCHEDULER", futureMonth);

        MvcResult o1Dash = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.triggerSource", is("SCHEDULER")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(1)))
                .andExpect(jsonPath("$.data.automatedBillingStatus.lateFeesAppliedCount", is(0)))
                .andReturn();
        assertFalse(extractData(o1Dash).path("automatedBillingStatus").path("lastRunAt").asText().isBlank());

        // Even though the global BillingJobRun created 2 invoices total (1 per owner), Owner 2 only sees 1 (own tenant)
        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.triggerSource", is("SCHEDULER")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(1)))
                .andExpect(jsonPath("$.data.automatedBillingStatus.lateFeesAppliedCount", is(0)));

        // Persist a FAILED BillingJobRun containing a UUID and verify failureMessage is sanitized & exposed cleanly
        String leakedUuid = "11111111-2222-3333-4444-555555555555";
        billingJobRunRepository.save(BillingJobRun.builder()
                .jobName("AUTOMATED_RENT_BILLING")
                .triggerSource("SCHEDULER")
                .billingMonth(futureMonth)
                .status("FAILED")
                .errorMessage("Database lock timeout for booking " + leakedUuid)
                .startedAt(Instant.now().plusSeconds(5))
                .completedAt(Instant.now().plusSeconds(6))
                .build());

        MvcResult failedDash = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("FAILED")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(0)))
                .andReturn();
        String msg = extractData(failedDash).path("automatedBillingStatus").path("failureMessage").asText();
        assertFalse(msg.contains(leakedUuid));
        assertTrue(msg.contains("[id]"));
    }

    private String createManualInvoice(AuthSession owner, String bookingId, LocalDate billingMonth, LocalDate dueDate)
            throws Exception {
        return extractId(mockMvc.perform(post("/invoices")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookingId", bookingId,
                                "billingMonth", billingMonth.toString(),
                                "utilityCharges", 0,
                                "penaltyFee", 0,
                                "dueDate", dueDate.toString()
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createProperty(
            AuthSession owner, String name, String city, int billingDay, int graceDays, int lateFee) throws Exception {
        return extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", name,
                                "propertyType", "CO_LIVING",
                                "addressLine1", "10 Auto Ops Ave",
                                "city", city,
                                "state", "Karnataka",
                                "postalCode", "560001",
                                "emergencyContact", "+919900001122",
                                "defaultBillingDay", billingDay,
                                "gracePeriodDays", graceDays,
                                "lateFeeAmount", lateFee
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createRoom(
            AuthSession owner, String propertyId, String roomNumber, int floor, String sharingType, int rent) throws Exception {
        return extractId(mockMvc.perform(post("/rooms")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propertyId,
                                "roomNumber", roomNumber,
                                "floorNumber", floor,
                                "sharingType", sharingType,
                                "baseMonthlyRent", rent
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String addBed(AuthSession owner, String roomId, String bedCode) throws Exception {
        return extractId(mockMvc.perform(post("/rooms/" + roomId + "/beds")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bedCode\":\"" + bedCode + "\"}"))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private JsonNode onboardResident(AuthSession owner, String phone, String fullName) throws Exception {
        MvcResult res = mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "fullName", fullName
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return extractData(res);
    }

    private String createBooking(AuthSession owner, String residentUserId, String bedId, int rent) throws Exception {
        return extractId(mockMvc.perform(post("/bookings")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "residentId", residentUserId,
                                "bedId", bedId,
                                "checkInDate", LocalDate.now(INDIA_ZONE).toString(),
                                "agreedMonthlyRent", rent,
                                "securityDepositAmount", rent * 2,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }
}
