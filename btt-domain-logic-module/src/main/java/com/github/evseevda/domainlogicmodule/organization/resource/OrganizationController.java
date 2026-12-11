package com.github.evseevda.domainlogicmodule.organization.resource;

import com.github.evseevda.domainlogic.api.OrganizationsApi;
import com.github.evseevda.domainlogic.model.AccountSummary;
import com.github.evseevda.domainlogic.model.CreateOrganizationMember;
import com.github.evseevda.domainlogic.model.RegisterRepresentative;
import com.github.evseevda.domainlogic.model.JoinOrganization;
import com.github.evseevda.domainlogic.model.OrganizationMemberPermissions;
import com.github.evseevda.domainlogic.model.OrganizationRequestDto;
import com.github.evseevda.domainlogic.model.RegisterOrganization;
import com.github.evseevda.domainlogic.model.ReviewOrganizationRequest;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationPermission;
import com.github.evseevda.domainlogicmodule.organization.service.OrganizationMembershipService;
import com.github.evseevda.domainlogicmodule.organization.service.OrganizationRequestService;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/** Предоставляет REST-операции по заявкам организаций и полномочиям их членов. */
@RestController
public class OrganizationController implements OrganizationsApi {
    private final ObjectProvider<OrganizationRequestService> requests;
    private final ObjectProvider<OrganizationMembershipService> memberships;

    /** Создаёт контроллер и связывает его с прикладным сервисом. */
    public OrganizationController(
            ObjectProvider<OrganizationRequestService> requests,
            ObjectProvider<OrganizationMembershipService> memberships) {
        this.requests = requests;
        this.memberships = memberships;
    }

    /** Регистрирует представителя и создаёт заявку на подключение организации. */
    @Override
    public ResponseEntity<OrganizationRequestDto> registerRepresentative(RegisterRepresentative form) {
        var service = requests.getIfAvailable();
        return service == null ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.status(HttpStatus.CREATED).body(service.registerRepresentative(form));
    }

    /** Создаёт аккаунт сотрудника в организации пользователя. */
    @Override
    public ResponseEntity<AccountSummary> createOrganizationMember(UUID organizationId, CreateOrganizationMember form) {
        var service = memberships.getIfAvailable();
        return service == null ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.status(HttpStatus.CREATED).body(service.createOrganizationMember(organizationId, form));
    }

    /** Подаёт заявку на подключение юридического лица к порталу. */
    @Override
    public ResponseEntity<OrganizationRequestDto> submitOrganizationRegistration(
            RegisterOrganization form) {
        var service = requests.getIfAvailable();
        return service == null
                ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.status(HttpStatus.CREATED)
                        .body(service.submitOrganizationRegistration(form));
    }

    /** Подаёт заявку на вступление в существующую организацию. */
    @Override
    public ResponseEntity<OrganizationRequestDto> submitOrganizationMembership(
            JoinOrganization form) {
        var service = requests.getIfAvailable();
        return service == null
                ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.status(HttpStatus.CREATED)
                        .body(service.submitOrganizationMembership(form));
    }

    /** Устанавливает делегированные права участника организации. */
    @Override
    public ResponseEntity<Void> updateOrganizationMemberPermissions(
            UUID organizationId, UUID userId, OrganizationMemberPermissions permissions) {
        var service = memberships.getIfAvailable();
        if (service == null) {
            return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build();
        }
        if (permissions.getPermissions().stream().anyMatch(Objects::isNull)) {
            return ResponseEntity.badRequest().build();
        }
        service.updateOrganizationMemberPermissions(
                organizationId,
                userId,
                permissions.getPermissions().stream()
                        .map(code -> OrganizationPermission.valueOf(code.name()))
                        .collect(Collectors.toSet()));
        return ResponseEntity.noContent().build();
    }

    /** Назначает участника представителем выбранной организации. */
    @Override
    public ResponseEntity<Void> appointOrganizationRepresentative(
            UUID organizationId, UUID userId) {
        var service = memberships.getIfAvailable();
        if (service == null) {
            return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build();
        }
        service.appointOrganizationRepresentative(organizationId, userId);
        return ResponseEntity.noContent().build();
    }

    /** Возвращает карточку доступной заявки организации. */
    @Override
    public ResponseEntity<OrganizationRequestDto> getOrganizationRequest(UUID id) {
        var service = requests.getIfAvailable();
        return service == null
                ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.ok(service.getOrganizationRequestById(id));
    }

    /** Возвращает заявки, доступные пользователю или уполномоченному проверяющему. */
    @Override
    public ResponseEntity<List<OrganizationRequestDto>> listOrganizationRequests(
            Integer type, Integer status, Integer offset, Integer limit) {
        var service = requests.getIfAvailable();
        return service == null
                ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.ok(
                        service.findAllOrganizationRequests(type, status, offset, limit));
    }

    /** Принимает решение по заявке для последующей обработки процессом. */
    @Override
    public ResponseEntity<OrganizationRequestDto> decideOrganizationRequest(
            UUID id, ReviewOrganizationRequest review) {
        var service = requests.getIfAvailable();
        return service == null
                ? ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build()
                : ResponseEntity.accepted().body(service.decideOrganizationRequest(id, review));
    }
}
