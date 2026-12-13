package com.github.evseevda.domainlogicmodule.registration.repository;

import com.github.evseevda.domainlogic.model.TransporterRequestDto;
import com.github.evseevda.domainlogicmodule.registration.request.domain.TransporterRequestEntity;
import com.github.evseevda.domainlogicmodule.registration.request.domain.TransporterRequestStatus;
import com.github.evseevda.domainlogicmodule.registration.request.domain.TransporterRequestType;
import java.util.Collection;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Управляет заявлением, его решением и результатами команд Zeebe в транзакции процесса. */
public interface RegistrationRequestRepository
        extends JpaRepository<TransporterRequestEntity, UUID>, RegistrationRequestRepositoryCustom {
    /** Проверяет наличие заявления перевозчика в одном из указанных статусов. */
    boolean existsByTransporterIdAndStatusIn(UUID transporterId, Collection<TransporterRequestStatus> statuses);

    /** Проверяет наличие заявления перевозчика с указанными видом и статусом. */
    boolean existsByTransporterIdAndTypeInAndStatusIn(
            UUID transporterId, Collection<TransporterRequestType> types, Collection<TransporterRequestStatus> statuses);

    /** Организация и состояние перевозчика для проверки заявки. */
    record TransporterRegistrationProjection(UUID organization, int status) {}

    /** Внешняя карточка заявки и внутренние данные обработки. */
    record RegistrationRequestProjection(
            TransporterRequestDto dto,
            String pendingAction,
            UUID pendingCommand,
            String proposedData) {}
}
