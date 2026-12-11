package com.pgmanagement.saas.modules.resident.repository;

import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ResidentInvitationRepository extends JpaRepository<ResidentInvitation, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentInvitation> findByTokenHash(String tokenHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentInvitation> findByIdAndOwnerId(UUID id, UUID ownerId);

    List<ResidentInvitation> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    List<ResidentInvitation> findAllByResidentUserIdAndStatus(UUID residentUserId, InvitationStatus status);

    List<ResidentInvitation> findAllByPhoneAndStatus(String phone, InvitationStatus status);

    long countByOwnerIdAndStatus(UUID ownerId, InvitationStatus status);

    long countByOwnerIdAndPropertyIdAndStatus(UUID ownerId, UUID propertyId, InvitationStatus status);
}
