CREATE TABLE transport_point (
    id uuid PRIMARY KEY,
    city varchar(120) NOT NULL,
    name varchar(120) NOT NULL,
    UNIQUE (city, name)
);

CREATE TABLE transport_point_kind (
    transport_point_id uuid NOT NULL REFERENCES transport_point (id),
    transport_kind_id uuid NOT NULL REFERENCES transport_kind (id),
    PRIMARY KEY (transport_point_id, transport_kind_id)
);

CREATE INDEX ix_transport_point_kind_transport_kind_id
    ON transport_point_kind (transport_kind_id, transport_point_id);

WITH seed(code, city, name, kinds) AS (
    VALUES
        ('mos-central-bus', 'Москва', 'Автовокзал «Центральный»', ARRAY['Автобус']),
        ('mos-north-bus', 'Москва', 'Автовокзал «Северные ворота»', ARRAY['Автобус']),
        ('mos-salaryevo', 'Москва', 'Автовокзал «Саларьево»', ARRAY['Автобус']),
        ('mos-krasnogvardeyskiy', 'Москва', 'Автовокзал «Красногвардейский»', ARRAY['Автобус']),
        ('nn-scherbinki', 'Нижний Новгород', 'Автовокзал «Щербинки»', ARRAY['Автобус']),
        ('kazan-2', 'Казань', 'Транспортно-пересадочный узел «Казань-2»', ARRAY['Автобус', 'Поезд']),
        ('mos-kazansky', 'Москва', 'Казанский вокзал', ARRAY['Поезд']),
        ('mos-leningradsky', 'Москва', 'Ленинградский вокзал', ARRAY['Поезд']),
        ('spb-moskovsky', 'Санкт-Петербург', 'Московский вокзал', ARRAY['Поезд']),
        ('kazan-1', 'Казань', 'Железнодорожный вокзал Казань-1', ARRAY['Поезд']),
        ('nn-railway', 'Нижний Новгород', 'Железнодорожный вокзал Нижний Новгород', ARRAY['Поезд']),
        ('svo', 'Химки', 'Аэропорт Шереметьево', ARRAY['Самолёт']),
        ('led', 'Санкт-Петербург', 'Аэропорт Пулково', ARRAY['Самолёт']),
        ('kzn', 'Казань', 'Аэропорт Казань', ARRAY['Самолёт']),
        ('mos-north-river', 'Москва', 'Северный речной вокзал', ARRAY['Водный транспорт']),
        ('mos-south-river', 'Москва', 'Южный речной вокзал', ARRAY['Водный транспорт']),
        ('mos-kievsky-pier', 'Москва', 'Причал «Киевский»', ARRAY['Водный транспорт'])
), points AS (
    INSERT INTO transport_point (id, city, name)
    SELECT md5('btt:transport_point:' || code)::uuid, city, name
    FROM seed
    RETURNING id, city, name
)
INSERT INTO transport_point_kind (transport_point_id, transport_kind_id)
SELECT point.id, kind.id
FROM points point
JOIN seed USING (city, name)
JOIN transport_kind kind ON kind.name = ANY (seed.kinds);

-- У существующих маршрутов текстовые названия могут не соответствовать реальным пунктам.
ALTER TABLE route
    ADD COLUMN departure_point_id uuid,
    ADD COLUMN destination_point_id uuid,
    ADD CONSTRAINT fk_route_departure_point_kind
        FOREIGN KEY (departure_point_id, transport_kind_id)
        REFERENCES transport_point_kind (transport_point_id, transport_kind_id),
    ADD CONSTRAINT fk_route_destination_point_kind
        FOREIGN KEY (destination_point_id, transport_kind_id)
        REFERENCES transport_point_kind (transport_point_id, transport_kind_id),
    ADD CONSTRAINT ck_route_distinct_points CHECK (
        (departure_point_id IS NULL AND destination_point_id IS NULL)
        OR (departure_point_id IS NOT NULL AND destination_point_id IS NOT NULL
            AND departure_point_id <> destination_point_id)
    );

DELETE FROM role_permission WHERE permission = 'catalog.routes.create';
