ALTER TABLE transporter ADD COLUMN name varchar(255);
UPDATE transporter carrier SET name = organization.name
FROM transporter_organization organization WHERE organization.id = carrier.organization_id;
ALTER TABLE transporter ALTER COLUMN name SET NOT NULL;

ALTER TABLE transporter_version ADD COLUMN name varchar(255);
UPDATE transporter_version version SET name = carrier.name
FROM transporter carrier WHERE carrier.id = version.transporter_id;
ALTER TABLE transporter_version ALTER COLUMN name SET NOT NULL;

ALTER TABLE trip_seat ADD COLUMN price numeric(12,2);
UPDATE trip_seat seat SET price = COALESCE(trip.base_price, (
    SELECT ticket.price FROM ticket
    WHERE ticket.trip_id = seat.trip_id AND ticket.seat_code = seat.seat_code
    ORDER BY ticket.booked_at DESC, ticket.id LIMIT 1
), 0)
FROM trip WHERE trip.id = seat.trip_id;
ALTER TABLE trip_seat ALTER COLUMN price SET NOT NULL;
ALTER TABLE trip_seat ADD CONSTRAINT ck_trip_seat_price CHECK (price >= 0);
ALTER TABLE ticket DROP COLUMN ticket_number;

ALTER TABLE transporter_registration_certificate ALTER COLUMN certificate_number TYPE varchar(1600);
ALTER TABLE transporter_registration_certificate_version ADD COLUMN certificate_number varchar(1600);
UPDATE transporter_registration_certificate_version version
SET certificate_number = certificate.certificate_number,
    status = CASE
        WHEN certificate.status = 2 AND version.version_number = (
            SELECT MAX(previous.version_number) FROM transporter_registration_certificate_version previous
            WHERE previous.certificate_id = version.certificate_id
        ) THEN 3
        WHEN version.status = 3 THEN 2
        ELSE version.status
    END
FROM transporter_registration_certificate certificate WHERE certificate.id = version.certificate_id;
ALTER TABLE transporter_registration_certificate_version ALTER COLUMN certificate_number SET NOT NULL;

CREATE TABLE registration_certificate_number (
    number varchar(1600) PRIMARY KEY,
    transporter_id uuid NOT NULL
);
INSERT INTO registration_certificate_number (number, transporter_id)
SELECT certificate_number, transporter_id FROM transporter_registration_certificate;
