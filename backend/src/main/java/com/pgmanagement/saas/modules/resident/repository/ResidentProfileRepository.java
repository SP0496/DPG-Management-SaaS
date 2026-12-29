package com.pgmanagement.saas.modules.resident.repository;

import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.users.entity.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ResidentProfileRepository extends JpaRepository<ResidentProfile, UUID> {

    interface DashboardCounts {
        long getTotalResidents();
        long getPendingKycCount();
    }

    @org.springframework.data.jpa.repository.Query("""
            select count(e) as totalResidents,
                   count(case when e.kycVerified = false then 1 end) as pendingKycCount
            from ResidentProfile e where e.ownerId = :ownerId
              and (cast(:propertyId as uuid) is null or exists (select 1 from Booking b where b.residentId = e.userId
                   and b.ownerId = :ownerId
                   and b.propertyId = :propertyId
                   and b.status in (ACTIVE, NOTICE_GIVEN)))
            """)
    DashboardCounts dashboardCounts(UUID ownerId, UUID propertyId);


    Optional<ResidentProfile> findByUserId(UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentProfile> findLockedByUserId(UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentProfile> findLockedByIdAndOwnerId(UUID id, UUID ownerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ResidentProfile> findLockedByUserIdAndOwnerId(UUID userId, UUID ownerId);

    Optional<ResidentProfile> findByIdAndOwnerId(UUID id, UUID ownerId);

    List<ResidentProfile> findAllByOwnerId(UUID ownerId);

    interface ResidentRow {
        ResidentProfile getProfile();
        User getAccount();
    }

    String RESIDENTS = """
            select p as profile, u as account from ResidentProfile p
            left join User u on u.id = p.userId
            where p.ownerId = :ownerId
            """;

    @Query(RESIDENTS)
    List<ResidentRow> listWithAccounts(UUID ownerId);

    @Query(RESIDENTS + """
            and (:verified is null or p.kycVerified = :verified)
            and (:term = '' or locate(:term, lower(u.fullName)) > 0
                or locate(:term, lower(u.phone)) > 0 or locate(:term, lower(p.occupation)) > 0)
            and ((cast(:propertyId as uuid) is null and :unassigned = false) or
                (case when exists (
                    select 1 from Booking b where b.ownerId = :ownerId and b.residentId = p.userId
                    and b.status in (ACTIVE, PENDING, NOTICE_GIVEN)
                    and (:unassigned = true or b.propertyId = :propertyId)
                ) or exists (
                    select 1 from ResidentInvitation i where i.ownerId = :ownerId and i.residentUserId = p.userId
                    and i.propertyId is not null and (:unassigned = true or i.propertyId = :propertyId)
                    and ((i.status in :openStatuses and i.expiresAt > :now)
                        or (:unassigned = false and i.status = ACCEPTED))
                ) then true else false end) <> :unassigned)
            order by lower(u.fullName) nulls last, p.id
            """)
    Page<ResidentRow> search(UUID ownerId, UUID propertyId, boolean unassigned, Boolean verified, String term,
                             List<InvitationStatus> openStatuses, Instant now, Pageable pageable);

    boolean existsByUserId(UUID userId);
}
