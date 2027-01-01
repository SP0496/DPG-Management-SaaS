package com.pgmanagement.saas.modules.payment.repository;

import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentOrderRepository extends JpaRepository<PaymentOrder, UUID> {

    Optional<PaymentOrder> findByIdempotencyKey(String idempotencyKey);

    Optional<PaymentOrder> findByMerchantTxnId(String merchantTxnId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM PaymentOrder o WHERE o.id = :id")
    Optional<PaymentOrder> findByIdForUpdate(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM PaymentOrder o WHERE o.merchantTxnId = :txnId")
    Optional<PaymentOrder> findByMerchantTxnIdForUpdate(@Param("txnId") String txnId);

    Optional<PaymentOrder> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<PaymentOrder> findByIdAndResidentId(UUID id, UUID residentId);

    List<PaymentOrder> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    List<PaymentOrder> findAllByOwnerIdAndPropertyIdOrderByCreatedAtDesc(UUID ownerId, UUID propertyId);

    List<PaymentOrder> findAllByResidentIdOrderByCreatedAtDesc(UUID residentId);

    @Query("SELECT o.invoiceId FROM PaymentOrder o WHERE o.id = :id")
    Optional<UUID> findInvoiceId(@Param("id") UUID id);

    List<PaymentOrder> findAllByInvoiceIdAndProviderClosedFalseAndStatusIn(
            UUID invoiceId, Collection<GatewayPaymentStatus> statuses);

    List<PaymentOrder> findAllByProviderClosedFalseAndStatusInOrderByCreatedAtAsc(
            Collection<GatewayPaymentStatus> statuses);

    boolean existsByInvoiceIdAndProviderClosedFalseAndStatusIn(
            UUID invoiceId, Collection<GatewayPaymentStatus> statuses);

    boolean existsByResidentIdAndProviderClosedFalseAndStatusIn(
            UUID residentId, Collection<GatewayPaymentStatus> statuses);

    boolean existsByOwnerIdAndProviderClosedFalseAndStatusIn(
            UUID ownerId, Collection<GatewayPaymentStatus> statuses);

    List<PaymentOrder> findAllByStatusInOrderByCreatedAtAsc(Collection<GatewayPaymentStatus> statuses);
}
