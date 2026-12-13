import { useCallback, useEffect, useRef, useState } from 'react'
import { dateTime, listAll, money, parseUtc, post, query } from '../api'
import { Badge, Empty, Field, FilterPanel, PageTitle, Pager, Resource, SearchPicker, SelectField, Status } from '../ui'
import { useAction, useResource } from '../hooks'

const pageSize = 12

async function byIds(api, path, ids, signal) {
  const entries = await Promise.all([...new Set(ids)].map(async id => [id, await api(`${path}/${id}`, { signal })]))
  return Object.fromEntries(entries)
}

async function tripLabels(api, trips, signal) {
  const routes = await byIds(api, '/routes', trips.map(trip => trip.routeId), signal)
  const kinds = await byIds(api, '/transport-kinds', Object.values(routes).map(route => route.transportKindId), signal)
  return Object.fromEntries(trips.map(trip => {
    const route = routes[trip.routeId]
    return [trip.id, {
      route: `${route.source} → ${route.dest}`,
      kind: kinds[route.transportKindId].name,
      carrier: trip.carrierName,
    }]
  }))
}

const initialFilters = { source: '', destination: '', departurePointId: '', destinationPointId: '', carrier: '', transportKindId: '', date: '', minPrice: '', maxPrice: '', bookableOnly: true }

export function TripSearch({ api, kinds }) {
  const [form, setForm] = useState(initialFilters)
  const [filters, setFilters] = useState({ bookableOnly: true })
  const [offset, setOffset] = useState(0)
  const [validation, setValidation] = useState('')
  const [resetKey, setResetKey] = useState(0)
  const loadCatalog = useCallback(async signal => {
    const [lists, carriers] = await Promise.all([
      Promise.all(kinds.map(kind => listAll(api, '/transport-points', { transportKindId: kind.id }, signal))),
      listAll(api, '/transporters', {}, signal),
    ])
    const points = new Map()
    lists.forEach((list, index) => list.forEach(point => {
      if (!points.has(point.id)) points.set(point.id, { value: point.id, label: `${point.city}, ${point.name}`, kinds: new Set() })
      points.get(point.id).kinds.add(kinds[index].id)
    }))
    return {
      points: [...points.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru')),
      carriers: carriers.filter(carrier => carrier.status === 1),
    }
  }, [api, kinds])
  const catalog = useResource(loadCatalog)
  const points = catalog.data?.points || []
  const from = points.find(point => point.value === form.departurePointId)
  const to = points.find(point => point.value === form.destinationPointId)
  const compatible = kinds.filter(kind => (!from || from.kinds.has(kind.id)) && (!to || to.kinds.has(kind.id)))
  const selectedKind = compatible.some(kind => kind.id === form.transportKindId) ? form.transportKindId : ''
  const unavailable = Boolean(from && to && !compatible.length)
  const carriers = [...new Set((catalog.data?.carriers || [])
    .filter(carrier => selectedKind ? carrier.transportKindId === selectedKind
      : compatible.some(kind => kind.id === carrier.transportKindId)).map(carrier => carrier.name))]
    .sort((a, b) => a.localeCompare(b, 'ru')).map(name => ({ value: name, label: name }))

  const load = useCallback(async signal => {
    const rows = await api('/trips' + query({ ...filters, offset, limit: pageSize }), { signal })
    return { rows, labels: await tripLabels(api, rows, signal) }
  }, [api, filters, offset])
  const trips = useResource(load)
  const update = (key, value) => {
    setForm(current => ({ ...current, [key]: value }))
    setValidation('')
  }

  function search(event) {
    event.preventDefault()
    if (form.minPrice && form.maxPrice && Number(form.minPrice) > Number(form.maxPrice)) {
      setValidation('Цена «от» не должна превышать цену «до».')
      return
    }
    if (unavailable) return
    const { date, ...criteria } = form
    if (criteria.departurePointId) delete criteria.source
    if (criteria.destinationPointId) delete criteria.destination
    let departureFrom, departureUntil
    if (date) {
      const start = new Date(`${date}T00:00`)
      departureFrom = start.toISOString()
      start.setDate(start.getDate() + 1)
      departureUntil = start.toISOString()
    }
    setOffset(0)
    setFilters({ ...criteria, transportKindId: selectedKind, departureFrom, departureUntil })
  }

  return <>
    <section className="trip-hero">
      <PageTitle title="Доступные рейсы" />
      <FilterPanel>
        <form key={resetKey} onSubmit={search} className="search-form">
          {[['source', 'Откуда', 'departurePointId', form.destinationPointId],
            ['destination', 'Куда', 'destinationPointId', form.departurePointId]].map(([key, label, id, excluded]) =>
            <SearchPicker key={key} label={label} options={points.filter(point => point.value !== excluded)}
              text={form[key]} onText={value => update(key, value)} loading={catalog.loading}
              onSelect={value => {
                setForm(current => {
                  const point = points.find(item => item.value === value)
                  return { ...current, [id]: value,
                    transportKindId: !point || point.kinds.has(current.transportKindId) ? current.transportKindId : '' }
                })
              }} />)}
          <SearchPicker label="Перевозчик" options={carriers} text={form.carrier}
            onText={value => update('carrier', value)} loading={catalog.loading} />
          <Field label="Дата отправления"><input type="date" value={form.date} onChange={event => update('date', event.target.value)} /></Field>
          <SelectField label="Вид транспорта" value={selectedKind}
            onChange={value => update('transportKindId', value)}
            placeholder={unavailable ? 'Нет подходящих видов транспорта' : 'Любой'}
            empty={unavailable ? 'Нет подходящих видов транспорта для этих пунктов.' : undefined}
            options={compatible.map(kind => ({ value: kind.id, label: kind.name }))} />
          {[['minPrice', 'Цена от, ₽'], ['maxPrice', 'Цена до, ₽']].map(([key, label]) =>
            <Field label={label} key={key} validate={() => form.minPrice && form.maxPrice
              && Number(form.minPrice) > Number(form.maxPrice) ? 'Цена «от» не должна превышать цену «до».' : ''}><input type="number" min="0" max="9999999999.99" step="0.01"
              value={form[key]} onChange={event => update(key, event.target.value)} /></Field>)}
          <label className="check search-check"><input type="checkbox" checked={form.bookableOnly}
            onChange={event => update('bookableOnly', event.target.checked)} /> Только со свободными местами</label>
          <Status error={validation || catalog.error} />
          <div className="actions"><button disabled={unavailable}>Найти рейсы</button><button type="button" className="secondary" onClick={() => {
            setForm(initialFilters)
            setResetKey(key => key + 1)
            setOffset(0)
            setValidation('')
            setFilters({ bookableOnly: true })
          }}>Сбросить</button></div>
        </form>
      </FilterPanel>
    </section>
    <section className="section" aria-label="Результаты поиска">
      <Resource value={trips}>{({ rows, labels }) => <>
        {!rows.length && <Empty>Рейсы не найдены. Попробуйте изменить условия поиска.</Empty>}
        <div className="results">{rows.map(trip => <article className="panel trip-result" key={trip.id}>
          <p className="muted metadata trip-meta"><TransportIcon kind={labels[trip.id].kind} /> {labels[trip.id].carrier}</p>
          <h3 className="trip-result-route">{labels[trip.id].route}</h3>
          <p className="trip-time">{dateTime(trip.departureAt)} → {dateTime(trip.arrivalAt)}</p>
          <strong className="trip-result-price">от {money(trip.basePrice)}</strong>
          <p className="muted trip-result-seats">Свободных мест: {trip.availableSeats ?? 0}</p>
          <a className="button secondary trip-result-link" href={`#/trips/${trip.id}`}>Выбрать рейс</a>
        </article>)}</div>
        <Pager count={rows.length} offset={offset} size={pageSize} onChange={setOffset} />
      </>}</Resource>
    </section>
  </>
}

const trainIcon = 'M6 17l-2 3m14-3 2 3M5 10h14M8 14h.01M16 14h.01M5 6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z'
const shipIcon = 'M3 19c2 2 4 2 6 0 2 2 4 2 6 0 2 2 4 2 6 0M5 16l-2-4 9-4 9 4-2 4M7 10V5h10v5m-5-5V3m0 5v8'
const busIcon = 'M5 17v2m14-2v2M4 10h16M8 14h.01M16 14h.01M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'
const transportIcons = {
  'Автобус': busIcon,
  'Поезд': trainIcon,
  'Скоростной поезд': trainIcon,
  'Самолёт': 'M21 16v-2l-8-5V4a1 1 0 0 0-2 0v5l-8 5v2l8-2v4l-2 2v1l3-1 3 1v-1l-2-2v-4z',
  'Водный транспорт': shipIcon,
  'Паром': shipIcon,
}

function TransportIcon({ kind }) {
  return <svg className="transport-icon" viewBox="0 0 24 24" role="img" aria-label={kind}>
    <title>{kind}</title>
    <path d={transportIcons[kind] || busIcon} fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

export function TripDetails({ api, id, signedIn, canBook }) {
  const [seat, setSeat] = useState('')
  const [booked, setBooked] = useState(null)
  const action = useAction()
  const load = useCallback(async signal => {
    const [trip, seats] = await Promise.all([api(`/trips/${id}`, { signal }), api(`/trips/${id}/seats`, { signal })])
    return { trip, seats, label: (await tripLabels(api, [trip], signal))[id] }
  }, [api, id])
  const details = useResource(load)
  async function book() {
    if (!seat) return
    await action.run(async () => {
      try {
        const ticket = await post(api, '/tickets', { tripId: id, seatCode: seat })
        setBooked(ticket)
        details.reload()
      } catch (error) {
        if (error.status === 409) { setSeat(''); details.reload() }
        throw error
      }
    })
  }
  return <>
    <a className="back" href="#/trips">← К поиску рейсов</a>
    <Status error={action.error} />
    {canBook && booked && <BookingConfirmation ticket={booked} />}
    <Resource value={details}>{({ trip, seats, label }) => <>
      <PageTitle title={label.route}>{label.kind} · {label.carrier}</PageTitle>
      <div className="panel stack">
        <dl className="facts"><div><dt>Отправление</dt><dd>{dateTime(trip.departureAt)}</dd></div>
          <div><dt>Прибытие</dt><dd>{dateTime(trip.arrivalAt)}</dd></div><div><dt>Стоимость</dt><dd>от {money(trip.basePrice)}</dd></div></dl>
        {canBook && !booked && <h2>Места</h2>}
        {!canBook && <p className="muted">{signedIn ? 'Бронирование доступно пассажирам.'
          : <><a href="#/login">Войдите</a> как пассажир, чтобы забронировать билет.</>}</p>}
        {canBook && seats.some(item => item.available) && !booked ? <form className="stack" onSubmit={event => { event.preventDefault(); book() }}>
          <div className="seat-map" aria-label="Места рейса" style={{
            '--seat-content': Math.max(...seats.flatMap(item => [item.seatCode.length, money(item.price).length])) + 'ch',
          }}>
            {seats.map(item => <label key={item.seatCode} className={`seat ${item.available ? '' : 'taken'}`}>
              <input type="radio" name="seat" disabled={!item.available} value={item.seatCode} checked={seat === item.seatCode}
                onChange={() => setSeat(item.seatCode)} /><span><strong>{item.seatCode}</strong><span>{money(item.price)}</span></span>
            </label>)}
          </div>
          <button disabled={action.busy || !seat}>Забронировать билет</button>
        </form> : canBook && !booked && <Empty>На этот рейс сейчас нет доступных мест.</Empty>}
      </div>
    </>}</Resource>
  </>
}

function BookingConfirmation({ ticket }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return <>
    <p className="message notice" role="status">Билет оформлен. Место {ticket.seatCode} · {money(ticket.price)}.</p>
    <dialog ref={dialog} className="booking-dialog" aria-label="Билет оформлен">
      <h2>Билет оформлен</h2>
      <p>Номер места: <strong>{ticket.seatCode}</strong></p>
      <p>Стоимость: {money(ticket.price)}</p>
      <div className="actions">
        <a className="button" href="#/tickets">Мои билеты</a>
        <form method="dialog"><button className="secondary">Закрыть</button></form>
      </div>
    </dialog>
  </>
}

export function Tickets({ api }) {
  const [offset, setOffset] = useState(0)
  const load = useCallback(async signal => {
    const rows = await api('/tickets' + query({ offset, limit: pageSize }), { signal })
    const allTrips = Object.values(await byIds(api, '/trips', rows.map(ticket => ticket.tripId), signal))
    return { rows, trips: Object.fromEntries(allTrips.map(trip => [trip.id, trip])), labels: await tripLabels(api, allTrips, signal) }
  }, [api, offset])
  const tickets = useResource(load)
  return <>
    <PageTitle title="Мои билеты" />
    <Resource value={tickets}>{({ rows, trips, labels }) => <>
      {!rows.length && <Empty>Здесь появятся ваши билеты. <a href="#/trips">Найти рейс</a></Empty>}
      <div className="results">{rows.map(ticket => <TicketCard key={ticket.id} ticket={ticket} trip={trips[ticket.tripId]}
        label={labels[ticket.tripId]} api={api} reload={tickets.reload} />)}</div>
      <Pager count={rows.length} offset={offset} size={pageSize} onChange={setOffset} />
    </>}</Resource>
  </>
}

function TicketCard({ ticket, trip, label, api, reload }) {
  const action = useAction()
  const [confirm, setConfirm] = useState(false)
  const [departed, setDeparted] = useState(() => parseUtc(trip.departureAt) <= new Date())
  useEffect(() => {
    const remaining = parseUtc(trip.departureAt).getTime() - Date.now()
    if (remaining <= 2_147_483_647) {
      const timer = setTimeout(() => setDeparted(true), Math.max(0, remaining))
      return () => clearTimeout(timer)
    }
  }, [trip.departureAt])
  const canCancel = trip.status === 1 && !departed
  return <article className="panel trip-card">
    <div><h3>{label.route}</h3>
      <p>{dateTime(trip.departureAt)} · Место {ticket.seatCode || '—'} · {money(ticket.price)}</p>
      <Status error={action.error} />
      {canCancel && !confirm && <div className="ticket-confirm">
        <div className="actions">
          <button className="secondary" onClick={() => setConfirm(true)}>Отменить билет</button>
        </div>
      </div>}
      {confirm && <div className="ticket-confirm">
        <p>Отменить билет?</p>
        <div className="actions">
          <button className="danger" disabled={action.busy} onClick={async () => {
            const result = await action.run(() => post(api, `/tickets/${ticket.id}/cancel`))
            if (result) reload()
          }}>Подтвердить отмену</button>
          <button className="secondary" disabled={action.busy} onClick={() => setConfirm(false)}>Оставить билет</button>
        </div>
      </div>}
    </div>
    <div className="trip-card-action"><Badge tone={ticket.status === 1 ? 'green' : ''}>
      {ticket.status === 1 ? 'Забронирован' : 'Отменён'}</Badge>
    </div>
  </article>
}
