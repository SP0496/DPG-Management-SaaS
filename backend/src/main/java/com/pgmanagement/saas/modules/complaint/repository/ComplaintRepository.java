package com.pgmanagement.saas.modules.complaint.repository;

import com.pgmanagement.saas.modules.complaint.entity.Complaint;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ComplaintRepository extends JpaRepository<Complaint, UUID> {

    interface DashboardCounts {
        long getOpenComplaints();
        long getInProgressComplaints();
    }

    @Query("""
            select count(case when e.status = OPEN then 1 end) as openComplaints,
                   count(case when e.status = IN_PROGRESS then 1 end) as inProgressComplaints
            from Complaint e where e.ownerId = :ownerId
              and (cast(:propertyId as uuid) is null or e.propertyId = :propertyId)
            """)
    DashboardCounts dashboardCounts(UUID ownerId, UUID propertyId);

    List<Complaint> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    List<Complaint> findAllByResidentIdOrderByCreatedAtDesc(UUID residentId);

    Optional<Complaint> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<Complaint> findByIdAndResidentId(UUID id, UUID residentId);
}
