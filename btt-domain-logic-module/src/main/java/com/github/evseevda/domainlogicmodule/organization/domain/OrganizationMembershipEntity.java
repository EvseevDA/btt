package com.github.evseevda.domainlogicmodule.organization.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import lombok.Getter;

/** Связь пользователя с организацией, её роль и делегированные действия. */
@Entity
@Getter
@Table(name = "transporter_organization_users")
public class OrganizationMembershipEntity {
    @EmbeddedId private Key id;

    @Enumerated(EnumType.STRING)
    @Column(name = "membership_role", nullable = false, length = 24)
    private OrganizationRole role;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(
            name = "organization_member_permission",
            joinColumns = {@JoinColumn(name = "organization_id"), @JoinColumn(name = "user_id")})
    @Enumerated(EnumType.STRING)
    @Column(name = "permission", nullable = false, length = 40)
    private Set<OrganizationPermission> permissions = new HashSet<>();

    protected OrganizationMembershipEntity() {}

    /** Создаёт членство с указанной ролью. */
    public OrganizationMembershipEntity(Key id, OrganizationRole role) {
        this.id = id;
        this.role = role;
    }

    /** Проверяет право управлять участниками организации. */
    public boolean isRepresentative() {
        return role == OrganizationRole.REPRESENTATIVE;
    }

    /** Проверяет право действовать от имени данной организации. */
    public boolean hasPermission(OrganizationPermission permission) {
        return isRepresentative() || permissions.contains(permission);
    }

    /** Возвращает права с учётом роли участника. */
    public Set<OrganizationPermission> getEffectivePermissions() {
        return isRepresentative()
                ? EnumSet.allOf(OrganizationPermission.class)
                : Set.copyOf(permissions);
    }

    /** Обновляет набор действий, делегированных обычному сотруднику. */
    public void replacePermissions(Set<OrganizationPermission> delegatedPermissions) {
        permissions.clear();
        permissions.addAll(delegatedPermissions);
    }

    /** Назначает участника представителем данной организации. */
    public void promoteToRepresentative() {
        role = OrganizationRole.REPRESENTATIVE;
        permissions.clear();
    }

    /** Ключ членства определён парой организации и пользователя. */
    @Embeddable
    public record Key(UUID organizationId, UUID userId) implements Serializable {}
}
