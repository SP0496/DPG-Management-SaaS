package com.pgmanagement.saas.modules.invoice.repository;

import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import jakarta.persistence.LockModeType;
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

    List<RentInvoice> findAllByOwnerIdOrderByDueDateDesc(UUID ownerId);

    List<RentInvoice> findAllByResidentIdOrderByDueDateDesc(UUID residentId);

    Optional<RentInvoice> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<RentInvoice> findByIdAndResidentId(UUID id, UUID residentId);

    boolean existsByBookingIdAndBillingMonthAndStatusNot(
            UUID bookingId, LocalDate billingMonth, InvoiceStatus excludedStatus);

    Optional<RentInvoice> findByBookingIdAndBillingMonthAndStatusNot(
            UUID bookingId, LocalDate billingMonth, InvoiceStatus excludedStatus);

    List<RentInvoice> findAllByStatusIn(Collection<InvoiceStatus> statuses);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM RentInvoice i WHERE i.id = :id")
    Optional<RentInvoice> findByIdForUpdate(@Param("id") UUID id);
}
