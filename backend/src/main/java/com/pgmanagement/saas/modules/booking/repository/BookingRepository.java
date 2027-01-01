package com.pgmanagement.saas.modules.booking.repository;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BookingRepository extends JpaRepository<Booking, UUID> {

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select b from Booking b where b.id = :id")
    Optional<Booking> lockById(UUID id);

    @Query("""
            select b from Booking b
            where ((:owner = true and b.ownerId = :userId) or (:owner = false and b.residentId = :userId))
              and (:status is null or b.status = :status)
              and (cast(:propertyId as uuid) is null or b.propertyId = :propertyId)
              and (:term = '' or locate(:term, lower(b.notes)) > 0
                   or locate(:term, lower(cast(b.status as string))) > 0)
            order by b.createdAt desc nulls last, b.id
            """)
    Page<Booking> search(UUID userId, boolean owner, BookingStatus status, UUID propertyId, String term, Pageable pageable);

    List<Booking> findAllByOwnerId(UUID ownerId);

    List<Booking> findAllByOwnerIdAndPropertyId(UUID ownerId, UUID propertyId);

    List<Booking> findAllByOwnerIdAndStatusIn(UUID ownerId, Collection<BookingStatus> statuses);

    List<Booking> findAllByStatusIn(Collection<BookingStatus> statuses);

    List<Booking> findAllByResidentId(UUID residentId);

    Optional<Booking> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<Booking> findByIdAndResidentId(UUID id, UUID residentId);

    Optional<Booking> findFirstByResidentIdAndStatusInOrderByCreatedAtDesc(
            UUID residentId, Collection<BookingStatus> statuses);

    boolean existsByResidentIdAndStatusIn(UUID residentId, Collection<BookingStatus> statuses);

    boolean existsByOwnerIdAndStatusIn(UUID ownerId, Collection<BookingStatus> statuses);

    List<Booking> findAllByOwnerIdAndStatus(UUID ownerId, BookingStatus status);

    List<Booking> findAllByResidentIdAndStatus(UUID residentId, BookingStatus status);

    boolean existsByBedIdAndStatusIn(UUID bedId, Collection<BookingStatus> statuses);

    boolean existsByBedId(UUID bedId);
}
