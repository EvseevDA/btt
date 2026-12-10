ALTER TABLE "user" ADD COLUMN account_type varchar(20);

UPDATE "user" u
SET account_type = CASE
    WHEN EXISTS (SELECT FROM user_roles r WHERE r.user_id = u.id) THEN 'PORTAL_STAFF'
    WHEN EXISTS (SELECT FROM transporter_organization_users m WHERE m.user_id = u.id)
      OR EXISTS (SELECT FROM organization_request r WHERE r.applicant_id = u.id) THEN 'ORGANIZATION'
    ELSE 'PASSENGER'
END;

ALTER TABLE "user"
    ALTER COLUMN account_type SET NOT NULL,
    ADD CONSTRAINT ck_user_account_type
        CHECK (account_type IN ('PASSENGER', 'ORGANIZATION', 'PORTAL_STAFF'));
