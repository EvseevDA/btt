package com.github.evseevda.domainlogicmodule.organization.repository;

import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterOrganizationEntity;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** Читает справочник подключённых организаций. */
public interface OrganizationRepository extends JpaRepository<TransporterOrganizationEntity, UUID> {
    /** Проверяет уникальность реквизитов организации. */
    boolean existsByInnOrOgrn(String inn, String ogrn);

    /** Ищет организации по части названия, ИНН или ОГРН. */
    @Query(
            """
            select o from TransporterOrganizationEntity o
            where (:search = '' or locate(lower(:search), lower(o.name)) > 0
                or locate(:search, o.inn) > 0 or locate(:search, o.ogrn) > 0)
            and (:memberId is null or exists (
                select m from OrganizationMembershipEntity m
                where m.id.organizationId = o.id and m.id.userId = :memberId
            ))
            order by o.name, o.id
            """)
    List<TransporterOrganizationEntity> findAllMatchingSearch(String search, UUID memberId, Pageable page);
}
