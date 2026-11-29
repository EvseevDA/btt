package com.github.evseevda.domainlogicmodule.organization.domain;

/** Действия, которые представитель может делегировать участнику организации. */
public enum OrganizationPermission {
    CONFIRM_MEMBERS,
    SUBMIT_INITIAL_REGISTRATION,
    SUBMIT_AMENDMENT,
    SUBMIT_CANCELLATION,
    PUBLISH_TRIPS
}
