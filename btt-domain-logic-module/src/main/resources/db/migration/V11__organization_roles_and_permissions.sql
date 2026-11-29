ALTER TABLE transporter_organization_users
    ADD COLUMN membership_role varchar(24) NOT NULL DEFAULT 'MEMBER',
    ADD CONSTRAINT ck_organization_membership_role CHECK (membership_role IN ('MEMBER', 'REPRESENTATIVE'));

CREATE TABLE organization_member_permission (
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    permission varchar(40) NOT NULL CHECK (permission IN (
        'CONFIRM_MEMBERS', 'SUBMIT_INITIAL_REGISTRATION', 'SUBMIT_AMENDMENT',
        'SUBMIT_CANCELLATION', 'PUBLISH_TRIPS'
    )),
    PRIMARY KEY (organization_id, user_id, permission),
    FOREIGN KEY (organization_id, user_id)
        REFERENCES transporter_organization_users (organization_id, user_id) ON DELETE CASCADE
);

UPDATE transporter_organization_users m
SET membership_role = 'REPRESENTATIVE'
WHERE m.can_represent AND m.can_confirm_members AND EXISTS (
    SELECT 1 FROM organization_request r
    WHERE r.organization_id = m.organization_id AND r.applicant_id = m.user_id
      AND r.type = 1 AND r.status = 2
);

INSERT INTO organization_member_permission (organization_id, user_id, permission)
SELECT m.organization_id, m.user_id, p.permission
FROM transporter_organization_users m
CROSS JOIN (VALUES ('SUBMIT_INITIAL_REGISTRATION'), ('SUBMIT_AMENDMENT'),
                   ('SUBMIT_CANCELLATION'), ('PUBLISH_TRIPS')) p(permission)
WHERE m.can_represent AND m.membership_role = 'MEMBER';

INSERT INTO organization_member_permission (organization_id, user_id, permission)
SELECT organization_id, user_id, 'CONFIRM_MEMBERS'
FROM transporter_organization_users
WHERE can_confirm_members AND membership_role = 'MEMBER';

ALTER TABLE transporter_organization_users DROP COLUMN can_represent, DROP COLUMN can_confirm_members;
