#!/usr/bin/env python3
"""Наполняет локальный портал BTT демонстрационными данными через API."""

import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import getpass
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request


STAFF = (
    ("admin", "Вера Демина", ("PORTAL_ADMIN",), "все права по четырём услугам, подача административной отмены, подключение организаций и создание сотрудников портала"),
    ("manager", "Игорь Сафонов", ("REGISTRATION_MANAGER",), "Назначение исполнителей и рассмотрение заявлений"),
    ("executor", "Олег Крылов", ("REGISTRATION_EXECUTOR",), "Рассмотрение заявлений, выбор согласующего и отправка решений"),
    ("approver", "Марина Лебедева", ("REGISTRATION_APPROVER",), "Согласование назначенных решений и возврат на доработку"),
    ("reviewer", "Нина Романова", ("REGISTRATION_EXECUTOR", "REGISTRATION_APPROVER"),
     "Рассмотрение заявлений и согласование назначенных решений"),
)

STAFF_LABELS = {
    "admin": "Администратор портала",
    "manager": "Начальник отдела рассмотрения заявлений",
    "executor": "Исполнитель",
    "approver": "Согласующий",
    "reviewer": "Исполнитель и согласующий",
}

ORG_PERMISSIONS = {
    "CONFIRM_MEMBERS": "создание аккаунтов сотрудников",
    "SUBMIT_INITIAL_REGISTRATION": "подача заявлений на регистрацию",
    "SUBMIT_AMENDMENT": "подача заявлений на ВИ",
    "SUBMIT_CANCELLATION": "подача заявлений на отмену регистрации",
    "PUBLISH_TRIPS": "публикация рейсов",
}

ORGANIZATIONS = (
    ("center", "Демо Транспорт Центр", "Москва, ул. Садовая, 12", "Анна Белова", (
        ("operator", "Павел Власов", ("SUBMIT_INITIAL_REGISTRATION", "SUBMIT_AMENDMENT", "PUBLISH_TRIPS")),
        ("hr", "Елена Орлова", ("CONFIRM_MEMBERS",)),
    )),
    ("east", "Демо Маршруты Востока", "Владивосток, ул. Светланская, 24", "Андрей Морозов", (
        ("operator", "Ирина Ким", ("SUBMIT_INITIAL_REGISTRATION", "SUBMIT_CANCELLATION", "PUBLISH_TRIPS")),
    )),
    ("north", "Демо Северный Альянс", "Санкт-Петербург, Невский проспект, 48", "Максим Соколов", (
        ("dispatcher", "Юлия Смирнова", ("PUBLISH_TRIPS",)),
        ("clerk", "Дмитрий Волков", ()),
    )),
)

# Ключ, организация, создатель заявления, имя, вид транспорта.
CARRIERS = (
    ("bus", "center", "operator", "Городские линии", "Автобус"),
    ("fast", "center", "operator", "Столичный экспресс", "Скоростной поезд"),
    ("train", "east", "operator", "Сибирские магистрали", "Поезд"),
    ("ferry", "east", "operator", "Приморская переправа", "Паром"),
    ("air", "north", "owner", "Балтийское небо", "Самолёт"),
    ("river", "north", "owner", "Речная панорама", "Водный транспорт"),
    ("old_bus", "east", "operator", "Восточный автобус", "Автобус"),
    ("old_water", "north", "owner", "Старый причал", "Водный транспорт"),
)

# Пункты из каталога, часы отправления в UTC, длительность в минутах и начальная цена.
ROUTES = {
    "bus": ("Москва, Автовокзал «Центральный»", "Нижний Новгород, Автовокзал «Щербинки»", 6, 390, 1250),
    "fast": ("Москва, Ленинградский вокзал", "Санкт-Петербург, Московский вокзал", 7, 235, 3200),
    "train": ("Вокзал Новосибирск-Главный", "Вокзал Иркутск-Пассажирский", 4, 1920, 4200),
    "ferry": ("Владивосток, Морской вокзал", "Славянка, Морской пассажирский терминал", 1, 150, 880),
    "air": ("Аэропорт Пулково", "Аэропорт Шереметьево", 10, 95, 5900),
    "river": ("Северный речной вокзал", "Южный речной вокзал", 9, 180, 1150),
    "old_bus": ("Владивосток, Автовокзал Владивостока", "Екатеринбург, Южный автовокзал", 6, 7800, 6800),
    "old_water": ("Северный речной вокзал", "Причал «Киевский»", 9, 90, 900),
}

PASSENGERS = (("1", "Алиса Тихонова"), ("2", "Никита Фомин"), ("3", "Софья Лазарева"))
TRANSLITERATION = str.maketrans(dict(zip(
    "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
    ("a", "b", "v", "g", "d", "e", "e", "zh", "z", "i", "i", "k", "l", "m", "n", "o", "p",
     "r", "s", "t", "u", "f", "kh", "ts", "ch", "sh", "shch", "", "y", "", "e", "yu", "ya"),
)))
SCRIPT_DIR = Path(__file__).resolve().parent


class SeedError(Exception):
    pass


def demo_username(full_name):
    first_name, *_, surname = full_name.lower().translate(TRANSLITERATION).split()
    return first_name[0] + "." + surname


class ApiError(SeedError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Api:
    def __init__(self, base, timeout):
        self.base = base
        self.timeout = timeout
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def call(self, method, path, token=None, body=None, query=None):
        suffix = "?" + urlencode(query) if query else ""
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if body is not None:
            headers["Content-Type"] = "application/json"
        data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
        request = Request(self.base + "/api/v1" + path + suffix, data, headers, method=method)
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except HTTPError as error:
            try:
                payload = json.loads(error.read())
                detail = payload.get("message", "") if isinstance(payload, dict) else ""
            except (ValueError, OSError):
                detail = ""
            raise ApiError(error.code, f"{method} {path}: HTTP {error.code} {detail}".rstrip()) from None
        except (URLError, TimeoutError, ValueError, OSError) as error:
            raise SeedError(f"{method} {path}: не удалось получить ответ ({error})") from None

    def get(self, path, token=None, **query):
        return self.call("GET", path, token, query=query)

    def all(self, path, token=None, **query):
        result = []
        for offset in range(0, 100000, 100):
            page = self.get(path, token, offset=offset, limit=100, **query)
            result.extend(page)
            if len(page) < 100:
                return result
        raise SeedError(f"Слишком много записей: {path}")

    def login(self, username, password):
        return self.call("POST", "/auth/token", body={"username": username, "password": password})["token"]

    def wait(self, path, token, ready, description, timeout):
        until = time.monotonic() + timeout
        while True:
            result = self.get(path, token)
            if ready(result):
                return result
            if time.monotonic() >= until:
                raise SeedError(f"{description}: не дождались перехода. Последний статус: {result.get('status')}. "
                                "Проверьте Zeebe и повторите запуск с тем же файлом состояния.")
            time.sleep(0.7)


def write_private(path, contents):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        file.write(contents)
        file.flush()
        os.fsync(file.fileno())
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


class Seed:
    def __init__(self, api, bootstrap, state_path, wait_timeout):
        self.api = api
        self.bootstrap = bootstrap
        self.path = state_path
        self.wait_timeout = wait_timeout
        self.tokens = {}
        if state_path.exists():
            self.state = json.loads(state_path.read_text(encoding="utf-8"))
            if self.state.get("version") != 1 or self.state.get("url") != api.base:
                raise SeedError("Файл состояния создан для другого адреса или другой версии скрипта.")
        else:
            self.state = {"version": 1, "url": api.base, "batch": secrets.token_hex(3),
                          "inn_base": 990000000 + secrets.randbelow(9900000),
                          "accounts": {}, "completed": {}, "pending": None}
            self.save()

    def save(self):
        write_private(self.path, json.dumps(self.state, ensure_ascii=False, indent=2) + "\n")

    def post(self, key, path, token=None, body=None):
        done = self.state["completed"]
        if key in done:
            return done[key]
        if self.state["pending"]:
            step = self.state["pending"]
            raise SeedError(f"Неизвестен результат шага «{step['key']}» ({step['path']}). "
                            f"Сверьте его с порталом перед повтором. Журнал: {self.path}")
        self.state["pending"] = {"key": key, "path": path}
        self.save()
        try:
            result = self.api.call("POST", path, token, body)
        except ApiError as error:
            if 400 <= error.status < 500 and error.status not in (408, 429):
                self.state["pending"] = None
                self.save()
            raise
        done[key] = result
        self.state["pending"] = None
        self.save()
        return result

    def credentials(self, key, full_name, role, rights):
        accounts = self.state["accounts"]
        if key not in accounts:
            email = f"demo-{self.state['batch']}-{key.replace('_', '-')}@example.test"
            accounts[key] = {"username": demo_username(full_name), "email": email,
                             "fullName": full_name, "password": "Btt-" + secrets.token_urlsafe(12)}
            self.save()
        accounts[key]["role"] = role
        accounts[key]["rights"] = rights
        return {field: accounts[key][field] for field in ("username", "email", "fullName", "password")}

    def login(self, key):
        data = self.state["accounts"][key]
        if key not in self.tokens:
            self.tokens[key] = self.api.login(data["username"], data["password"])
        return self.tokens[key]

    def wait_status(self, path, token, state, description):
        return self.api.wait(path, token, lambda item: item["status"] == state
                             and not item.get("workflowActionPending"), description, self.wait_timeout)

    def make_staff(self):
        for key, name, roles, rights in STAFF:
            credentials = self.credentials(key, name, STAFF_LABELS[key], rights)
            self.post("staff/" + key, "/users", self.bootstrap, {**credentials, "roleNames": roles})
        return {key: self.login(key) for key, *_ in STAFF}

    def make_organizations(self, admin):
        ids = {}
        for index, (key, name, address, representative, members) in enumerate(ORGANIZATIONS):
            owner_key = key + "-owner"
            owner = self.credentials(owner_key, representative, name + ", представитель",
                                     "все права в организации, включая назначение полномочий и представителей")
            inn_base = str(self.state["inn_base"] + index)
            inn = inn_base + str(sum(int(d) * w for d, w in zip(inn_base, (2, 4, 10, 3, 5, 9, 4, 6, 8))) % 11 % 10)
            ogrn_base = "199" + inn_base
            organization = {"name": name, "inn": inn, "ogrn": ogrn_base + str(int(ogrn_base) % 11 % 10),
                            "legalAddress": address, "authorityEvidence": "Учебная доверенность представителя № " + str(index + 1)}
            request = self.post(f"organization/{key}", "/representative-registrations",
                                body={"account": owner, "organization": organization})
            owner_token = self.login(owner_key)
            path = "/organization-requests/" + request["id"]
            self.post(f"organization/{key}/review", path + "/decision", admin,
                      {"approved": True, "comment": "Реквизиты и полномочия представителя проверены."})
            ids[key] = self.wait_status(path, owner_token, 2, name)["organizationId"]
            for member, full_name, permissions in members:
                member_key = key + "-" + member
                rights = ", ".join(ORG_PERMISSIONS[p] for p in permissions) or "просмотр своей организации и РУ"
                data = self.credentials(member_key, full_name, name + ", сотрудник", rights)
                self.post("member/" + member_key, f"/transporter-organizations/{ids[key]}/members",
                          owner_token, {**data, "permissions": permissions})
                self.login(member_key)
            print(f"Организация подключена: {name}", flush=True)
        return ids

    def make_passengers(self):
        for key, name in PASSENGERS:
            key = "passenger-" + key
            data = self.credentials(key, name, "Пассажир", "поиск рейсов, бронирование, просмотр и отмена своих билетов")
            self.post(key, "/users", body={**data, "accountType": "PASSENGER"})
            self.login(key)

    def create_request(self, key, applicant, form):
        return self.post(f"request/{key}", "/registration-requests", applicant, form)

    def submit_request(self, key, request, applicant):
        path = "/registration-requests/" + request["id"]
        self.post(f"request/{key}/submit", path + "/submit", applicant)
        return path

    def review_request(self, key, path, staff, final=True, description=None, revise=False):
        executor = staff["executor"]
        approver = staff["approver"]
        executor_id = self.api.get("/session", executor)["account"]["id"]
        approver_id = self.api.get("/session", approver)["account"]["id"]
        self.post(f"request/{key}/assign", path + "/assign-executor", staff["manager"], {"executorId": executor_id})
        if f"request/{key}/decision" not in self.state["completed"]:
            self.wait_status(path, executor, 2, key)
        form = {"type": 1, "approverId": approver_id, "comment": "Документы проверены."}
        if description:
            form["changeDescription"] = description
        decision = self.post(f"request/{key}/decision", path + "/decision", executor, form)
        if revise:
            if f"request/{key}/return" not in self.state["completed"]:
                self.wait_status(path, approver, 6, key)
            self.post(f"request/{key}/return", path + "/return", approver,
                      {"revision": decision["revision"], "reason": "Уточнить реквизиты лицензии в комментарии."})
            if f"request/{key}/revised" not in self.state["completed"]:
                self.wait_status(path, executor, 7, key)
            decision = self.post(f"request/{key}/revised", path + "/decision", executor,
                                 {**form, "comment": "Реквизиты лицензии сверены с заявлением."})
        if not final:
            return self.wait_status(path, approver, 6, key)
        if f"request/{key}/approve" not in self.state["completed"]:
            self.wait_status(path, approver, 6, key)
        self.post(f"request/{key}/approve", path + "/approve", approver, {"revision": decision["revision"]})
        return self.wait_status(path, approver, 3, key)

    def publish(self, key, carrier_id, token, points, day_offset, suffix):
        source, dest, hour, minutes, price = ROUTES[key]
        if suffix == "back":
            source, dest = dest, source
        day = (datetime.now(timezone.utc) + timedelta(days=day_offset)).date()
        departure = datetime.combine(day, datetime.min.time(), timezone.utc) + timedelta(hours=hour)
        seats = [{"seatCode": f"{row}{letter}", "price": price + (row - 1) * 90 + index * 50}
                 for row in range(1, 5) for index, letter in enumerate("ABCD")]
        return self.post(f"trip/{key}/{suffix}", "/trips", token, {
            "transporterId": carrier_id, "departurePointId": points[source], "destinationPointId": points[dest],
            "departureAt": departure.isoformat(), "arrivalAt": (departure + timedelta(minutes=minutes)).isoformat(),
            "seats": seats,
        })

    def make_carriers(self, organizations, staff):
        kinds = {kind["name"]: kind["id"] for kind in self.api.all("/transport-kinds")}
        missing = {kind for _, _, _, _, kind in CARRIERS} - kinds.keys()
        if missing:
            raise SeedError("В справочнике отсутствуют виды транспорта: " + ", ".join(sorted(missing)))
        catalogs = {}
        for kind in sorted({carrier[4] for carrier in CARRIERS}):
            points = self.api.all("/transport-points", transportKindId=kinds[kind])
            lookup = {f"{point['city']}, {point['name']}": point["id"] for point in points}
            for point in points:
                if sum(candidate["name"] == point["name"] for candidate in points) == 1:
                    lookup[point["name"]] = point["id"]
            catalogs[kind] = lookup
        for key, _, _, _, kind in CARRIERS:
            if any(point not in catalogs[kind] for point in ROUTES[key][:2]):
                raise SeedError(f"В справочнике нет подходящих пунктов для маршрута {key}.")

        def snapshot(name, kind, license_number):
            year = int(self.state["license_year"])
            return {"name": name, "transportKindId": kinds[kind], "licenses": [{
                "licenseNumber": license_number,
                "issuedAt": f"{year - 1}-01-01",
                "expiresAt": f"{year + 4}-12-31",
                "issuingAuthority": "Учебное управление транспорта",
            }]}

        carriers = {}
        for index, (key, org, member, name, kind) in enumerate(CARRIERS, start=1):
            applicant = self.login(f"{org}-{member}")
            license_number = f"ДЕМО-{self.state['batch'].upper()}-{index:02}"
            form = {"type": 1, "organizationId": organizations[org],
                    "transporterData": snapshot(name, kind, license_number)}
            request = self.create_request(key, applicant, form)
            path = self.submit_request(key, request, applicant)
            result = self.review_request(key, path, staff)
            carriers[key] = (result["transporterId"], kind, license_number)
            print(f"Перевозчик зарегистрирован: {name}", flush=True)

        # Одобряем ВИ с изменением названия: в истории появятся два номера РУ.
        carrier_id, kind, license_number = carriers["bus"]
        token = self.login("center-operator")
        key = "bus-amendment"
        request = self.create_request(key, token, {"type": 2, "transporterId": carrier_id,
            "transporterData": snapshot("Городские линии Плюс", kind, license_number + "-ВИ")})
        path = self.submit_request(key, request, token)
        self.review_request(key, path, staff, description="Изменены название перевозчика и сведения о лицензии.", revise=True)

        # Рейсы старых перевозчиков позволяют показать, как отмена снимает рейсы с продажи.
        for key, requester, request_type in (("old_bus", self.login("east-operator"), 3), ("old_water", staff["admin"], 4)):
            carrier_id, kind, _ = carriers[key]
            publisher = self.login("east-operator" if key == "old_bus" else "north-dispatcher")
            self.publish(key, carrier_id, publisher, catalogs[kind], 14, "cancelled")
            request_key = key + "-cancellation"
            request = self.create_request(request_key, requester, {"type": request_type, "transporterId": carrier_id})
            path = self.submit_request(request_key, request, requester)
            self.review_request(request_key, path, staff)

        carrier_id, kind, license_number = carriers["fast"]
        token = self.login("center-operator")
        key = "fast-amendment"
        request = self.create_request(key, token, {"type": 2, "transporterId": carrier_id,
            "transporterData": snapshot("Столичный экспресс", kind, license_number + "-ВИ")})
        path = self.submit_request(key, request, token)
        self.review_request(key, path, staff, final=False, description="Обновление реквизитов лицензии.")

        key = "ferry-cancellation"
        token = self.login("east-operator")
        request = self.create_request(key, token, {"type": 3, "transporterId": carriers["ferry"][0]})
        self.submit_request(key, request, token)
        print("Подготовлены два ВИ и три заявления на отмену регистрации.", flush=True)

        for index, (key, org, member, _, _) in enumerate(CARRIERS[:6]):
            carrier_id, kind, _ = carriers[key]
            publisher = self.login(f"{org}-{member}" if org != "north" else "north-dispatcher")
            self.publish(key, carrier_id, publisher, catalogs[kind], 2 + index, "out")
            self.publish(key, carrier_id, publisher, catalogs[kind], 5 + index, "back")

    def run(self):
        if self.state.get("finished"):
            print("Эта загрузка уже завершена. Повторно записи не создаются.", flush=True)
            return
        if "license_year" not in self.state:
            self.state["license_year"] = datetime.now(timezone.utc).year
            self.save()
        staff = self.make_staff()
        organizations = self.make_organizations(staff["admin"])
        self.make_passengers()
        self.make_carriers(organizations, staff)
        self.state["finished"] = True
        self.save()

    def report_text(self):
        lines = ["| Роль | Логин | Пароль | Полномочия |", "|---|---|---|---|"]
        done = self.state["completed"]
        for key, account in self.state["accounts"].items():
            if any(step in done for step in (
                f"staff/{key}", f"member/{key}", key, f"organization/{key.removesuffix('-owner')}",
            )):
                lines.append(f"| {account['role']} | `{account['username']}` | `{account['password']}` | {account['rights']} |")
        return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080", help="Адрес локального портала")
    parser.add_argument("--admin", default=os.environ.get("BTT_DEMO_ADMIN_USER", "admin"), help="Логин действующего администратора")
    parser.add_argument("--state", type=Path, default=SCRIPT_DIR / ".btt-demo.json", help="Файл прогресса и созданных аккаунтов")
    parser.add_argument("--report", type=Path, default=SCRIPT_DIR / ".btt-demo-accounts.md", help="Таблица созданных аккаунтов")
    parser.add_argument("--wait", type=float, default=90, help="Ожидание одного перехода Camunda в секундах")
    args = parser.parse_args()
    base = args.url.rstrip("/")
    url = urlsplit(base)
    if (url.scheme not in ("http", "https") or url.hostname not in ("localhost", "127.0.0.1", "::1")
            or url.username or url.password or url.path or url.query or url.fragment):
        parser.error("--url должен указывать на локальный портал без пути и параметров")
    if args.wait <= 0:
        parser.error("--wait должен быть больше нуля")
    state_path = args.state.expanduser().resolve()
    report_path = args.report.expanduser().resolve()
    if state_path == report_path:
        parser.error("Для состояния и таблицы укажите разные файлы")
    state_path.parent.mkdir(parents=True, exist_ok=True)
    lock = state_path.with_name(state_path.name + ".lock")
    try:
        with lock.open("a", encoding="utf-8") as file:
            try:
                fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise SeedError(f"С этим файлом состояния уже работает другой запуск: {state_path}") from None
            api = Api(base, min(30, args.wait))
            password = os.environ.get("BTT_DEMO_ADMIN_PASSWORD") or getpass.getpass(f"Пароль администратора {args.admin}: ")
            bootstrap = api.login(args.admin, password)
            if "account.staff.create" not in api.get("/session", bootstrap)["permissions"]:
                raise SeedError("У начального аккаунта нет права создавать сотрудников администрации.")
            seed = Seed(api, bootstrap, state_path, args.wait)
            try:
                seed.run()
            finally:
                write_private(report_path, seed.report_text())
                print(f"Таблица аккаунтов: {report_path}", flush=True)
            print("Готово: 5 сотрудников администрации, 3 организации, 8 перевозчиков, "
                  "12 доступных рейсов, 2 отменённых рейса и 3 пассажира без билетов.")
    except (SeedError, ValueError, OSError) as error:
        print(f"Загрузка остановлена: {error}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("Загрузка прервана. Используйте тот же файл состояния при следующем запуске.", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    sys.exit(main())
