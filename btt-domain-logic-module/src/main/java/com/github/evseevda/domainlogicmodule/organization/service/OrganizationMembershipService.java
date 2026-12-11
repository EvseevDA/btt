package com.github.evseevda.domainlogicmodule.organization.service;

import com.github.evseevda.domainlogic.model.AccountSummary;
import com.github.evseevda.domainlogic.model.NewAccountCredentials;
import com.github.evseevda.domainlogicmodule.identity.security.CurrentAccount;
import com.github.evseevda.domainlogicmodule.identity.service.AccountService;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationMembershipEntity;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationMembershipEntity.Key;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationPermission;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationRole;
import com.github.evseevda.domainlogicmodule.organization.repository.OrganizationMembershipRepository;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Управляет полномочиями участников в пределах одной организации. */
@Service
@Profile("!mock-api")
public class OrganizationMembershipService {
    private final OrganizationMembershipRepository memberships;

    private final AccountService accounts;

    /** Подключает хранилища членства и аккаунтов. */
    public OrganizationMembershipService(OrganizationMembershipRepository memberships, AccountService accounts) {
        this.memberships = memberships;
        this.accounts = accounts;
    }

    /** Создаёт аккаунт и членство сотрудника в одной транзакции. */
    @Transactional
    public AccountSummary createOrganizationMember(UUID organizationId, NewAccountCredentials credentials) {
        var actor = new Key(organizationId, CurrentAccount.getUserId());
        if (memberships.findByIdWithLock(actor)
                .filter(member -> member.hasPermission(OrganizationPermission.CONFIRM_MEMBERS)).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нет права добавлять сотрудников");
        }
        var account = accounts.createOrganizationAccount(credentials);
        memberships.save(new OrganizationMembershipEntity(
                new Key(organizationId, account.getId()), OrganizationRole.MEMBER));
        return new AccountSummary(account.getId(), account.getFullName());
    }

    /** Устанавливает права сотрудника по решению представителя той же организации. */
    @Transactional
    public void updateOrganizationMemberPermissions(
            UUID organizationId, UUID userId, Set<OrganizationPermission> permissions) {
        requireRepresentative(organizationId);
        var member = getMemberByIdWithLock(organizationId, userId);
        if (member.isRepresentative()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Полномочия представителя определяются его ролью");
        }
        member.replacePermissions(permissions);
    }

    /** Назначает участника представителем по решению представителя той же организации. */
    @Transactional
    public void appointOrganizationRepresentative(UUID organizationId, UUID userId) {
        requireRepresentative(organizationId);
        getMemberByIdWithLock(organizationId, userId).promoteToRepresentative();
    }

    private void requireRepresentative(UUID organizationId) {
        if (memberships
                .findById(new Key(organizationId, CurrentAccount.getUserId()))
                .filter(OrganizationMembershipEntity::isRepresentative)
                .isEmpty()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    private OrganizationMembershipEntity getMemberByIdWithLock(UUID organizationId, UUID userId) {
        return memberships
                .findByIdWithLock(new Key(organizationId, userId))
                .orElseThrow(
                        () ->
                                new ResponseStatusException(
                                        HttpStatus.NOT_FOUND, "Участник организации не найден"));
    }
}
