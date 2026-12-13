import { expect, test } from '@playwright/test'

const id = index => `00000000-0000-0000-0000-${String(index).padStart(12, '0')}`
const kind = { id: id(1), name: 'Автобус' }
const trip = { routeId: id(2), carrierName: 'Перевозчик', availableSeats: 2, basePrice: 500 }
const trips = Array.from({ length: 20 }, (_, index) => ({ ...trip, id: id(index + 10) }))

async function mockCatalog(page) {
  await page.route('**/api/v1/transport-kinds**', route =>
    route.fulfill({ json: new URL(route.request().url()).pathname.endsWith(kind.id) ? kind : [kind] }))
  await page.route('**/api/v1/routes/**', route => route.fulfill({
    json: { source: 'Москва', dest: 'Тверь', transportKindId: kind.id },
  }))
  await page.route('**/api/v1/transporters**', route => route.fulfill({ json: [] }))
  await page.route('**/api/v1/transport-points**', route => route.fulfill({ json: [] }))
}

test('flight pages support a different size and reset after applying filters', async ({ page }) => {
  await mockCatalog(page)
  await page.route('**/api/v1/trips?*', route => {
    const params = new URL(route.request().url()).searchParams
    const offset = Number(params.get('offset'))
    const limit = Number(params.get('limit'))
    const matches = params.has('minPrice') ? [] : trips
    return route.fulfill({ json: matches.slice(offset, offset + limit) })
  })

  await page.goto('/')
  const cards = page.getByRole('link', { name: 'Выбрать рейс' })
  const pager = page.getByRole('navigation', { name: 'Страницы: Рейсы (сверху)' })
  const bottom = page.getByRole('navigation', { name: 'Страницы: Рейсы (снизу)' })
  const size = pager.getByRole('combobox', { name: 'На странице' })
  const next = pager.getByRole('button', { name: 'Далее' })
  await expect(cards).toHaveCount(10)
  await expect(size).toHaveValue('10')
  await next.click()
  await expect(cards.first()).toHaveAttribute('href', `#/trips/${id(20)}`)
  await expect(cards).toHaveCount(10)
  await expect(bottom).toContainText('Страница 2')
  await expect(next).toBeDisabled()

  const bottomSize = bottom.getByRole('combobox', { name: 'На странице' })
  await bottomSize.fill('13')
  await bottomSize.press('Enter')
  await expect(pager).toContainText('Страница 1')
  await expect(size).toHaveValue('13')
  await expect(cards).toHaveCount(13)

  const toggle = pager.getByRole('button', { name: 'Варианты: На странице' })
  const sizes = pager.getByRole('listbox', { name: 'На странице' })
  await expect(pager.getByRole('button', { name: 'Очистить: На странице' })).toHaveCount(0)
  await toggle.click()
  await expect(sizes.getByRole('option')).toHaveText(['10', '20', '50'])
  await toggle.click()
  await expect(sizes).toBeHidden()
  await size.fill('')
  await expect(toggle).toBeVisible()
  await pager.getByRole('option', { name: '20', exact: true }).click()
  await expect(size).toHaveValue('20')
  await expect(bottomSize).toHaveValue('20')
  await expect(cards).toHaveCount(20)
  await expect(next).toBeDisabled()

  await size.fill('0')
  await size.press('Enter')
  await expect(pager.getByRole('alert')).toHaveText('Введите целое число от 1 до 100.')
  await expect(cards).toHaveCount(20)

  await size.fill('10')
  await size.press('Enter')
  await next.click()
  await page.getByRole('button', { name: 'Фильтры' }).click()
  await page.getByLabel('Цена от, ₽').fill('1000')
  await page.getByRole('button', { name: 'Найти рейсы' }).click()
  await expect(page.getByText('Рейсы не найдены.', { exact: false })).toBeVisible()
  await expect(bottom).toHaveCount(0)
  await expect(pager).toBeVisible()
  await expect(pager).toContainText('Страница 1')
  await expect(next).toBeDisabled()
})

test('transport point picker shows all options and supports searching and keyboard selection', async ({ page }) => {
  await mockCatalog(page)
  await page.route('**/api/v1/trips?*', route => route.fulfill({ json: [] }))
  await page.route('**/api/v1/transport-points?*', route => route.fulfill({
    json: Array.from({ length: 12 }, (_, index) => ({
      id: id(index + 100), city: 'Москва', name: `Пункт ${String(index + 1).padStart(2, '0')}`,
    })),
  }))

  await page.goto('/')
  await page.getByRole('button', { name: 'Фильтры' }).click()
  const from = page.getByRole('combobox', { name: 'Откуда' })
  await from.click()
  const list = page.getByRole('listbox', { name: 'Откуда' })
  await expect(list.getByRole('option')).toHaveCount(12)
  await expect(page.getByRole('navigation', { name: /Страницы: Откуда/ })).toHaveCount(0)
  await from.fill('Пункт 12')
  await expect(list.getByRole('option')).toHaveCount(1)
  await from.press('ArrowDown')
  await from.press('Enter')
  await expect(from).toHaveValue('Москва, Пункт 12')
  await expect(list).toBeHidden()
})

test('the maximum page size works within the API limit', async ({ page }) => {
  await mockCatalog(page)
  const records = Array.from({ length: 101 }, (_, index) => ({ ...trip, id: id(index + 10) }))
  await page.route('**/api/v1/trips?*', route => {
    const params = new URL(route.request().url()).searchParams
    const offset = Number(params.get('offset'))
    const limit = Number(params.get('limit'))
    return limit > 100 ? route.fulfill({ status: 400, json: {} })
      : route.fulfill({ json: records.slice(offset, offset + limit) })
  })
  await page.goto('/')
  const pager = page.getByRole('navigation', { name: 'Страницы: Рейсы (сверху)' })
  const size = pager.getByRole('combobox', { name: 'На странице' })
  await size.fill('100')
  await size.press('Tab')
  const cards = page.getByRole('link', { name: 'Выбрать рейс' })
  await expect(cards).toHaveCount(100)
  await pager.getByRole('button', { name: 'Далее' }).click()
  await expect(cards).toHaveCount(1)
  await expect(pager.getByRole('button', { name: 'Далее' })).toBeDisabled()
})

test('cancelling the last ticket on a page returns to the preceding page', async ({ page }) => {
  await mockCatalog(page)
  await page.addInitScript(() => sessionStorage.setItem('btt-session', JSON.stringify({
    token: 'test-token', expires: Date.now() + 60_000,
  })))
  await page.route('**/api/v1/session', route => route.fulfill({ json: {
    account: { id: id(1), fullName: 'Пассажир' }, accountType: 'PASSENGER', permissions: [], organizations: [],
  } }))
  await page.route('**/api/v1/trips/**', route => route.fulfill({ json: {
    ...trips[0], departureAt: new Date(Date.now() + 86_400_000).toISOString(), status: 1,
  } }))
  let tickets = Array.from({ length: 11 }, (_, i) => ({
    id: id(i + 100), tripId: trips[0].id, seatCode: `A${i + 1}`, price: 500, status: 1,
  }))
  await page.route('**/api/v1/tickets?*', route => {
    const params = new URL(route.request().url()).searchParams
    const start = Number(params.get('offset'))
    return route.fulfill({ json: tickets.slice(start, start + Number(params.get('limit'))) })
  })
  await page.route('**/api/v1/tickets/*/cancel', route => {
    tickets = tickets.slice(0, -1)
    return route.fulfill({ json: {} })
  })

  await page.goto('/#/tickets')
  const pager = page.getByRole('navigation', { name: 'Страницы: Мои билеты (сверху)' })
  await pager.getByRole('button', { name: 'Далее' }).click()
  await expect(page.getByText('Место A11', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Отменить билет', exact: true }).click()
  await page.getByRole('button', { name: 'Подтвердить отмену' }).click()
  await expect(pager).toContainText('Страница 1')
  await expect(page.getByRole('button', { name: 'Отменить билет', exact: true })).toHaveCount(10)
  await expect(pager.getByRole('button', { name: 'Далее' })).toBeDisabled()

  const size = pager.getByRole('combobox', { name: 'На странице' })
  const previous = pager.getByRole('button', { name: 'Назад' })
  const next = pager.getByRole('button', { name: 'Далее' })
  const sizeBox = await size.boundingBox()
  const previousBox = await previous.boundingBox()
  const nextBox = await next.boundingBox()
  expect(previousBox.y).toBeCloseTo(sizeBox.y)
  expect(nextBox.y).toBeCloseTo(sizeBox.y)
  expect(previousBox.height).toBeCloseTo(sizeBox.height)
  await size.fill('')
  await page.getByRole('heading', { name: 'Мои билеты' }).click()
  await expect(pager.getByRole('alert')).toHaveText('Введите целое число от 1 до 100.')
  expect(await previous.boundingBox()).toEqual(previousBox)
  expect(await next.boundingBox()).toEqual(nextBox)
})
