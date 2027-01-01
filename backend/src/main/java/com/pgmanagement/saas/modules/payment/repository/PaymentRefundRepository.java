package com.pgmanagement.saas.modules.payment.repository;

import com.pgmanagement.saas.modules.payment.entity.PaymentRefund;
import org.springframework.data.jpa.repository.JpaRepository;

import com.pgmanagement.saas.modules.payment.entity.RefundStatus;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentRefundRepository extends JpaRepository<PaymentRefund, UUID> {

    List<PaymentRefund> findAllByPaymentOrderIdOrderByCreatedAtDesc(UUID paymentOrderId);

    List<PaymentRefund> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    Optional<PaymentRefund> findByMerchantRefundId(String merchantRefundId);
    boolean existsByInvoiceIdAndStatusIn(UUID invoiceId, Collection<RefundStatus> statuses);

    List<PaymentRefund> findAllByStatusIn(Collection<RefundStatus> statuses);

    List<PaymentRefund> findAllByOwnerIdAndStatusIn(UUID ownerId, Collection<RefundStatus> statuses);

    boolean existsByOwnerIdAndStatusIn(UUID ownerId, Collection<RefundStatus> statuses);

    boolean existsByResidentIdAndStatusIn(UUID residentId, Collection<RefundStatus> statuses);

}
