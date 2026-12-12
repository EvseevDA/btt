package com.github.evseevda.domainlogicmodule.registration.certificate.domain;

import com.github.evseevda.domainlogicmodule.registration.certificate.conversion.RegistrationCertificateStatusConverter;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;

/** Регистрационное удостоверение перевозчика с номером последней версии. */
@Entity
@Getter
@Table(name = "transporter_registration_certificate")
public class RegistrationCertificateEntity {
    /** Идентификатор записи. */
    @Id
    @Column(name = "id", nullable = false)
    private UUID id;

    /** Перевозчик, к которому относится запись. */
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "transporter_id", nullable = false)
    private TransporterEntity transporter;

    /** Номер последней версии регистрационного удостоверения. */
    @Column(name = "certificate_number", nullable = false, unique = true, length = 1600)
    private String certificateNumber;

    /** Текущее состояние записи. */
    @Convert(converter = RegistrationCertificateStatusConverter.class)
    @Column(name = "status", nullable = false)
    private RegistrationCertificateStatus status;

    /** Время создания записи в UTC. */
    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    protected RegistrationCertificateEntity() {}

    /** Создаёт новую запись с уже выделенным идентификатором. */
    public RegistrationCertificateEntity(
            UUID id,
            TransporterEntity transporter,
            String certificateNumber,
            RegistrationCertificateStatus status,
            LocalDateTime createdAt) {
        this.id = id;
        this.transporter = transporter;
        this.certificateNumber = certificateNumber;
        this.status = status;
        this.createdAt = createdAt;
    }

    /** Обновляет номер для новой версии удостоверения. */
    public void changeNumber(String number) {
        certificateNumber = number;
    }

    /** Аннулирует удостоверение. */
    public void revoke() {
        status = RegistrationCertificateStatus.REVOKED;
    }
}
