package com.github.evseevda.domainlogicmodule.registration.certificate.service;

import com.github.evseevda.domainlogicmodule.transporter.domain.TransportKindEntity;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterOrganizationEntity;
import java.util.Locale;
import org.springframework.stereotype.Service;

/** Формирует человекочитаемые номера регистрационных удостоверений. */
@Service
public class RegistrationCertificateNumberService {
    private static final String COUNTRY_CODE = "РФ";

    /** Создаёт номер в формате {@code РФ.<ИНН организации>.<вид транспорта>}. */
    public String generateNumber(
            TransporterOrganizationEntity organization, TransportKindEntity transportKind) {
        if (organization == null || transportKind == null) {
            throw new IllegalArgumentException("Организация и вид транспорта обязательны");
        }

        String inn = organization.getInn();
        String kind = transportKind.getName();
        if (inn == null || !inn.matches("\\d{10}|\\d{12}")) {
            throw new IllegalArgumentException("ИНН организации должен содержать 10 или 12 цифр");
        }
        if (kind == null || kind.isBlank()) {
            throw new IllegalArgumentException("Не указано название вида транспорта");
        }

        return COUNTRY_CODE + "." + inn + "." + normalizeTransportKind(kind);
    }

    private static String normalizeTransportKind(String name) {
        return name.strip()
                .toUpperCase(Locale.ROOT)
                .replaceAll("\\s+", "_");
    }
}
