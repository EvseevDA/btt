package com.github.evseevda.domainlogicmodule.route.domain;

import com.github.evseevda.domainlogicmodule.transporter.domain.TransportKindEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;

/** Маршрут между пунктами отправления и назначения для заданного вида транспорта. */
@Entity
@Getter
@Table(name = "route")
public class RouteEntity {
    /** Идентификатор записи. */
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false)
    private UUID id;

    /** Название пункта отправления на момент создания маршрута. */
    @Column(name = "source", nullable = false, length = 255)
    private String source;

    /** Название пункта назначения на момент создания маршрута. */
    @Column(name = "dest", nullable = false, length = 255)
    private String dest;

    /** Справочный пункт отправления. Для старых маршрутов может отсутствовать. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "departure_point_id")
    private TransportPointEntity departurePoint;

    /** Справочный пункт назначения. Для старых маршрутов может отсутствовать. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "destination_point_id")
    private TransportPointEntity destinationPoint;

    /** Продолжительность маршрута в минутах. */
    @Column(name = "duration", nullable = false)
    private int duration;

    /** Вид транспорта. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "transport_kind_id", nullable = false)
    private TransportKindEntity transportKind;

    protected RouteEntity() {}

    /** Создаёт маршрут для указанного вида транспорта. */
    public RouteEntity(
            TransportPointEntity departurePoint,
            TransportPointEntity destinationPoint,
            int duration,
            TransportKindEntity transportKind) {
        this.departurePoint = departurePoint;
        this.destinationPoint = destinationPoint;
        this.source = departurePoint.getDisplayName();
        this.dest = destinationPoint.getDisplayName();
        this.duration = duration;
        this.transportKind = transportKind;
    }
}
