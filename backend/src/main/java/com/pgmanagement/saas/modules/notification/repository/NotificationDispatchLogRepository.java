package com.pgmanagement.saas.modules.notification.repository;

import com.pgmanagement.saas.modules.notification.entity.NotificationDispatchLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface NotificationDispatchLogRepository extends JpaRepository<NotificationDispatchLog, UUID> {

    boolean existsByDedupeKey(String dedupeKey);
}
