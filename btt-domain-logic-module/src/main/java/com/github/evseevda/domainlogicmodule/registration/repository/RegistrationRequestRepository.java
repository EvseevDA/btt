package com.github.evseevda.domainlogicmodule.registration.repository;

import com.github.evseevda.domainlogic.model.TransporterRequestDto;
import com.github.evseevda.domainlogicmodule.registration.request.domain.TransporterRequestEntity;
import com.github.evseevda.domainlogicmodule.registration.request.domain.TransporterRequestType;
import java.util.Collection;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Управляет заявлением, его решением и результатами команд Zeebe в транзакции процесса. */
public interface RegistrationRequestRepository
        extends JpaRepository<TransporterRequestEntity, UUID>, RegistrationRequestRepositoryCustom {
    /** Проверяет наличие заявления одного из указанных видов по перевозчику. */
    boolean existsByTransporterIdAndTypeIn(UUID transporterId, Collection<TransporterRequestType> types);

    /** Проверяет, подавалось ли другое заявление одного из указанных видов. */
    boolean existsByTransporterIdAndTypeInAndIdNotAndSubmittedAtIsNotNull(
            UUID transporterId, Collection<TransporterRequestType> types, UUID requestId);

    /** Организация и состояние перевозчика для проверки заявки. */
    record TransporterRegistrationProjection(UUID organization, int status) {}

    /** Внешняя карточка заявки и внутренние данные обработки. */
    record RegistrationRequestProjection(
            TransporterRequestDto dto,
            String pendingAction,
            UUID pendingCommand,
            String proposedData) {}
}
