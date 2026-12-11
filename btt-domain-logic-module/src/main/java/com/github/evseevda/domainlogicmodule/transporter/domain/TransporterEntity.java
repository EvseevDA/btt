package com.github.evseevda.domainlogicmodule.transporter.domain;

import com.github.evseevda.domainlogicmodule.transporter.conversion.TransporterStatusConverter;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;

/** Постоянная запись перевозчика с организацией и текущим состоянием регистрации. */
@Entity
@Getter
@Table(name = "transporter")
public class TransporterEntity {
    /** Идентификатор записи. */
    @Id
    @Column(name = "id", nullable = false)
    private UUID id;

    /** Организация перевозчика. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organization_id", nullable = false)
    private TransporterOrganizationEntity organization;

    /** Название перевозчика. */
    @Column(name = "name", nullable = false)
    private String name;

    /** Вид транспорта. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "transport_kind_id", nullable = false)
    private TransportKindEntity transportKind;

    /** Текущее состояние записи. */
    @Convert(converter = TransporterStatusConverter.class)
    @Column(name = "status", nullable = false)
    private TransporterStatus status;

    /** Время создания записи в UTC. */
    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    protected TransporterEntity() {}

    /** Создаёт новую запись с уже выделенным идентификатором. */
    public TransporterEntity(
            UUID id,
            TransporterOrganizationEntity organization,
            String name,
            TransportKindEntity transportKind,
            TransporterStatus status,
            LocalDateTime createdAt) {
        this.id = id;
        this.organization = organization;
        this.name = name;
        this.transportKind = transportKind;
        this.status = status;
        this.createdAt = createdAt;
    }

    /** Применяет тип и статус последнего снимка. */
    public void revise(String name, TransportKindEntity kind, TransporterStatus state) {
        this.name = name;
        transportKind = kind;
        status = state;
    }
}
