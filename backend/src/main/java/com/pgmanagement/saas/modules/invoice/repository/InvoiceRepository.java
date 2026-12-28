package com.pgmanagement.saas.modules.invoice.repository;

import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface InvoiceRepository extends JpaRepository<RentInvoice, UUID> {

    String SEARCH = """
            select i from RentInvoice i
            where ((:owner = true and i.ownerId = :userId) or (:owner = false and i.residentId = :userId))
              and (cast(:propertyId as uuid) is null or i.propertyId = :propertyId)
              and (:status is null or i.status = :status)
              and (:term = ''
                   or locate(replace(lower(:term), 'ς', 'σ'), replace(lower(i.invoiceNumber), 'ς', 'σ')) > 0
                   or locate(replace(lower(:term), 'ς', 'σ'), replace(lower(i.notes), 'ς', 'σ')) > 0)
            """;

    @Query(SEARCH + " order by i.dueDate desc, i.id")
    Page<RentInvoice> search(UUID userId, boolean owner, UUID propertyId, InvoiceStatus status,
                             String term, Pageable pageable);

    @Query(SEARCH + " order by i.dueDate desc")
    List<RentInvoice> searchOverdueCandidates(UUID userId, boolean owner, UUID propertyId,
                                               InvoiceStatus status, String term);

    List<RentInvoice> findAllByOwnerIdOrderByDueDateDesc(UUID ownerId);

    List<RentInvoice> findAllByOwnerIdAndPropertyIdOrderByDueDateDesc(UUID ownerId, UUID propertyId);

    List<RentInvoice> findAllByResidentIdOrderByDueDateDesc(UUID residentId);

    Optional<RentInvoice> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<RentInvoice> findByIdAndResidentId(UUID id, UUID residentId);

    boolean existsByBookingIdAndBillingMonthAndStatusNot(
            UUID bookingId, LocalDate billingMonth, InvoiceStatus excludedStatus);

    Optional<RentInvoice> findByBookingIdAndBillingMonthAndStatusNot(
            UUID bookingId, LocalDate billingMonth, InvoiceStatus excludedStatus);

    List<RentInvoice> findAllByStatusIn(Collection<InvoiceStatus> statuses);

    @Query("""
            SELECT i.id FROM RentInvoice i
            WHERE i.ownerId = :ownerId AND i.status IN :statuses
            ORDER BY i.dueDate DESC, i.id
            """)
    List<UUID> findIdsByOwnerAndStatus(UUID ownerId, Collection<InvoiceStatus> statuses);

    @Query("SELECT i.id FROM RentInvoice i WHERE i.status IN :statuses")
    List<UUID> findIdsByStatus(Collection<InvoiceStatus> statuses);

    @Query("""
            SELECT i.id FROM RentInvoice i WHERE i.bookingId = :bookingId
            AND i.billingMonth = :month AND i.status <> :status
            """)
    Optional<UUID> findActiveBillingId(UUID bookingId, LocalDate month, InvoiceStatus status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM RentInvoice i WHERE i.id = :id")
    Optional<RentInvoice> findByIdForUpdate(@Param("id") UUID id);
}
