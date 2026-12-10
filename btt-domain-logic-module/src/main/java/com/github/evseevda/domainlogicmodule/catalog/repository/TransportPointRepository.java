package com.github.evseevda.domainlogicmodule.catalog.repository;

import com.github.evseevda.domainlogicmodule.route.domain.TransportPointEntity;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Читает пункты отправления и назначения с учётом вида транспорта. */
public interface TransportPointRepository extends JpaRepository<TransportPointEntity, UUID> {
    /** Возвращает страницу справочных пунктов для выбранного вида транспорта. */
    @Query(
            """
            select p from TransportPointEntity p join p.transportKinds k
            where k.id = :kindId
            order by p.city, p.name, p.id
            """)
    List<TransportPointEntity> findAllByTransportKindId(UUID kindId, Pageable page);

    /** Находит запрошенные пункты, поддерживающие вид транспорта перевозчика. */
    @Query(
            """
            select p from TransportPointEntity p join p.transportKinds k
            where k.id = :kindId and p.id in :pointIds
            """)
    List<TransportPointEntity> findAllByTransportKindIdAndPointIds(
            UUID kindId, Collection<UUID> pointIds);
}
