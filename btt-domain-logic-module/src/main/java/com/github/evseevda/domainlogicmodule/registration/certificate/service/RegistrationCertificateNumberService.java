package com.github.evseevda.domainlogicmodule.registration.certificate.service;

import com.github.evseevda.domainlogicmodule.transporter.domain.TransportKindEntity;
import com.github.evseevda.domainlogicmodule.transporter.domain.TransporterOrganizationEntity;
import java.text.Normalizer;
import java.util.Locale;
import org.springframework.stereotype.Service;

/** Формирует человекочитаемые номера регистрационных удостоверений. */
@Service
public class RegistrationCertificateNumberService {
    private static final String COUNTRY_CODE = "РФ";

    /** Создаёт номер в формате {@code РФ.<ИНН организации>.<название перевозчика>.<вид транспорта>}. */
    public String generateNumber(
            TransporterOrganizationEntity organization, String carrierName, TransportKindEntity transportKind) {
        if (organization == null || transportKind == null) {
            throw new IllegalArgumentException("Организация и вид транспорта обязательны");
        }

        String inn = organization.getInn();
        String kind = transportKind.getName();
        if (inn == null || !inn.matches("\\d{10}|\\d{12}")) {
            throw new IllegalArgumentException("ИНН организации должен содержать 10 или 12 цифр");
        }
        return COUNTRY_CODE + "." + inn + "." + normalizePart(carrierName) + "." + normalizePart(kind);
    }

    private static String normalizePart(String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Часть номера РУ не может быть пустой");
        }
        return Normalizer.normalize(name, Normalizer.Form.NFC)
                .toUpperCase(Locale.ROOT)
                .replace("%", "%25")
                .replace(".", "%2E")
                .replace("_", "%5F")
                .replaceAll("(?U)^\\s+|\\s+$", "")
                .replaceAll("(?U)\\s+", "_");
    }
}
