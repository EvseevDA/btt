package com.github.evseevda.domainlogicmodule.trip.repository;

import com.github.evseevda.domainlogicmodule.trip.domain.TripEntity;
import com.github.evseevda.domainlogicmodule.trip.domain.TripStatus;
import java.time.LocalDateTime;
import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;

/** Запрашивает расписание и показывает актуальную доступность мест. */
public interface TripRepository extends JpaRepository<TripEntity, UUID>, TripRepositoryCustom {
    /** Убирает будущие рейсы из расписания, сохраняя ссылки из истории билетов. */
    @Modifying
    @Query("""
            update TripEntity t set t.status = :cancelled
             where t.transporter.id = :transporter and t.status = :scheduled and t.departureAt > :now
            """)
    int cancelUpcomingTrips(UUID transporter, TripStatus scheduled, TripStatus cancelled, LocalDateTime now);
}
