package com.pgmanagement.saas.modules.payment.repository;

import com.pgmanagement.saas.modules.payment.entity.PaymentRefund;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentRefundRepository extends JpaRepository<PaymentRefund, UUID> {

    List<PaymentRefund> findAllByPaymentOrderIdOrderByCreatedAtDesc(UUID paymentOrderId);

    List<PaymentRefund> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    Optional<PaymentRefund> findByMerchantRefundId(String merchantRefundId);
}
