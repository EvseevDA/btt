INSERT INTO transport_kind (id, name)
SELECT md5('btt:transport_kind:' || name)::uuid, name
FROM (VALUES ('Скоростной поезд'), ('Паром')) AS kinds(name)
ON CONFLICT (name) DO NOTHING;

WITH seed(code, city, name, kinds) AS (
    VALUES
        ('mos-leningradsky', 'Москва', 'Ленинградский вокзал', ARRAY['Скоростной поезд']),
        ('spb-moskovsky', 'Санкт-Петербург', 'Московский вокзал', ARRAY['Скоростной поезд']),
        ('spb-ladozhsky', 'Санкт-Петербург', 'Ладожский вокзал', ARRAY['Поезд']),
        ('yek-station', 'Екатеринбург', 'Вокзал Екатеринбург-Пассажирский', ARRAY['Поезд']),
        ('nsk-station', 'Новосибирск', 'Вокзал Новосибирск-Главный', ARRAY['Поезд']),
        ('irk-station', 'Иркутск', 'Вокзал Иркутск-Пассажирский', ARRAY['Поезд']),
        ('vvo-station', 'Владивосток', 'Железнодорожный вокзал Владивостока', ARRAY['Поезд']),
        ('svx', 'Екатеринбург', 'Аэропорт Кольцово', ARRAY['Самолёт']),
        ('ovb', 'Обь', 'Аэропорт Толмачёво', ARRAY['Самолёт']),
        ('vvo', 'Артём', 'Аэропорт Владивосток (Кневичи)', ARRAY['Самолёт']),
        ('kgd', 'Храброво', 'Аэропорт Храброво', ARRAY['Самолёт']),
        ('ikt', 'Иркутск', 'Аэропорт Иркутск', ARRAY['Самолёт']),
        ('vko', 'Москва', 'Аэропорт Внуково', ARRAY['Самолёт']),
        ('vvo-terminal', 'Владивосток', 'Морской вокзал', ARRAY['Водный транспорт', 'Паром']),
        ('slavyanka-terminal', 'Славянка', 'Морской пассажирский терминал', ARRAY['Водный транспорт', 'Паром']),
        ('yek-south-bus', 'Екатеринбург', 'Южный автовокзал', ARRAY['Автобус']),
        ('nsk-bus', 'Новосибирск', 'Автовокзал «Главный»', ARRAY['Автобус']),
        ('spb-bus', 'Санкт-Петербург', 'Автовокзал на Обводном канале', ARRAY['Автобус']),
        ('vvo-bus', 'Владивосток', 'Автовокзал Владивостока', ARRAY['Автобус'])
), points AS (
    INSERT INTO transport_point (id, city, name)
    SELECT md5('btt:transport_point:' || code)::uuid, city, name FROM seed
    ON CONFLICT (city, name) DO UPDATE SET city = EXCLUDED.city
    RETURNING id, city, name
)
INSERT INTO transport_point_kind (transport_point_id, transport_kind_id)
SELECT point.id, kind.id
FROM points point JOIN seed USING (city, name)
JOIN transport_kind kind ON kind.name = ANY (seed.kinds)
ON CONFLICT DO NOTHING;

ALTER TABLE request ADD COLUMN request_number varchar(400);
UPDATE request r
SET request_number = 'РФ.' || (ARRAY['РЕГ', 'ВИ', 'ОТМ', 'ОТМАДМ'])[r.type] || '.' || o.inn || '.' ||
    regexp_replace(trim(COALESCE(
        (SELECT v.name FROM transporter_version v WHERE v.id = r.source_transporter_version_id),
        (r.proposed_data::jsonb)->>'name',
        (SELECT t.name FROM transporter t WHERE t.id = r.transporter_id),
        o.name
    )), '[[:space:]]+', '_', 'g')
FROM transporter_organization o WHERE o.id = r.organization_id;
ALTER TABLE request ALTER COLUMN request_number SET NOT NULL;

-- При отмене перестаёт действовать и та версия, которую она заменила.
UPDATE transporter_registration_certificate_version previous
SET status = 3
FROM transporter_registration_certificate_version cancellation
JOIN transporter_registration_certificate certificate ON certificate.id = cancellation.certificate_id
WHERE certificate.status = 2 AND cancellation.status = 3
    AND previous.id = cancellation.previous_version_id;
