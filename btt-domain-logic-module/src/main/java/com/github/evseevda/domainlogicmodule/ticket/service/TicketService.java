package com.github.evseevda.domainlogicmodule.ticket.service;

import com.github.evseevda.domainlogic.model.BookTicket;
import com.github.evseevda.domainlogic.model.TicketDto;
import com.github.evseevda.domainlogicmodule.identity.domain.AccountType;
import com.github.evseevda.domainlogicmodule.identity.service.AccountService;
import com.github.evseevda.domainlogicmodule.ticket.domain.TicketStatus;
import com.github.evseevda.domainlogicmodule.ticket.repository.TicketRepository;
import com.github.evseevda.domainlogicmodule.trip.domain.TripSeatEntity;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Управляет билетами текущего пользователя и резервирует места транзакционно. */
@Service
@Profile("!mock-api")
public class TicketService {
    private final TicketRepository repository;
    private final AccountService accounts;

    /** Создаёт сервис с доступом к базе данных. */
    public TicketService(TicketRepository repository, AccountService accounts) {
        this.repository = repository;
        this.accounts = accounts;
    }

    /** Читает билет только в пределах аккаунта текущего пользователя. */
    public TicketDto getTicketById(UUID ticketId) {
        return getOwnedTicket(ticketId, accounts.requireAccountType(AccountType.PASSENGER));
    }

    /** Читает билеты текущего пользователя с фильтром по рейсу. */
    public List<TicketDto> findAllTickets(UUID trip, int offset, int limit) {
        UUID user = accounts.requireAccountType(AccountType.PASSENGER);
        return repository.findAllTicketsByUserId(user, trip, offset, limit);
    }

    /** Бронирует выбранное или первое доступное место, фиксируя цену места в билете. */
    @Transactional
    public TicketDto bookTicket(BookTicket form) {
        UUID user = accounts.requireAccountType(AccountType.PASSENGER);
        UUID trip = form.getTripId();
        var fare =
                repository
                        .findFareByTripIdWithLock(trip)
                        .orElseThrow(
                                () ->
                                        new ResponseStatusException(
                                                HttpStatus.NOT_FOUND, "Рейс не найден"));
        if (!fare.bookable() || fare.price() == null) {
            throw conflict("Бронирование рейса недоступно");
        }

        var seat = lockSeat(trip, form.getSeatCode());
        UUID ticket = UUID.randomUUID();
        try {
            int inserted =
                    repository.insertTicket(
                            ticket,
                            trip,
                            user,
                            seat.getId().seatCode(),
                            seat.getPrice(),
                            TicketStatus.BOOKED.getId());
            if (inserted == 0) {
                throw conflict("Место занято или рейс уже отправился");
            }
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Место уже забронировано", ex);
        }
        return getOwnedTicket(ticket, user);
    }

    /**
     * Отменяет билет его владельцем до отправления. Повторная отмена возвращает тот же результат.
     */
    @Transactional
    public TicketDto cancelTicket(UUID ticketId) {
        UUID user = accounts.requireAccountType(AccountType.PASSENGER);
        var ticket = getOwnedTicket(ticketId, user);
        if (ticket.getStatus() == TicketStatus.CANCELLED.getId()) {
            return ticket;
        }
        int changed =
                repository.cancelTicket(
                        ticketId,
                        user,
                        TicketStatus.BOOKED.getId(),
                        TicketStatus.CANCELLED.getId());
        var updated = getOwnedTicket(ticketId, user);
        if (changed == 0 && updated.getStatus() != TicketStatus.CANCELLED.getId()) {
            throw conflict("Отмена доступна до отправления рейса");
        }
        return updated;
    }

    private TicketDto getOwnedTicket(UUID ticketId, UUID userId) {
        return repository
                .findTicketByIdAndUserId(ticketId, userId)
                .orElseThrow(TicketService::notFound);
    }

    private TripSeatEntity lockSeat(UUID trip, String code) {
        if (code != null && !code.isBlank()) {
            return repository
                    .findSeatByTripIdAndCodeWithLock(trip, code.strip())
                    .orElseThrow(
                            () ->
                                    new ResponseStatusException(
                                            HttpStatus.NOT_FOUND, "Место рейса не найдено"));
        }
        return repository
                .findAvailableSeatByTripIdWithLock(trip, TicketStatus.BOOKED.getId())
                .orElseThrow(() -> conflict("Нет свободных мест"));
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Билет не найден");
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
