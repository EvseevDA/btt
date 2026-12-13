-- Используем Unicode-преобразование регистра и на базах с локалью C.
UPDATE request
SET request_number = upper(request_number COLLATE "und-x-icu")
WHERE request_number <> upper(request_number COLLATE "und-x-icu");
