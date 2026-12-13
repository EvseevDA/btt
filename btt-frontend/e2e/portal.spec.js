import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const password = 'test-account-Pass-123'
const named = (page, name) => page.getByRole('button', { name, exact: true })
const status = (page, text) => page.locator('.badge').filter({ hasText: new RegExp(`^${text}$`) })

function account(prefix) {
  const nonce = randomUUID().slice(0, 8)
  return { username: `${prefix}-${nonce}`, fullName: `${prefix} ${nonce}`, email: `${prefix}-${nonce}@example.test` }
}

async function signUp(page, user, kind) {
  await page.goto(kind === 'Представитель организации' ? '/#/signup/representative' : '/#/signup')
  await page.getByLabel('Имя и фамилия').fill(user.fullName)
  await page.getByLabel('Электронная почта').fill(user.email)
  await page.getByLabel('Логин', { exact: true }).fill(user.username)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
}

async function login(page, username, secret = password) {
  await page.goto('/#/login')
  await page.getByLabel('Логин', { exact: true }).fill(username)
  await page.getByLabel('Пароль', { exact: true }).fill(secret)
  await named(page, 'Войти').click()
  await expect(page.getByRole('heading', { name: 'Доступные рейсы', exact: true })).toBeVisible()
}

async function open(page, hash) {
  await page.goto('/' + hash)
}

async function expectTabs(page, tabs) {
  await expect(page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('link')).toHaveText(tabs)
}

async function expectForbiddenTab(page, tab) {
  await open(page, '#/' + tab)
  await expect(page.getByText('Этот раздел недоступен для вашего аккаунта.', { exact: false })).toBeVisible()
}

async function pick(page, label, query, option) {
  await page.getByRole('combobox', { name: label, exact: true }).fill(query)
  await page.getByRole('option', { name: option }).click()
}

async function requestHash(page, prefix) {
  await expect(page).toHaveURL(new RegExp(`#/${prefix}/[a-f0-9-]{36}$`))
  return new URL(page.url()).hash
}

async function reviewOrganization(page, hash) {
  await open(page, hash)
  await named(page, 'Отправить решение').click()
  await expect(status(page, 'Одобрено')).toBeVisible()
}

async function submitDraft(page) {
  await named(page, 'Сохранить черновик').click()
  const hash = await requestHash(page, 'registration-requests')
  await named(page, 'Подать заявление').click()
  await expect(status(page, 'Подано')).toBeVisible()
  return hash
}

async function selectApprover(page, fullName) {
  await page.getByRole('combobox', { name: 'Согласующий', exact: true }).fill(fullName)
  await page.getByRole('option', { name: fullName, exact: true }).click()
}

async function approveAsAdmin(page, hash, changeDescription) {
  await open(page, hash)
  await named(page, 'Взять в работу').click()
  if (changeDescription) await page.getByLabel('Описание изменений').fill(changeDescription)
  const adminName = await page.locator('.account span').innerText()
  await selectApprover(page, adminName)
  await named(page, 'Передать на согласование').click()
  await named(page, 'Согласовать решение').click()
  await expect(status(page, 'Одобрено')).toBeVisible()
}

function timeAfter(days, hour = 0) {
  return new Date(Date.now() + (days * 24 + hour) * 3_600_000).toISOString().slice(0, 16)
}

test('registration, delegated carrier operations and passenger booking through the real portal', async ({ browser }) => {
  const adminName = process.env.BTT_E2E_ADMIN_USERNAME
  const adminPassword = process.env.BTT_E2E_ADMIN_PASSWORD
  test.skip(!adminName || !adminPassword, 'Requires the administrator seeded into the test stack')
  const contexts = await Promise.all(Array.from({ length: 6 }, () => browser.newContext({ baseURL: process.env.BTT_E2E_URL || 'http://localhost:8080', timezoneId: 'UTC' })))
  const [owner, employee, admin, executor, passenger, competingPassenger] = await Promise.all(contexts.map(context => context.newPage()))
  contexts.forEach(context => context.setDefaultTimeout(20_000))
  const errors = []
  for (const page of [owner, employee, admin, executor, passenger, competingPassenger]) page.on('pageerror', error => errors.push(error.message))
  try {
    const ownerAccount = account('owner')
    const employeeAccount = account('employee')
    const executorAccount = account('executor')
    const passengerAccount = account('passenger')
    const competingAccount = account('competing-passenger')
    const digits = String(Date.now()).slice(-8)
    const inn = `52${digits}`
    const company = `Транспорт ${digits}`
    const origin = 'Москва, Автовокзал «Центральный»'
    const destination = 'Нижний Новгород, Автовокзал «Щербинки»'

    await signUp(owner, ownerAccount, 'Представитель организации')
    await named(owner, 'Далее').click()
    await owner.getByLabel('Наименование организации').fill(company)
    await owner.getByLabel('ИНН', { exact: true }).fill(inn)
    await owner.getByLabel('ОГРН', { exact: true }).fill(`10252${digits}`)
    await owner.getByLabel('Юридический адрес').fill('Нижний Новгород, Вокзальная 10')
    await owner.getByLabel('Подтверждение полномочий').fill('Доверенность № 7')
    await named(owner, 'Подать заявку').click()
    const onboarding = await requestHash(owner, 'organization-requests')
    await expect(status(owner, 'На проверке')).toBeVisible()
    await expectTabs(owner, ['Найти рейс', 'Организации'])

    await login(admin, adminName, adminPassword)
    await expectTabs(admin, ['Найти рейс', 'Организации', 'Регистрационные удостоверения', 'Администрация'])
    await expectForbiddenTab(admin, 'tickets')
    await expectForbiddenTab(admin, 'carrier')
    await reviewOrganization(admin, onboarding)
    await expect(status(owner, 'Одобрено')).toBeVisible()
    await owner.getByRole('link', { name: 'Перейти к моим организациям' }).click()
    await expectTabs(owner, ['Найти рейс', 'Организации', 'Перевозчик', 'Регистрационные удостоверения'])
    await open(admin, '#/organizations')
    await admin.getByLabel('Поиск по названию, ИНН или ОГРН').fill(inn)
    await expect(admin.getByRole('heading', { name: company })).toBeVisible()

    await open(owner, '#/organizations')
    await owner.getByRole('link', { name: 'Сотрудники' }).click()
    await owner.getByText('Добавить сотрудника', { exact: true }).click()
    await owner.getByLabel('Имя и фамилия').fill(employeeAccount.fullName)
    await owner.getByLabel('Электронная почта').fill(employeeAccount.email)
    await owner.getByLabel('Логин', { exact: true }).fill(employeeAccount.username)
    await owner.getByLabel('Пароль', { exact: true }).fill(password)
    for (const permission of ['Подавать заявления на регистрацию', 'Подавать заявления на изменение',
      'Подавать заявления на отмену', 'Публиковать рейсы']) {
      await owner.getByRole('group', { name: 'Полномочия сотрудника' }).getByRole('checkbox', { name: permission }).check()
    }
    await named(owner, 'Создать аккаунт').click()
    await expect(owner.getByRole('status').filter({ hasText: 'Сотрудник добавлен' })).toBeVisible()
    await login(employee, employeeAccount.username)
    await expectTabs(employee, ['Найти рейс', 'Организации', 'Перевозчик', 'Регистрационные удостоверения'])
    await expectForbiddenTab(employee, 'tickets')
    const permissionsPage = new URL(owner.url()).hash
    await open(employee, permissionsPage)
    await expect(employee.getByText('У вас нет права добавлять сотрудников этой организации.')).toBeVisible()
    await expect(named(employee, 'Назначить представителем')).toHaveCount(0)

    await open(admin, '#/admin')
    await named(admin, 'Сотрудники администрации').click()
    await admin.getByLabel('Имя и фамилия').fill(executorAccount.fullName)
    await admin.getByLabel('Электронная почта').fill(executorAccount.email)
    await admin.getByLabel('Логин').fill(executorAccount.username)
    await admin.getByLabel('Пароль').fill(password)
    const manager = admin.getByRole('checkbox', { name: 'Начальник отдела рассмотрения заявлений' })
    const executorRole = admin.getByRole('checkbox', { name: /Исполнитель по заявлениям/ })
    await manager.check()
    await expect(executorRole).toBeDisabled()
    await manager.uncheck()
    await executorRole.check()
    await named(admin, 'Создать аккаунт сотрудника').click()
    await expect(admin.getByText('Аккаунт сотрудника создан.')).toBeVisible()

    await expect(named(admin, 'Добавить маршрут')).toHaveCount(0)

    await open(employee, '#/carrier')
    await named(employee, 'Заявления').click()
    await employee.getByRole('link', { name: 'Первичная регистрация' }).click()
    await pick(employee, 'Организация', inn, company)
    await employee.getByLabel('Название перевозчика').fill(company)
    await pick(employee, 'Вид транспорта', 'Автобус', 'Автобус')
    await named(employee, 'Добавить лицензию').click()
    await employee.getByLabel('Номер лицензии').fill(`Л-${digits}`)
    await employee.getByLabel('Дата выдачи').fill('2020-01-01')
    await employee.getByLabel('Действует до').fill('2099-01-01')
    await employee.getByLabel('Выдавший орган').fill('Транспортное управление')
    await named(employee, 'Сохранить черновик').click()
    const registration = await requestHash(employee, 'registration-requests')
    await named(employee, 'Подать заявление').click()
    await expect(status(employee, 'Подано')).toBeVisible()

    await open(admin, registration)
    await pick(admin, 'Исполнитель', executorAccount.fullName, executorAccount.fullName)
    await named(admin, 'Назначить').click()
    await expect(status(admin, 'На рассмотрении')).toBeVisible()
    await expect(named(admin, 'Отозвать заявление')).toHaveCount(0)
    await login(executor, executorAccount.username)
    await expectTabs(executor, ['Найти рейс', 'Регистрационные удостоверения', 'Администрация'])
    await expectForbiddenTab(executor, 'organizations')
    await open(executor, registration)
    await expect(named(executor, 'Передать на согласование')).toBeDisabled()
    await selectApprover(executor, await admin.locator('.account span').innerText())
    await named(executor, 'Передать на согласование').click()
    await expect(status(executor, 'На согласовании')).toBeVisible()
    await named(admin, 'Вернуть на доработку').click()
    await admin.getByLabel('Причина возврата').fill('Уточнить основание решения')
    await named(admin, 'Отправить на доработку').click()
    await expect(status(executor, 'На доработке')).toBeVisible()
    await expect(executor.getByText('Причина возврата: Уточнить основание решения')).toBeVisible()
    await executor.getByLabel('Комментарий').fill('Основание уточнено')
    await named(executor, 'Передать на согласование').click()
    await expect(admin.getByRole('heading', { name: `Решение № РФ.РЕГ.${inn}.ТРАНСПОРТ_${digits}` })).toBeVisible()
    await expect(admin.getByText('Редакция 2', { exact: true })).toBeVisible()
    await named(admin, 'Согласовать решение').click()
    await expect(status(employee, 'Одобрено')).toBeVisible()
    await employee.getByRole('link', { name: 'Удостоверение и история перевозчика' }).click()
    await expect(employee.getByRole('heading', { name: /Удостоверение №/ })).toBeVisible()
    await expect(employee.getByText(`Л-${digits}`, { exact: true })).toBeVisible()
    await open(employee, '#/certificates')
    await named(employee, 'Фильтры').click()
    await employee.getByLabel('Поиск удостоверения').fill(inn)
    await expect(employee.getByRole('link', { name: 'Открыть удостоверение' })).toHaveCount(1)
    await named(employee, 'Сбросить фильтры').click()
    await expect(employee.getByLabel('Поиск удостоверения')).toHaveValue('')
    await open(admin, '#/admin')
    await named(admin, 'Заявления').click()
    await expect(admin.getByRole('heading', { name: new RegExp(`РФ\\.РЕГ\\.${inn}`) })).toBeVisible()
    await open(executor, '#/admin')
    await named(executor, 'Фильтры').click()
    await executor.getByRole('checkbox', { name: 'Я исполнитель' }).check()
    await expect(executor.getByRole('heading', { name: new RegExp(`РФ\\.РЕГ\\.${inn}`) })).toBeVisible()

    await open(employee, '#/carrier')
    await employee.getByRole('link', { name: 'Создать рейс' }).click()
    await pick(employee, 'Пункт отправления', 'Москва', origin)
    await employee.getByRole('combobox', { name: 'Пункт назначения' }).fill('Шереметьево')
    await expect(employee.getByRole('option', { name: /Шереметьево/ })).toHaveCount(0)
    await pick(employee, 'Пункт назначения', 'Щербин', destination)
    await employee.getByLabel('Отправление', { exact: true }).fill(timeAfter(2))
    await employee.getByLabel('Прибытие', { exact: true }).fill(timeAfter(2, 1))
    await employee.getByLabel('Код места 1').fill('1A')
    await employee.getByLabel('Цена за место, ₽').fill('920.50')
    await named(employee, 'Добавить место').click()
    await employee.getByLabel('Код места 2').fill('1B')
    await employee.getByLabel('Цена за место, ₽').nth(1).fill('995')
    await named(employee, 'Опубликовать рейс').click()
    const trip = await requestHash(employee, 'trips')
    await expect(employee.getByRole('button', { name: 'Забронировать билет' })).toHaveCount(0)
    await expect(employee.getByText('Бронирование доступно пассажирам.')).toBeVisible()

    await signUp(passenger, passengerAccount, 'Пассажир')
    await named(passenger, 'Создать аккаунт').click()
    await expect(passenger).toHaveURL(/#\/trips$/)
    await named(passenger, 'Фильтры').click()
    await passenger.getByLabel('Откуда').fill(origin)
    await passenger.getByLabel('Куда', { exact: true }).fill(destination)
    await named(passenger, 'Найти рейсы').click()
    await passenger.getByRole('article').filter({ hasText: company }).getByRole('link', { name: 'Выбрать рейс' }).click()
    await passenger.getByRole('radio', { name: /1B/ }).check()
    await signUp(competingPassenger, competingAccount, 'Пассажир')
    await named(competingPassenger, 'Создать аккаунт').click()
    await expect(competingPassenger).toHaveURL(/#\/trips$/)
    await open(competingPassenger, trip)
    await competingPassenger.getByRole('radio', { name: /1B/ }).check()
    await named(competingPassenger, 'Забронировать билет').click()
    await expect(competingPassenger.getByText(/оформлен\. Место 1B/)).toBeVisible()
    await named(passenger, 'Забронировать билет').click()
    await expect(passenger.getByRole('alert')).toContainText(/место/i)
    await expect(passenger.getByRole('radio', { name: /1B/ })).toBeDisabled()
    await passenger.getByRole('radio', { name: /1A/ }).check()
    await named(passenger, 'Забронировать билет').click()
    await expect(passenger.getByRole('dialog')).toContainText('Номер места: 1A')
    await open(passenger, '#/tickets')
    await named(passenger, 'Отменить билет').click()
    await named(passenger, 'Подтвердить отмену').click()
    await expect(passenger.getByText(/Здесь появятся ваши билеты/)).toBeVisible()

    await open(employee, '#/registration/new/2')
    await pick(employee, 'Действующий перевозчик', company, company)
    await named(employee, 'Перейти к изменениям').click()
    await expect(employee.getByLabel('Название перевозчика')).toHaveValue(company)
    await expect(employee.getByLabel('Номер лицензии')).toHaveValue(`Л-${digits}`)
    await employee.getByLabel('Название перевозчика').fill(`${company} Экспресс`)
    await employee.getByLabel('Номер лицензии').fill(`Новая-${digits}`)
    const amendment = await submitDraft(employee)
    await approveAsAdmin(admin, amendment, 'Обновлена лицензия')
    await expect(status(employee, 'Одобрено')).toBeVisible()
    await employee.getByRole('link', { name: 'Удостоверение и история перевозчика' }).click()
    await expect(employee.getByText(`Новая-${digits}`, { exact: true })).toBeVisible()
    await pick(employee, 'Версия удостоверения', 'Версия 1', /Версия 1/)
    await expect(status(employee, 'Изменено')).toBeVisible()
    await expect(employee.getByText(`Л-${digits}`, { exact: true })).toBeVisible()

    await open(employee, '#/registration/new/3')
    await pick(employee, 'Организация', inn, company)
    await pick(employee, 'Действующий перевозчик', 'Экспресс', /Экспресс/)
    const carrierCancellation = await submitDraft(employee)
    await approveAsAdmin(admin, carrierCancellation)
    await expect(status(employee, 'Одобрено')).toBeVisible()
    await employee.getByRole('link', { name: 'Удостоверение и история перевозчика' }).click()
    await expect(status(employee, 'Аннулировано')).toBeVisible()
    await pick(employee, 'Версия удостоверения', 'Версия 2', /Версия 2/)
    await expect(status(employee, 'Аннулировано')).toBeVisible()

    await open(employee, '#/registration/new/1')
    await pick(employee, 'Организация', inn, company)
    await employee.getByLabel('Название перевозчика').fill('Железная дорога')
    await pick(employee, 'Вид транспорта', 'Поезд', /^Поезд$/)
    const secondCarrier = await submitDraft(employee)
    await approveAsAdmin(admin, secondCarrier)
    await open(admin, '#/registration/new/4')
    await pick(admin, 'Организация', inn, company)
    await pick(admin, 'Действующий перевозчик', 'Железная', /Железная дорога/)
    const adminCancellation = await submitDraft(admin)
    await approveAsAdmin(admin, adminCancellation)
    await admin.getByRole('link', { name: 'Удостоверение и история перевозчика' }).click()
    await expect(status(admin, 'Аннулировано')).toBeVisible()

    await open(employee, '#/registration/new/1')
    await pick(employee, 'Организация', inn, company)
    await employee.getByLabel('Название перевозчика').fill('Речные линии')
    await pick(employee, 'Вид транспорта', 'Водный транспорт', 'Водный транспорт')
    await submitDraft(employee)
    employee.once('dialog', dialog => dialog.accept())
    await named(employee, 'Отозвать заявление').click()
    await expect(status(employee, 'Отозвано')).toBeVisible()
    await open(owner, permissionsPage)
    const memberCard = owner.locator('form').filter({ hasText: employeeAccount.fullName })
    owner.once('dialog', dialog => dialog.accept())
    await memberCard.getByRole('button', { name: 'Назначить представителем' }).click()
    await expect(memberCard.getByText('Представитель организации', { exact: true })).toBeVisible()
    await employee.reload()
    await open(employee, permissionsPage)
    await expect(employee.getByRole('heading', { name: 'Сотрудники и права' })).toBeVisible()
    await expect(employee.getByText('Все полномочия в организации.').first()).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

test('mobile login errors are recoverable and the session survives page reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const passenger = account('mobile')
  await page.goto('/#/signup')
  await page.getByLabel('Имя и фамилия').focus()
  await page.getByLabel('Электронная почта').focus()
  await expect(page.getByText('Заполните это поле.').first()).toBeVisible()
  await signUp(page, passenger, 'Пассажир')
  await named(page, 'Создать аккаунт').click()
  await expect(page).toHaveURL(/#\/trips$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Доступные рейсы' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.evaluate(() => sessionStorage.setItem('btt-session', JSON.stringify({
    token: 'X'.repeat(43), expires: Date.now() + 60_000,
  })))
  await page.reload()
  await expect(page.getByText('Сессия истекла. Войдите снова.')).toBeVisible()
  await page.getByLabel('Логин', { exact: true }).fill(passenger.username)
  await page.getByLabel('Пароль', { exact: true }).fill('wrong-password')
  await named(page, 'Войти').click()
  await expect(page.getByRole('alert')).toContainText('Неверный логин или пароль')
  await login(page, passenger.username)
  await expectTabs(page, ['Найти рейс', 'Мои билеты'])
  await expectForbiddenTab(page, 'organizations')
  await expectForbiddenTab(page, 'carrier')
  await expectForbiddenTab(page, 'admin')
})

test('guest searches and portal reviewers get only their operational tab', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Доступные рейсы', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Найти рейсы' })).toBeHidden()
  await named(page, 'Фильтры').click()
  await expect(page.getByRole('button', { name: 'Найти рейсы' })).toBeVisible()
  await pick(page, 'Откуда', 'Шереметьево', /Шереметьево/)
  await pick(page, 'Куда', 'Казанский вокзал', /Казанский вокзал/)
  await expect(page.getByRole('combobox', { name: 'Вид транспорта' }))
    .toHaveAttribute('placeholder', 'Нет подходящих видов транспорта')
  await expect(named(page, 'Найти рейсы')).toBeDisabled()
  await page.getByRole('button', { name: 'Очистить: Куда' }).click()
  await pick(page, 'Куда', 'Пулково', /Пулково/)
  await pick(page, 'Вид транспорта', 'Самолёт', 'Самолёт')
  await expect(named(page, 'Найти рейсы')).toBeEnabled()
  await expectTabs(page, ['Найти рейс'])

  const adminName = process.env.BTT_E2E_ADMIN_USERNAME
  const adminPassword = process.env.BTT_E2E_ADMIN_PASSWORD
  if (!adminName || !adminPassword) return

  const auth = await request.post('/api/v1/auth/token', { data: { username: adminName, password: adminPassword } })
  expect(auth.ok()).toBe(true)
  const { token } = await auth.json()
  for (const role of ['REGISTRATION_MANAGER', 'REGISTRATION_APPROVER']) {
    const user = account(role.toLowerCase())
    const created = await request.post('/api/v1/users', {
      headers: { Authorization: `Bearer ${token}` }, data: { ...user, password, roleNames: [role] },
    })
    expect(created.status()).toBe(201)
    await login(page, user.username)
    await expectTabs(page, ['Найти рейс', 'Регистрационные удостоверения', 'Администрация'])
    await expectForbiddenTab(page, 'tickets')
    await expectForbiddenTab(page, 'organizations')
    await expectForbiddenTab(page, 'carrier')
    await page.getByRole('button', { name: 'Выйти' }).click()
  }
})
