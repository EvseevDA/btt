package com.github.evseevda.domainlogicmodule.organization.repository;

import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationMembershipEntity;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

/** Читает списки организаций аккаунта и участников организации. */
public interface OrganizationMembershipRepository
        extends JpaRepository<OrganizationMembershipEntity, OrganizationMembershipEntity.Key> {
    /** Возвращает членства текущего пользователя. */
    List<OrganizationMembershipEntity> findAllByIdUserId(UUID userId);

    /** Возвращает зарегистрированных участников организации. */
    List<OrganizationMembershipEntity> findAllByIdOrganizationId(UUID organizationId);

    /** Блокирует членство на время изменения роли или разрешений. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from OrganizationMembershipEntity m where m.id = :id")
    Optional<OrganizationMembershipEntity> findByIdWithLock(OrganizationMembershipEntity.Key id);
}
