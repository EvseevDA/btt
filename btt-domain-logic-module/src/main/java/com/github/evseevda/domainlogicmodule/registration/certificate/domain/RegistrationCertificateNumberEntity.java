package com.github.evseevda.domainlogicmodule.registration.certificate.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;

/** Закрепляет выданный номер за перевозчиком на весь срок хранения истории РУ. */
@Entity
@Getter
@Table(name = "registration_certificate_number")
public class RegistrationCertificateNumberEntity {
    @Id
    @Column(nullable = false, length = 1600)
    private String number;

    @Column(name = "transporter_id", nullable = false)
    private UUID transporterId;

    protected RegistrationCertificateNumberEntity() {}

    /** Сохраняет владельца выделенного номера РУ. */
    public RegistrationCertificateNumberEntity(String number, UUID transporterId) {
        this.number = number;
        this.transporterId = transporterId;
    }
}
