package com.pgmanagement.saas.modules.resident.repository;

import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ResidentInvitationRepository extends JpaRepository<ResidentInvitation, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentInvitation> findByIdAndOwnerId(UUID id, UUID ownerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentInvitation> findByProviderMessageId(String providerMessageId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentInvitation> findFirstByPhoneOrderByCreatedAtDesc(String phone);

    @Query("SELECT i.residentUserId FROM ResidentInvitation i WHERE i.ownerId = :ownerId AND i.id = :id")
    Optional<UUID> findResidentId(UUID id, UUID ownerId);

    List<ResidentInvitation> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    long countByResidentUserIdAndCreatedAtAfter(UUID residentUserId, Instant since);

    @Query("""
            SELECT count(i) FROM ResidentInvitation i
            WHERE i.ownerId = :ownerId AND (:propertyId IS NULL OR i.propertyId = :propertyId)
            AND i.expiresAt > CURRENT_TIMESTAMP AND i.status IN ('PENDING','CREATED','SENT','PENDING_VERIFICATION','VERIFIED')
            """)
    long countPending(UUID ownerId, UUID propertyId);
}
