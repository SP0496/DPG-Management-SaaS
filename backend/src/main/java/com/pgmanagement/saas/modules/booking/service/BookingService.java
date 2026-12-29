package com.pgmanagement.saas.modules.booking.service;

import com.pgmanagement.saas.modules.booking.dto.request.CheckoutRequest;
import com.pgmanagement.saas.modules.booking.dto.request.CreateBookingRequest;
import com.pgmanagement.saas.modules.booking.dto.request.GiveNoticeRequest;
import com.pgmanagement.saas.modules.booking.dto.request.ProposeRentRevisionRequest;
import com.pgmanagement.saas.modules.booking.dto.request.RespondRentRevisionRequest;
import com.pgmanagement.saas.modules.booking.dto.request.UpdateBookingRentRequest;
import com.pgmanagement.saas.modules.booking.dto.response.BookingResponse;
import com.pgmanagement.saas.modules.booking.dto.response.RentRevisionResponse;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.entity.DepositStatus;
import com.pgmanagement.saas.modules.booking.entity.RentRevisionAgreement;
import com.pgmanagement.saas.modules.booking.entity.RentRevisionStatus;
import com.pgmanagement.saas.modules.booking.entity.ResidentAssignment;
import com.pgmanagement.saas.modules.booking.event.BookingCheckedOutEvent;
import com.pgmanagement.saas.modules.booking.event.BookingCreatedEvent;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.booking.repository.RentRevisionAgreementRepository;
import com.pgmanagement.saas.modules.booking.repository.ResidentAssignmentRepository;
import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.service.PropertyService;
import com.pgmanagement.saas.modules.resident.dto.response.ResidentAssignedRoomResponse;
import com.pgmanagement.saas.modules.resident.service.ResidentService;
import com.pgmanagement.saas.modules.room.entity.Bed;
import com.pgmanagement.saas.modules.room.entity.Room;
import com.pgmanagement.saas.modules.room.service.RoomService;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.dto.PagedResponse;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class BookingService {

    private static final List<BookingStatus> OPEN_STATUSES = List.of(BookingStatus.ACTIVE, BookingStatus.NOTICE_GIVEN);
    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");

    private final BookingRepository bookingRepository;
    private final org.springframework.jdbc.core.JdbcTemplate sql;
    private final com.pgmanagement.saas.modules.invoice.service.RentBillingCalculator calculator;
    private final ResidentAssignmentRepository residentAssignmentRepository;
    private final RentRevisionAgreementRepository rentRevisionAgreementRepository;
    private final RoomService roomService;
    private final PropertyService propertyService;
    private final ResidentService residentService;
    private final OwnerProfileRepository ownerProfileRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final EffectiveRentResolver effectiveRentResolver;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public BookingResponse createBooking(UUID ownerId, CreateBookingRequest request) {
        long deposit = request.getSecurityDepositAmount() == null ? 0 : MoneyUtils.toPaise(request.getSecurityDepositAmount());
        long refundable = request.getRefundableDepositPaise() == null ? deposit : request.getRefundableDepositPaise();
        if (refundable > deposit) throw new BadRequestException("Refundable amount exceeds the security deposit");
        sql.queryForList("SELECT id FROM users WHERE id=? FOR UPDATE", request.getResidentId());
        var resident = residentService.validateAndAssignResidentToOwner(request.getResidentId(), ownerId);
        // Legacy paid check-ins start regular invoice billing. Pay & Stay collects rent separately at activation.
        boolean reserve = request.isReserve() || request.getDepositStatus() != DepositStatus.PAID
                || request.getCheckInDate().isAfter(LocalDate.now(INDIA_ZONE))
                || request.getRefundableDepositPaise() != null || !request.isIncludeJoiningDay();
        if (reserve && !resident.isKycVerified()) {
            throw new ConflictException("Verify the resident's KYC before reserving a bed");
        }

        if (bookingRepository.existsByResidentIdAndStatusIn(request.getResidentId(), List.of(BookingStatus.ACTIVE, BookingStatus.NOTICE_GIVEN, BookingStatus.PENDING))) {
            throw new ConflictException("Resident already has an active bed assignment");
        }
        if (bookingRepository.existsByBedIdAndStatusIn(request.getBedId(), OPEN_STATUSES)) {
            throw new ConflictException("Bed is already allocated to another open booking");
        }

        Bed allocatedBed = roomService.allocateVacantBed(request.getBedId(), ownerId, reserve);
        propertyService.assertActivePropertyOwnedBy(allocatedBed.getPropertyId(), ownerId);

        Booking booking = Booking.builder()
                .ownerId(ownerId)
                .propertyId(allocatedBed.getPropertyId())
                .roomId(allocatedBed.getRoomId())
                .bedId(allocatedBed.getId())
                .residentId(request.getResidentId())
                .checkInDate(request.getCheckInDate())
                .agreedMonthlyRent(request.getAgreedMonthlyRent())
                .securityDepositAmount(request.getSecurityDepositAmount() != null
                        ? request.getSecurityDepositAmount()
                        : BigDecimal.ZERO)
                .includeJoiningDay(request.isIncludeJoiningDay())
                .originalRentPaise(MoneyUtils.toPaise(request.getAgreedMonthlyRent()))
                .refundableDepositPaise(refundable)
                .depositStatus(reserve ? DepositStatus.PENDING : DepositStatus.PAID)
                .status(reserve ? BookingStatus.PENDING : BookingStatus.ACTIVE)
                .notes(request.getNotes())
                .build();

        booking.setJoiningRentPaise(calculator.calculateForMonth(booking, propertyService.findEntityForRead(booking.getPropertyId()),
                ownerProfileRepository.findByUserId(ownerId).orElse(null), booking.getOriginalRentPaise(),
                booking.getCheckInDate()).totalAmountPaise());
        Booking savedBooking = bookingRepository.save(booking);
        if (reserve) {
            bookingRepository.flush();
            stayEvent(savedBooking, ownerId, "Bed reserved", savedBooking.getCheckInDate(), null);
            return BookingResponse.from(savedBooking);
        }
        syncResidentAssignment(savedBooking);
        eventPublisher.publishEvent(new BookingCreatedEvent(savedBooking.getId()));

        return BookingResponse.from(savedBooking);
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> listBookings(UUID userId, Role role) {
        List<Booking> bookings = role == Role.OWNER
                ? bookingRepository.findAllByOwnerId(userId)
                : bookingRepository.findAllByResidentId(userId);
        return bookings.stream().map(BookingResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public PagedResponse<BookingResponse> searchBookings(
            UUID userId,
            Role role,
            BookingStatus status,
            UUID propertyId,
            String search,
            int page,
            int size) {
        var bookings = bookingRepository.search(userId, role == Role.OWNER, status, propertyId,
                search == null ? "" : search.trim().toLowerCase(Locale.ROOT), PagedResponse.request(page, size));
        return PagedResponse.from(bookings, BookingResponse::from);
    }

    @Transactional(readOnly = true)
    public BookingResponse getBooking(UUID bookingId, UUID userId, Role role) {
        return BookingResponse.from(findScopedBooking(bookingId, userId, role));
    }

    @Transactional
    public BookingResponse updateAgreedRent(UUID bookingId, UUID ownerId, UpdateBookingRentRequest request) {
        Booking booking = findOwnedBookingEntity(bookingId, ownerId);
        if (booking.getStatus() == BookingStatus.PENDING || booking.getStatus() == BookingStatus.CHECKED_OUT || booking.getStatus() == BookingStatus.CANCELLED) {
            throw new BadRequestException("Cannot modify rent for a closed booking");
        }
        booking.setAgreedMonthlyRent(request.getAgreedMonthlyRent());
        if (request.getNotes() != null && !request.getNotes().isBlank()) {
            booking.setNotes(request.getNotes().trim());
        }
        Booking savedBooking = bookingRepository.save(booking);
        syncResidentAssignment(savedBooking);

        return BookingResponse.from(savedBooking);
    }

    @Transactional
    public BookingResponse giveNotice(UUID bookingId, UUID userId, Role role, GiveNoticeRequest request) {
        Booking booking = bookingRepository.lockById(bookingId)
                .filter(b -> userId.equals(role == Role.OWNER ? b.getOwnerId() : b.getResidentId()))
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found"));
        if (booking.getStatus() != BookingStatus.ACTIVE) {
            throw new BadRequestException("Notice can only be submitted for an ACTIVE booking");
        }
        if (request.getExpectedCheckOutDate().isBefore(LocalDate.now(INDIA_ZONE))
                || request.getExpectedCheckOutDate().isBefore(booking.getCheckInDate())) {
            throw new BadRequestException("Invalid departure date");
        }
        booking.setOwnerInitiated(role == Role.OWNER);
        booking.setNoticeApproved(role == Role.OWNER);
        booking.setStatus(BookingStatus.NOTICE_GIVEN);
        String event = role == Role.OWNER ? "Removal scheduled" : "Move-out requested";
        if (role == Role.RESIDENT) {
            var policy = propertyService.findEntityForRead(booking.getPropertyId());
            LocalDate due = policy.noticeDueDate(request.getExpectedCheckOutDate());
            LocalDate submitted = LocalDate.now(INDIA_ZONE);
            booking.setNoticeDueDate(due);
            booking.setNoticeSubmittedDate(submitted);
            if (submitted.isAfter(due)) event = "Late move-out request for review";
        }
        stayEvent(booking, userId, event, request.getExpectedCheckOutDate(), request.getNotes());
        booking.setExpectedCheckOutDate(request.getExpectedCheckOutDate());
        if (request.getNotes() != null && !request.getNotes().isBlank()) {
            booking.setNotes(request.getNotes().trim());
        }
        Booking savedBooking = bookingRepository.save(booking);
        syncResidentAssignment(savedBooking);

        return BookingResponse.from(savedBooking);
    }

    @Transactional
    public BookingResponse checkout(UUID bookingId, UUID ownerId, CheckoutRequest request) {
        Booking booking = bookingRepository.lockById(bookingId).filter(b -> ownerId.equals(b.getOwnerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found"));
        if (booking.getStatus() != BookingStatus.ACTIVE && booking.getStatus() != BookingStatus.NOTICE_GIVEN) {
            throw new BadRequestException("Only ACTIVE or NOTICE_GIVEN bookings can be checked out");
        }

        LocalDate checkOutDate = (request != null && request.getActualCheckOutDate() != null)
                ? request.getActualCheckOutDate()
                : LocalDate.now(INDIA_ZONE);
        if (checkOutDate.isAfter(LocalDate.now(INDIA_ZONE)) || checkOutDate.isBefore(booking.getCheckInDate())) {
            throw new BadRequestException("Confirm checkout only on or after physical departure");
        }
        stayEvent(booking, ownerId, "Checked out", checkOutDate, request == null ? null : request.getNotes());
        booking.setActualCheckOutDate(checkOutDate);
        booking.setStatus(BookingStatus.CHECKED_OUT);
        if (booking.getJoiningReference() == null && request != null && request.getDepositStatus() != null) {
            booking.setDepositStatus(request.getDepositStatus());
        }
        if (request != null && request.getNotes() != null && !request.getNotes().isBlank()) {
            booking.setNotes(request.getNotes().trim());
        }

        roomService.releaseBed(booking.getBedId(), ownerId);
        Booking savedBooking = bookingRepository.save(booking);
        syncResidentAssignment(savedBooking);
        eventPublisher.publishEvent(new BookingCheckedOutEvent(savedBooking.getId(), checkOutDate));

        return BookingResponse.from(savedBooking);
    }

    @Transactional(readOnly = true)
    public ResidentAssignedRoomResponse getAssignedRoomForResident(UUID residentUserId) {
        return findAssignedRoomOptional(residentUserId).orElse(null);
    }

    @Transactional(readOnly = true)
    public Optional<ResidentAssignedRoomResponse> findAssignedRoomOptional(UUID residentUserId) {
        Optional<Booking> activeOpt = findOptionalActiveResidentBooking(residentUserId);
        if (activeOpt.isEmpty()) {
            return Optional.empty();
        }
        Booking activeBooking = activeOpt.get();
        Property property = propertyService.findEntityForRead(activeBooking.getPropertyId());
        Room room = roomService.findRoomEntityForRead(activeBooking.getRoomId());
        Bed bed = roomService.findBedEntityForRead(activeBooking.getBedId());
        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(activeBooking.getOwnerId()).orElse(null);
        User ownerUser = userRepository.findById(activeBooking.getOwnerId()).orElse(null);

        String formattedAddress = Stream.of(
                        property.getAddressLine1(),
                        property.getAddressLine2(),
                        property.getCity(),
                        property.getState(),
                        property.getPostalCode())
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.joining(", "));

        LocalDate today = LocalDate.now(INDIA_ZONE);
        int billingDay = property.getDefaultBillingDay() > 0 ? property.getDefaultBillingDay() : 5;
        LocalDate candidateDue = today.withDayOfMonth(Math.min(billingDay, today.lengthOfMonth()));
        if (candidateDue.isBefore(today)) {
            LocalDate nextMonth = today.plusMonths(1);
            candidateDue = nextMonth.withDayOfMonth(Math.min(billingDay, nextMonth.lengthOfMonth()));
        }

        return Optional.of(ResidentAssignedRoomResponse.builder()
                .bookingId(activeBooking.getId())
                .propertyId(property.getId())
                .propertyName(property.getName())
                .propertyAddress(formattedAddress)
                .propertyEmergencyContact(property.getEmergencyContact())
                .propertyAmenities(property.getAmenities())
                .defaultBillingDay(property.getDefaultBillingDay())
                .gracePeriodDays(property.getGracePeriodDays())
                .lateFeeAmount(property.getLateFeeAmount())
                .ownerBusinessName(ownerProfile != null && ownerProfile.getBusinessName() != null
                        ? ownerProfile.getBusinessName()
                        : (ownerUser != null ? ownerUser.getFullName() : "PG Management"))
                .ownerPhone(ownerUser != null ? ownerUser.getPhone() : property.getEmergencyContact())
                .roomId(room.getId())
                .roomNumber(room.getRoomNumber())
                .floorNumber(room.getFloorNumber())
                .roomType(room.getSharingType().name())
                .hasAttachedBathroom(room.isHasAttachedBathroom())
                .hasBalcony(room.isHasBalcony())
                .bedId(bed.getId())
                .bedNumber(bed.getBedCode())
                .bookingStatus(activeBooking.getStatus())
                .checkInDate(activeBooking.getCheckInDate())
                .expectedCheckOutDate(activeBooking.getExpectedCheckOutDate())
                .nextDueDate(candidateDue)
                .agreedMonthlyRent(activeBooking.getAgreedMonthlyRent())
                .securityDepositAmount(activeBooking.getSecurityDepositAmount())
                .build());
    }

    @Transactional(readOnly = true)
    public Optional<Booking> findOptionalActiveResidentBooking(UUID residentId) {
        return bookingRepository.findFirstByResidentIdAndStatusInOrderByCreatedAtDesc(residentId, OPEN_STATUSES);
    }

    @Transactional(readOnly = true)
    public List<Booking> findOpenBookingsForOwner(UUID ownerId, UUID propertyId) {
        return bookingRepository.findAllByOwnerIdAndStatusIn(ownerId, OPEN_STATUSES)
                .stream()
                .filter(b -> propertyId == null || b.getPropertyId().equals(propertyId))
                .toList();
    }

    @Transactional(readOnly = true)
    public Booking findOwnedBookingEntity(UUID bookingId, UUID ownerId) {
        return bookingRepository.findByIdAndOwnerId(bookingId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found for this owner"));
    }

    @Transactional(readOnly = true)
    public Booking findActiveResidentBooking(UUID residentId) {
        return bookingRepository.findFirstByResidentIdAndStatusInOrderByCreatedAtDesc(residentId, OPEN_STATUSES)
                .orElseThrow(() -> new ResourceNotFoundException("No active PG booking found for resident"));
    }

    void stayEvent(Booking booking, UUID actor, String event, LocalDate date, String notes) {
        sql.update("INSERT INTO stay_events(id, booking_id, actor_id, event_type, effective_date, notes) VALUES(?,?,?,?,?,?)",
                UUID.randomUUID(), booking.getId(), actor, event, date, notes);
        UUID recipient = actor.equals(booking.getOwnerId()) ? booking.getResidentId() : booking.getOwnerId();
        notificationService.createNotification(recipient, booking.getOwnerId(), event,
                event + (date == null ? "" : " • " + date), NotificationType.BOOKING, booking.getId());
    }

    void syncResidentAssignment(Booking booking) {
        ResidentAssignment assignment = residentAssignmentRepository.findByBookingId(booking.getId())
                .orElseGet(() -> ResidentAssignment.builder()
                        .id(booking.getId())
                        .bookingId(booking.getId())
                        .ownerId(booking.getOwnerId())
                        .propertyId(booking.getPropertyId())
                        .roomId(booking.getRoomId())
                        .bedId(booking.getBedId())
                        .residentId(booking.getResidentId())
                        .agreementEffectiveDate(booking.getCheckInDate())
                        .build());
        assignment.setAgreedMonthlyRentPaise(MoneyUtils.toPaise(booking.getAgreedMonthlyRent()));
        assignment.setSecurityDepositPaise(MoneyUtils.toPaise(booking.getSecurityDepositAmount()));
        assignment.setStatus(booking.getStatus());
        assignment.setNotes(booking.getNotes());
        residentAssignmentRepository.save(assignment);
    }

    @Transactional
    public RentRevisionResponse proposeRentRevision(
            UUID bookingId, UUID ownerId, ProposeRentRevisionRequest request) {
        Booking booking = findOwnedBookingEntity(bookingId, ownerId);
        if (booking.getStatus() == BookingStatus.PENDING || booking.getStatus() == BookingStatus.CHECKED_OUT || booking.getStatus() == BookingStatus.CANCELLED) {
            throw new BadRequestException("Cannot propose a rent revision for a closed booking");
        }
        syncResidentAssignment(booking);
        ResidentAssignment assignment = residentAssignmentRepository.findByBookingId(booking.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Resident assignment not found"));
        long proposedPaise = MoneyUtils.toPaise(request.getProposedMonthlyRent());

        RentRevisionAgreement saved = rentRevisionAgreementRepository.save(RentRevisionAgreement.builder()
                .assignmentId(assignment.getId())
                .bookingId(booking.getId())
                .ownerId(ownerId)
                .residentId(booking.getResidentId())
                .previousRentPaise(assignment.getAgreedMonthlyRentPaise())
                .proposedRentPaise(proposedPaise)
                .effectiveDate(request.getEffectiveDate())
                .reason(request.getReason())
                .status(RentRevisionStatus.PENDING_RESIDENT_ACCEPTANCE)
                .proposedAt(java.time.Instant.now())
                .build());

        notificationService.createNotification(
                booking.getResidentId(),
                ownerId,
                "Monthly Rent Revision Proposal",
                "Owner proposed updating monthly rent from "
                        + MoneyUtils.formatInrFromPaise(assignment.getAgreedMonthlyRentPaise())
                        + " to " + MoneyUtils.formatInrFromPaise(proposedPaise)
                        + " effective " + request.getEffectiveDate() + ". Please review and respond.",
                NotificationType.RENT_REVISION,
                saved.getId()
        );

        return RentRevisionResponse.from(saved);
    }

    @Transactional
    public RentRevisionResponse respondToRentRevision(
            UUID revisionId, UUID residentId, RespondRentRevisionRequest request) {
        RentRevisionAgreement revision = rentRevisionAgreementRepository.findByIdAndResidentId(revisionId, residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Rent revision proposal not found for this resident"));
        if (revision.getStatus() != RentRevisionStatus.PENDING_RESIDENT_ACCEPTANCE) {
            throw new BadRequestException("This rent revision proposal has already been responded to");
        }

        revision.setStatus(request.isAccept() ? RentRevisionStatus.ACCEPTED : RentRevisionStatus.REJECTED);
        revision.setRespondedAt(java.time.Instant.now());
        if (request.getRemarks() != null && !request.getRemarks().isBlank()) {
            revision.setResidentRemarks(request.getRemarks().trim());
        }
        RentRevisionAgreement saved = rentRevisionAgreementRepository.save(revision);

        LocalDate today = LocalDate.now(INDIA_ZONE);
        if (request.isAccept() && !saved.getEffectiveDate().isAfter(today)) {
            bookingRepository.findById(saved.getBookingId()).ifPresent(booking -> {
                booking.setAgreedMonthlyRent(MoneyUtils.toRupees(saved.getProposedRentPaise()));
                bookingRepository.save(booking);
                syncResidentAssignment(booking);
            });
        }

        String statusLabel = request.isAccept() ? "ACCEPTED" : "REJECTED";
        notificationService.createNotification(
                saved.getOwnerId(),
                saved.getOwnerId(),
                "Rent Revision " + statusLabel,
                "Resident " + statusLabel.toLowerCase(Locale.ROOT) + " rent revision to "
                        + MoneyUtils.formatInrFromPaise(saved.getProposedRentPaise())
                        + " effective " + saved.getEffectiveDate(),
                NotificationType.RENT_REVISION,
                saved.getId()
        );

        return RentRevisionResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<RentRevisionResponse> listRentRevisions(UUID userId, Role role) {
        return listRentRevisions(userId, role, null);
    }

    @Transactional(readOnly = true)
    public List<RentRevisionResponse> listRentRevisions(UUID userId, Role role, UUID propertyId) {
        List<RentRevisionAgreement> items = role == Role.OWNER
                ? rentRevisionAgreementRepository.findAllByOwnerIdOrderByCreatedAtDesc(userId)
                : rentRevisionAgreementRepository.findAllByResidentIdOrderByCreatedAtDesc(userId);
        var bookingIds = propertyId == null || role != Role.OWNER ? null
                : bookingRepository.findAllByOwnerId(userId).stream()
                        .filter(booking -> propertyId.equals(booking.getPropertyId()))
                        .map(Booking::getId).collect(java.util.stream.Collectors.toSet());
        return items.stream().filter(item -> bookingIds == null || bookingIds.contains(item.getBookingId()))
                .map(RentRevisionResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public long resolveEffectiveAgreedRentPaise(Booking booking, LocalDate billingMonth) {
        return effectiveRentResolver.resolveEffectiveAgreedRentPaise(booking, billingMonth);
    }

    private Booking findScopedBooking(UUID bookingId, UUID userId, Role role) {
        if (role == Role.OWNER) {
            return findOwnedBookingEntity(bookingId, userId);
        }
        return bookingRepository.findByIdAndResidentId(bookingId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found for this resident"));
    }
}
