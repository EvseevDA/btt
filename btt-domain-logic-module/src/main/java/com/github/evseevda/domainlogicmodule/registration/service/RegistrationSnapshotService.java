package com.github.evseevda.domainlogicmodule.registration.service;

import com.github.evseevda.domainlogic.model.TransporterSnapshotInput;
import com.github.evseevda.domainlogicmodule.catalog.repository.TransportKindRepository;
import com.github.evseevda.domainlogicmodule.organization.repository.OrganizationRepository;
import com.github.evseevda.domainlogicmodule.registration.certificate.service.RegistrationCertificateNumberService;
import com.github.evseevda.domainlogicmodule.registration.repository.RegistrationSnapshotRepository;
import com.github.evseevda.domainlogicmodule.trip.domain.TripStatus;
import com.github.evseevda.domainlogicmodule.trip.repository.TripRepository;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Component
@Profile("!mock-api")
class RegistrationSnapshotService {
    private final RegistrationSnapshotRepository repository;
    private final OrganizationRepository organizations;
    private final TransportKindRepository transportKinds;
    private final RegistrationCertificateNumberService certificateNumberService;
    private final ObjectMapper json;
    private final TripRepository trips;

    RegistrationSnapshotService(
            RegistrationSnapshotRepository repository,
            OrganizationRepository organizations,
            TransportKindRepository transportKinds,
            RegistrationCertificateNumberService certificateNumberService,
            ObjectMapper json,
            TripRepository trips) {
        this.repository = repository;
        this.organizations = organizations;
        this.transportKinds = transportKinds;
        this.certificateNumberService = certificateNumberService;
        this.json = json;
        this.trips = trips;
    }

    String validateAndSerializeTransporterSnapshot(TransporterSnapshotInput data) {
        if (data == null || data.getTransportKindId() == null || data.getLicenses() == null
                || data.getName() == null || data.getName().isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Укажите данные перевозчика и лицензии");
        }
        if (!repository.existsTransportKindById(data.getTransportKindId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Неизвестный вид транспорта");
        }
        var licenseNumbers = new HashSet<String>();
        for (var license : data.getLicenses()) {
            if (license == null
                    || license.getLicenseNumber() == null
                    || license.getLicenseNumber().isBlank()
                    || !licenseNumbers.add(license.getLicenseNumber().strip())
                    || license.getIssuedAt() == null
                    || license.getExpiresAt() == null
                    || license.getExpiresAt().isBefore(license.getIssuedAt())
                    || license.getIssuingAuthority() == null
                    || license.getIssuingAuthority().isBlank()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Проверьте реквизиты лицензий");
            }
        }
        return json.writeValueAsString(data);
    }

    UUID getCurrentTransporterVersionId(UUID transporter) {
        return repository
                .findCurrentVersionIdByTransporterId(transporter)
                .orElseThrow(
                        () ->
                                new ResponseStatusException(
                                        HttpStatus.CONFLICT, "У перевозчика нет версии"));
    }

    UUID applyRegistrationSnapshot(
            UUID requestId,
            UUID organization,
            UUID transporter,
            UUID source,
            int type,
            String proposed,
            String description) {
        boolean initial = type == 1;
        boolean cancellation = type == 3 || type == 4;
        UUID id = initial ? requestId : transporter;
        var data = cancellation ? null : json.readValue(proposed, TransporterSnapshotInput.class);
        UUID kind =
                cancellation
                        ? repository.getTransportKindIdByVersionId(source)
                        : data.getTransportKindId();
        int status = cancellation ? 2 : 1;
        String name;
        String number = reserveNumber(requestId, organization, transporter, type, proposed);
        if (initial) {
            name = data.getName() == null ? "Перевозчик " + id : data.getName().strip();
            repository.insertTransporter(id, organization, kind, name);
        } else {
            var current = repository.lockTransporterById(id);
            if (!getCurrentTransporterVersionId(id).equals(source)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT, "Исходная версия перевозчика изменилась");
            }
            name = cancellation || data.getName() == null ? current.getName() : data.getName().strip();
            repository.updateTransporter(kind, status, id, name);
            trips.cancelUpcomingTrips(id, TripStatus.SCHEDULED, TripStatus.CANCELLED,
                    LocalDateTime.now(Clock.systemUTC()));
        }
        UUID version = UUID.randomUUID();
        repository.insertVersion(id, version, kind, status, name);
        if (cancellation) {
            repository.copyVersionLicenses(version, source);
        } else {
            for (var license : data.getLicenses()) {
                repository.insertLicense(
                        UUID.randomUUID(),
                        id,
                        version,
                        source,
                        license.getLicenseNumber().strip(),
                        license.getIssuedAt(),
                        license.getExpiresAt(),
                        license.getIssuingAuthority().strip());
            }
        }
        saveCertificateVersion(id, number, version, initial, cancellation, description);
        return id;
    }

    String reserveNumber(UUID requestId, UUID organization, UUID transporter, int type, String proposed) {
        if (type == 3 || type == 4) {
            return repository.getCertificateNumberByTransporterId(transporter);
        }
        var data = json.readValue(proposed, TransporterSnapshotInput.class);
        var current = transporter == null ? null : repository.lockTransporterById(transporter);
        if (current != null && current.getTransportKind().getId().equals(data.getTransportKindId())
                && (data.getName() == null || current.getName().equals(data.getName().strip()))) {
            return repository.getCertificateNumberByTransporterId(transporter);
        }
        UUID owner = transporter == null ? requestId : transporter;
        var organizationEntity = organizations.findById(organization).orElseThrow();
        var kind = transportKinds.findById(data.getTransportKindId()).orElseThrow();
        String name = data.getName() == null
                ? (current == null ? "Перевозчик " + owner : current.getName())
                : data.getName().strip();
        String number = certificateNumberService.generateNumber(organizationEntity, name, kind);
        if (!repository.reserveCertificateNumber(organization, owner, number)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Такой номер РУ уже закреплён за другим перевозчиком. Измените название перевозчика.");
        }
        return number;
    }

    private void saveCertificateVersion(
            UUID transporter, String number, UUID version,
            boolean initial, boolean cancellation, String description) {
        UUID certificate;
        UUID previous = null;
        if (initial) {
            certificate = UUID.randomUUID();
            repository.insertCertificate(certificate, transporter, number);
        } else {
            certificate = repository.getCertificateIdByTransporterIdWithLock(transporter);
            previous = repository.getLatestCertificateVersionIdByCertificateId(certificate);
            repository.updateCertificateVersionStatus(previous, cancellation ? 3 : 2);
            if (cancellation) {
                repository.revokeCertificate(certificate);
            }
        }
        repository.insertCertificateVersion(
                UUID.randomUUID(), certificate, version, previous, description, cancellation, number);
    }
}
