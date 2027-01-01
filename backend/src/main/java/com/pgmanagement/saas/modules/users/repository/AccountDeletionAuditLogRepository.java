package com.pgmanagement.saas.modules.users.repository;

import com.pgmanagement.saas.modules.users.entity.AccountDeletionAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AccountDeletionAuditLogRepository extends JpaRepository<AccountDeletionAuditLog, UUID> {

    List<AccountDeletionAuditLog> findAllByUserId(UUID userId);
}
