package com.github.evseevda.domainlogicmodule.organization.service;

import com.github.evseevda.domainlogic.model.OrganizationMembershipOption;
import com.github.evseevda.domainlogic.model.TransporterOrganizationDto;
import com.github.evseevda.domainlogicmodule.identity.domain.AccountType;
import com.github.evseevda.domainlogicmodule.identity.security.CurrentAccount;
import com.github.evseevda.domainlogicmodule.identity.service.AccountService;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationMembershipEntity;
import com.github.evseevda.domainlogicmodule.organization.repository.OrganizationMembershipRepository;
import com.github.evseevda.domainlogicmodule.organization.repository.OrganizationRepository;
import com.github.evseevda.domainlogicmodule.persistence.OffsetPage;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterOrganizationEntity;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Позволяет найти подключённое юридическое лицо для подачи заявки. */
@Service
@Profile("!mock-api")
public class OrganizationDirectoryService {
    private static final String REVIEW_ORGANIZATIONS = "organization.registration.decide";

    private final OrganizationRepository repository;
    private final AccountService accounts;
    private final OrganizationMembershipRepository memberships;

    /** Создаёт сервис с доступом к базе данных. */
    public OrganizationDirectoryService(
            OrganizationRepository repository,
            AccountService accounts,
            OrganizationMembershipRepository memberships) {
        this.repository = repository;
        this.accounts = accounts;
        this.memberships = memberships;
    }

    /** Возвращает подключённую организацию по её идентификатору. */
    public TransporterOrganizationDto getOrganizationById(UUID organizationId) {
        if (!CurrentAccount.hasPermission(REVIEW_ORGANIZATIONS)) {
            var member = accounts.requireAccountType(AccountType.ORGANIZATION);
            if (!memberships.existsById(
                    new OrganizationMembershipEntity.Key(organizationId, member))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN);
            }
        }
        return repository
                .findById(organizationId)
                .map(OrganizationDirectoryService::toDto)
                .orElseThrow(
                        () ->
                                new ResponseStatusException(
                                        HttpStatus.NOT_FOUND, "Организация не найдена"));
    }

    /** Ищет подключённые организации по фрагменту названия или точному ИНН либо ОГРН. */
    public List<TransporterOrganizationDto> findAllOrganizations(
            String search, int offset, int limit) {
        return repository
                .findAllMatchingSearch(
                        search == null ? "" : search.strip(),
                        CurrentAccount.hasPermission(REVIEW_ORGANIZATIONS)
                                ? null
                                : accounts.requireAccountType(AccountType.ORGANIZATION),
                        new OffsetPage(offset, limit))
                .stream()
                .map(OrganizationDirectoryService::toDto)
                .toList();
    }

    /** Возвращает краткие сведения организаций для формы вступления. */
    public List<OrganizationMembershipOption> findMembershipOptions(
            String search, int offset, int limit) {
        accounts.requireAccountType(AccountType.ORGANIZATION);
        if (search.isBlank()) {
            return List.of();
        }
        return repository.findAllMatchingSearch(search.strip(), null, new OffsetPage(offset, limit))
                .stream()
                .map(
                        organization ->
                                new OrganizationMembershipOption(
                                        organization.getId(), organization.getName(), organization.getInn()))
                .toList();
    }

    private static TransporterOrganizationDto toDto(TransporterOrganizationEntity organization) {
        return new TransporterOrganizationDto(
                organization.getId(),
                organization.getName(),
                organization.getInn(),
                organization.getOgrn(),
                organization.getLegalAddress(),
                organization.getCreatedAt().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
    }
}
