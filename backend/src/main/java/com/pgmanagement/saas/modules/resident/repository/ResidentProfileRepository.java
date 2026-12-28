package com.pgmanagement.saas.modules.resident.repository;

import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.users.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ResidentProfileRepository extends JpaRepository<ResidentProfile, UUID> {

    interface DashboardCounts {
        long getTotalResidents();
        long getPendingKycCount();
    }

    @Query("""
            select count(e) as totalResidents,
                   count(case when e.kycVerified = false then 1 end) as pendingKycCount
            from ResidentProfile e where e.ownerId = :ownerId
              and (cast(:propertyId as uuid) is null or e.userId in (
                   select b.residentId from Booking b where b.ownerId = :ownerId
                   and b.propertyId = :propertyId
                   and b.status in (ACTIVE, NOTICE_GIVEN)))
            """)
    DashboardCounts dashboardCounts(UUID ownerId, UUID propertyId);

    Optional<ResidentProfile> findByUserId(UUID userId);

    Optional<ResidentProfile> findByIdAndOwnerId(UUID id, UUID ownerId);

    List<ResidentProfile> findAllByOwnerId(UUID ownerId);

    interface ResidentRow {
        ResidentProfile getProfile();
        User getAccount();
    }

    String WITH_ACCOUNT = """
            select p as profile, u as account from ResidentProfile p
            left join User u on u.id = p.userId
            where p.ownerId = :ownerId
            """;
    String FILTERS = """
            and (:verified is null or p.kycVerified = :verified)
            and (:term = ''
                or locate(replace(lower(:term), 'ς', 'σ'), replace(lower(u.fullName), 'ς', 'σ')) > 0
                or locate(replace(lower(:term), 'ς', 'σ'), replace(lower(u.phone), 'ς', 'σ')) > 0
                or locate(replace(lower(:term), 'ς', 'σ'), replace(lower(p.occupation), 'ς', 'σ')) > 0)
            """;
    String BY_NAME = " order by lower(u.fullName) nulls last, p.id";

    @Query(WITH_ACCOUNT)
    List<ResidentRow> listWithAccounts(UUID ownerId);

    @Query(WITH_ACCOUNT + FILTERS + BY_NAME)
    Page<ResidentRow> search(UUID ownerId, Boolean verified, String term, Pageable pageable);

    // Unassigned means no qualifying booking or pending invitation at ANY property.
    @Query(WITH_ACCOUNT + FILTERS + """
            and (case when p.userId in (
                select b.residentId from Booking b where b.ownerId = :ownerId
                  and b.status in (ACTIVE, NOTICE_GIVEN) and (:unassigned = true or b.propertyId = :propertyId)
            ) or p.userId in (
                select i.residentUserId from ResidentInvitation i where i.ownerId = :ownerId
                  and i.status = PENDING and i.propertyId is not null
                  and (:unassigned = true or i.propertyId = :propertyId)
            ) then true else false end) <> :unassigned
            """ + BY_NAME)
    Page<ResidentRow> searchByAssignment(UUID ownerId, UUID propertyId, boolean unassigned, Boolean verified,
                                         String term, Pageable pageable);

    boolean existsByUserId(UUID userId);
}
