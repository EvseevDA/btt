package com.github.evseevda.domainlogicmodule.registration.request.domain;

import java.util.Locale;

/** Виды процессов регистрации перевозчика и их коды. */
public enum TransporterRequestType {
    INITIAL_REGISTRATION(1, "РЕГ"),
    CERTIFICATE_AMENDMENT(2, "ВИ"),
    CANCELLATION_BY_TRANSPORTER(3, "ОТМ"),
    CANCELLATION_BY_PORTAL_ADMINISTRATION(4, "ОТМАДМ");

    private final int id;

    private final String serviceCode;

    TransporterRequestType(int id, String serviceCode) {
        this.id = id;
        this.serviceCode = serviceCode;
    }

    /** Формирует номер по реквизитам заявления на момент создания. */
    public String formatNumber(String inn, String carrierName) {
        String name = carrierName.strip().replaceAll("(?U)\\s+", "_").toUpperCase(Locale.ROOT);
        return "РФ." + serviceCode + "." + inn + "." + name;
    }

    /** Возвращает постоянный числовой код значения для записи в базу. */
    public int getId() {
        return id;
    }

    /** Восстанавливает значение по числовому коду. Неизвестный код вызывает исключение. */
    public static TransporterRequestType fromId(int id) {
        for (TransporterRequestType type : values()) {
            if (type.id == id) {
                return type;
            }
        }
        throw new IllegalArgumentException("Unknown TransporterRequestType ID: " + id);
    }
}
