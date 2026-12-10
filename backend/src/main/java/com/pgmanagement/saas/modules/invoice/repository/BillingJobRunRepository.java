package com.pgmanagement.saas.modules.invoice.repository;

import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BillingJobRunRepository extends JpaRepository<BillingJobRun, UUID> {

    List<BillingJobRun> findTop20ByOrderByStartedAtDesc();
}
