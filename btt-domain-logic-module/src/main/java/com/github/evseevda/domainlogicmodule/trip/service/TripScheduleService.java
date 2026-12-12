package com.github.evseevda.domainlogicmodule.trip.service;

import com.github.evseevda.domainlogic.model.CreateTrip;
import com.github.evseevda.domainlogic.model.TripDto;
import com.github.evseevda.domainlogicmodule.catalog.repository.RouteRepository;
import com.github.evseevda.domainlogicmodule.catalog.repository.TransportPointRepository;
import com.github.evseevda.domainlogicmodule.catalog.repository.TransporterRepository;
import com.github.evseevda.domainlogicmodule.identity.security.CurrentAccount;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationMembershipEntity.Key;
import com.github.evseevda.domainlogicmodule.organization.domain.OrganizationPermission;
import com.github.evseevda.domainlogicmodule.organization.repository.OrganizationMembershipRepository;
import com.github.evseevda.domainlogicmodule.route.domain.RouteEntity;
import com.github.evseevda.domainlogicmodule.route.domain.TransportPointEntity;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransportKindEntity;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterStatus;
import com.github.evseevda.domainlogicmodule.trip.domain.TripEntity;
import com.github.evseevda.domainlogicmodule.trip.domain.TripSeatEntity;
import com.github.evseevda.domainlogicmodule.trip.repository.TripRepository;
import com.github.evseevda.domainlogicmodule.trip.repository.TripSeatRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Публикует рейсы активных перевозчиков вместе с доступными местами. */
@Service
@Profile("!mock-api")
public class TripScheduleService {
    private final TransporterRepository transporters;
    private final RouteRepository routes;
    private final TransportPointRepository points;
    private final OrganizationMembershipRepository memberships;
    private final TripRepository trips;
    private final TripSeatRepository seats;

    /** Подключает справочники, членства и расписание. */
    public TripScheduleService(
            TransporterRepository transporters,
            RouteRepository routes,
            TransportPointRepository points,
            OrganizationMembershipRepository memberships,
            TripRepository trips,
            TripSeatRepository seats) {
        this.transporters = transporters;
        this.routes = routes;
        this.points = points;
        this.memberships = memberships;
        this.trips = trips;
        this.seats = seats;
    }

    /** Проверяет полномочия представителя и публикует рейс доступного ему перевозчика. */
    @Transactional
    public TripDto createTrip(CreateTrip form) {
        var user = CurrentAccount.getUserId();
        var carrier =
                transporters
                        .findByIdForSchedulingWithLock(form.getTransporterId())
                        .orElseThrow(
                                () ->
                                        new ResponseStatusException(
                                                HttpStatus.NOT_FOUND, "Перевозчик не найден"));
        if (memberships
                .findById(new Key(carrier.getOrganization().getId(), user))
                .filter(member -> member.hasPermission(OrganizationPermission.PUBLISH_TRIPS))
                .isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Нет права публиковать рейсы этого перевозчика");
        }
        if (carrier.getStatus() != TransporterStatus.REGISTERED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Регистрация перевозчика должна действовать");
        }
        var departureAt = form.getDepartureAt().toInstant();
        var arrivalAt = form.getArrivalAt().toInstant();
        if (!departureAt.isAfter(Instant.now()) || !arrivalAt.isAfter(departureAt)) {
            throw bad("Рейс должен отправляться в будущем и прибывать после отправления");
        }
        var fares = new LinkedHashMap<String, BigDecimal>();
        for (var seat : form.getSeats()) {
            if (seat == null || seat.getSeatCode() == null || seat.getSeatCode().isBlank()) {
                throw bad("Укажите код каждого места");
            }
            var price = seat.getPrice();
            if (price == null || price.signum() < 0
                    || price.compareTo(new BigDecimal("9999999999.99")) > 0
                    || price.stripTrailingZeros().scale() > 2) {
                throw bad("Укажите цену места от 0 до 9 999 999 999,99 ₽ с точностью до копейки");
            }
            String code = seat.getSeatCode().strip();
            if (fares.putIfAbsent(code, price.setScale(2, RoundingMode.UNNECESSARY)) != null) {
                throw bad("Код места «" + code + "» уже использован");
            }
        }
        var lowestPrice = fares.values().stream().min(BigDecimal::compareTo)
                .orElseThrow(() -> bad("Добавьте хотя бы одно место"));
        var route =
                routes.save(
                        createRoute(form, carrier.getTransportKind(), Duration.between(departureAt, arrivalAt)));
        var trip =
                trips.save(
                        new TripEntity(
                                route,
                                carrier,
                                LocalDateTime.ofInstant(departureAt, ZoneOffset.UTC),
                                LocalDateTime.ofInstant(arrivalAt, ZoneOffset.UTC),
                                lowestPrice));
        seats.saveAll(fares.entrySet().stream()
                .map(fare -> new TripSeatEntity(trip.getId(), fare.getKey(), fare.getValue())).toList());
        return trips.findTripById(trip.getId()).orElseThrow();
    }

    private RouteEntity createRoute(CreateTrip form, TransportKindEntity kind, Duration elapsed) {
        var departureId = form.getDeparturePointId();
        var destinationId = form.getDestinationPointId();
        if (departureId.equals(destinationId)) {
            throw bad("Выберите разные пункты отправления и назначения");
        }
        var compatiblePoints =
                points.findAllByTransportKindIdAndPointIds(
                                kind.getId(), List.of(departureId, destinationId))
                        .stream()
                        .collect(Collectors.toMap(TransportPointEntity::getId, Function.identity()));
        if (compatiblePoints.size() != 2) {
            throw bad("Оба пункта должны быть в справочнике для вида транспорта перевозчика");
        }

        long minutes = elapsed.toMinutes();
        if (!elapsed.minusMinutes(minutes).isZero()) {
            minutes++;
        }
        if (minutes > Integer.MAX_VALUE) {
            throw bad("Слишком большая продолжительность рейса");
        }
        return new RouteEntity(
                compatiblePoints.get(departureId), compatiblePoints.get(destinationId), (int) minutes, kind);
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
