import { useCallback, useEffect, useState } from 'react'
import { dateTime, listAll, money, parseUtc, post, query } from '../api'
import { Badge, Empty, Field, FilterPanel, PageTitle, Pager, Resource, SearchPicker, Status } from '../ui'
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

const initialFilters = { source: '', destination: '', carrier: '', transportKindId: '', date: '', minPrice: '', maxPrice: '', bookableOnly: true }

export function TripSearch({ api, kinds }) {
  const [form, setForm] = useState(initialFilters)
  const [filters, setFilters] = useState({ bookableOnly: true })
  const [offset, setOffset] = useState(0)
  const [validation, setValidation] = useState('')
  const loadCatalog = useCallback(async signal => {
    const ids = form.transportKindId ? [form.transportKindId] : kinds.map(kind => kind.id)
    const [lists, carriers] = await Promise.all([
      Promise.all(ids.map(transportKindId => listAll(api, '/transport-points', { transportKindId }, signal))),
      listAll(api, '/transporters', { transportKindId: form.transportKindId }, signal),
    ])
    const options = names => [...new Set(names)].sort((a, b) => a.localeCompare(b, 'ru'))
      .map(value => ({ value, label: value }))
    return {
      points: options(lists.flat().map(point => `${point.city}, ${point.name}`)),
      carriers: options(carriers.filter(carrier => carrier.status === 1).map(carrier => carrier.name)),
    }
  }, [api, kinds, form.transportKindId])
  const catalog = useResource(loadCatalog)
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
    const { date, ...criteria } = form
    let departureFrom, departureUntil
    if (date) {
      const start = new Date(`${date}T00:00`)
      departureFrom = start.toISOString()
      start.setDate(start.getDate() + 1)
      departureUntil = start.toISOString()
    }
    setOffset(0)
    setFilters({ ...criteria, departureFrom, departureUntil })
  }

  return <>
    <section className="trip-hero">
      <PageTitle title="Доступные рейсы" />
      <FilterPanel>
        <form onSubmit={search} className="search-form">
          {[['source', 'Откуда', 'points'], ['destination', 'Куда', 'points'], ['carrier', 'Перевозчик', 'carriers']]
            .map(([key, label, list]) => <SearchPicker key={key} label={label} options={catalog.data?.[list] || []}
              text={form[key]} onText={value => update(key, value)} loading={catalog.loading} />)}
          <Field label="Дата отправления"><input type="date" value={form.date} onChange={event => update('date', event.target.value)} /></Field>
          <Field label="Вид транспорта"><select value={form.transportKindId} onChange={event => {
            setForm(current => ({ ...current, transportKindId: event.target.value, source: '', destination: '', carrier: '' }))
          }}><option value="">Любой</option>
            {kinds.map(kind => <option key={kind.id} value={kind.id}>{kind.name}</option>)}</select></Field>
          {[['minPrice', 'Цена от, ₽'], ['maxPrice', 'Цена до, ₽']].map(([key, label]) =>
            <Field label={label} key={key}><input type="number" min="0" max="9999999999.99" step="0.01"
              value={form[key]} onChange={event => update(key, event.target.value)} /></Field>)}
          <label className="check search-check"><input type="checkbox" checked={form.bookableOnly}
            onChange={event => update('bookableOnly', event.target.checked)} /> Только со свободными местами</label>
          <Status error={validation || catalog.error} />
          <div className="actions"><button>Найти рейсы</button><button type="button" className="secondary" onClick={() => {
            setForm(initialFilters)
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
        <div className="results">{rows.map(trip => <article className="panel trip-card" key={trip.id}>
          <div><p className="muted metadata">{labels[trip.id].kind} · {labels[trip.id].carrier}</p>
            <h3>{labels[trip.id].route}</h3>
            <p className="trip-time">{dateTime(trip.departureAt)} → {dateTime(trip.arrivalAt)}</p></div>
          <div className="trip-card-action"><strong>от {money(trip.basePrice)}</strong>
            <span className="muted">Свободных мест: {trip.availableSeats ?? 0}</span>
            <a className="button secondary" href={`#/trips/${trip.id}`}>Выбрать рейс</a></div>
        </article>)}</div>
        <Pager count={rows.length} offset={offset} size={pageSize} onChange={setOffset} />
      </>}</Resource>
    </section>
  </>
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
    await action.run(async () => {
      try {
        const ticket = await post(api, '/tickets', { tripId: id, ...(seat ? { seatCode: seat } : {}) })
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
    {canBook && booked && <div className="message notice" role="status">Билет оформлен. Место {booked.seatCode} · {money(booked.price)}. <a href="#/tickets">Мои билеты</a></div>}
    <Resource value={details}>{({ trip, seats, label }) => <>
      <PageTitle title={label.route}>{label.kind} · {label.carrier}</PageTitle>
      <div className="panel stack">
        <dl className="facts"><div><dt>Отправление</dt><dd>{dateTime(trip.departureAt)}</dd></div>
          <div><dt>Прибытие</dt><dd>{dateTime(trip.arrivalAt)}</dd></div><div><dt>Стоимость</dt><dd>от {money(trip.basePrice)}</dd></div></dl>
        {canBook && !booked && <h2>Места</h2>}
        {!canBook && <p className="muted">{signedIn ? 'Бронирование доступно пассажирам.'
          : <><a href="#/login">Войдите</a> как пассажир, чтобы забронировать билет.</>}</p>}
        {canBook && seats.some(item => item.available) && !booked ? <form className="stack" onSubmit={event => { event.preventDefault(); book() }}>
          <label className="check"><input type="radio" name="seat" checked={!seat} onChange={() => setSeat('')} /> Подобрать свободное место автоматически</label>
          <div className="seat-map" aria-label="Места рейса">
            {seats.map(item => <label key={item.seatCode} className={`seat ${item.available ? '' : 'taken'}`}>
              <input type="radio" name="seat" disabled={!item.available} value={item.seatCode} checked={seat === item.seatCode}
                onChange={() => setSeat(item.seatCode)} /><span>{item.seatCode} · {money(item.price)}</span>
            </label>)}
          </div>
          <button disabled={action.busy}>Забронировать билет</button>
        </form> : canBook && !booked && <Empty>На этот рейс сейчас нет доступных мест.</Empty>}
      </div>
    </>}</Resource>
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
      {confirm && <div className="actions"><span>Отменить билет?</span>
        <button className="danger" disabled={action.busy} onClick={async () => {
          const result = await action.run(() => post(api, `/tickets/${ticket.id}/cancel`))
          if (result) reload()
        }}>Подтвердить отмену</button>
        <button className="secondary" disabled={action.busy} onClick={() => setConfirm(false)}>Оставить билет</button>
      </div>}
    </div>
    <div className="trip-card-action"><Badge tone={ticket.status === 1 ? 'green' : ''}>
      {ticket.status === 1 ? 'Забронирован' : 'Отменён'}</Badge>
      {canCancel && !confirm && <button className="secondary" onClick={() => setConfirm(true)}>Отменить билет</button>}
    </div>
  </article>
}
