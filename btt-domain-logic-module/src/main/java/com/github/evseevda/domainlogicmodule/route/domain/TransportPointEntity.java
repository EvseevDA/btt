package com.github.evseevda.domainlogicmodule.route.domain;

import com.github.evseevda.domainlogicmodule.transporter.domain.TransportKindEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.Table;
import java.util.Set;
import java.util.UUID;
import lombok.Getter;

/** Справочный пункт отправления или назначения для одного или нескольких видов транспорта. */
@Entity
@Getter
@Table(name = "transport_point")
public class TransportPointEntity {
    @Id
    @Column(name = "id", nullable = false)
    private UUID id;

    @Column(name = "city", nullable = false, length = 120)
    private String city;

    @Column(name = "name", nullable = false, length = 120)
    private String name;

    @ManyToMany
    @JoinTable(
            name = "transport_point_kind",
            joinColumns = @JoinColumn(name = "transport_point_id"),
            inverseJoinColumns = @JoinColumn(name = "transport_kind_id"))
    private Set<TransportKindEntity> transportKinds;

    protected TransportPointEntity() {}

    /** Возвращает название пункта с городом для отображения в маршруте. */
    public String getDisplayName() {
        return city + ", " + name;
    }
}
