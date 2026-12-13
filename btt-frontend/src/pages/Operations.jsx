import { useCallback, useState } from 'react'
import { isoLocal, listAll, post } from '../api'
import { Badge, Empty, Field, PageTitle, PagedItems, Resource, SearchPicker, Status, Tabs } from '../ui'
import { useAction, useResource } from '../hooks'
import { uniqueFieldValue, values } from '../api'
import { AccountFields } from './Auth'
import { OrganizationQueue } from './Organizations'
import { RegistrationQueue } from './Registration'
import { canAdmin, hasOrganizationPermission, requestTypes, submissionPermission } from '../permissions'

export function Carrier({ api, kinds, session }) {
  const [tab, setTab] = useState('carriers')
  const organizationIds = session.organizations.map(org => org.id).join(',')
  const load = useCallback(async signal => {
    if (!organizationIds) return []
    const results = await Promise.all(organizationIds.split(',').map(id => listAll(api, '/transporters', { organizationId: id }, signal)))
    return results.flat()
  }, [api, organizationIds])
  const carriers = useResource(load, { poll: 6000 })
  const availableTypes = [1, 2, 3].filter(type => session.organizations.some(org => hasOrganizationPermission(org, submissionPermission[type])))
  return <>
    <PageTitle title="Кабинет перевозчика" />
    <Tabs active={tab} onChange={setTab} label="Кабинет перевозчика"
      items={[['carriers', 'Перевозчики'], ['requests', 'Заявления']]} />
    {tab === 'requests' ? <>
    {availableTypes.length > 0 && <div className="actions">
      {availableTypes.map(type => <a key={type} className="button request-action" href={`#/registration/new/${type}`}>{requestTypes[type]}</a>)}
    </div>}
    <RegistrationQueue api={api} session={session} />
    </> : <section className="section">
      <Resource value={carriers}>{data => <PagedItems items={data} label="Перевозчики">{items => <>
        {!items.length && <Empty>Перевозчиков пока нет. Для подачи заявления нужно соответствующее право в организации. <a href="#/organizations">Перейти к организациям</a></Empty>}
        <div className="results">{items.map(carrier => {
          const org = session.organizations.find(item => item.id === carrier.organizationId)
          return <article className="panel org-card" key={carrier.id}>
            <div><h3>{carrier.name}</h3><p className="muted">{org?.name} · {kinds.find(kind => kind.id === carrier.transportKindId)?.name}</p></div>
            <div className="actions"><Badge tone={carrier.status === 1 ? 'green' : ''}>{carrier.status === 1 ? 'Действует' : 'Не действует'}</Badge>
              <a className="button secondary" href={`#/certificates/${carrier.id}`}>Удостоверение</a>
              {carrier.status === 1 && hasOrganizationPermission(org, 'PUBLISH_TRIPS') && <a className="button" href={`#/schedule/${carrier.id}`}>Создать рейс</a>}
            </div>
          </article>
        })}</div>
      </>}</PagedItems>}</Resource>
    </section>}
  </>
}

export function Schedule({ api, id, session, kinds }) {
  const load = useCallback(async signal => {
    const carrier = await api(`/transporters/${id}`, { signal })
    const points = await listAll(api, '/transport-points', { transportKindId: carrier.transportKindId }, signal)
    return { carrier, points }
  }, [api, id])
  const schedule = useResource(load)
  return <>
    <a className="back" href="#/carrier">← К кабинету перевозчика</a>
    <Resource value={schedule}>{({ carrier, points }) => {
      const org = session.organizations.find(item => item.id === carrier.organizationId)
      const kind = kinds.find(item => item.id === carrier.transportKindId)?.name
      return <>
        <PageTitle title="Создать рейс">{carrier.name} · {org?.name} · {kind}</PageTitle>
        {!hasOrganizationPermission(org, 'PUBLISH_TRIPS') || carrier.status !== 1 ? <Empty>Для создания рейсов нужно право публикации и действующая регистрация перевозчика.</Empty>
          : points.length < 2 ? <Empty>Для этого вида транспорта нужно минимум два пункта в справочнике.</Empty>
            : <ScheduleForm key={carrier.transportKindId} api={api} points={points} carrier={id} />}
      </>
    }}</Resource>
  </>
}

function ScheduleForm({ api, points, carrier }) {
  const action = useAction()
  const [departure, setDeparture] = useState({ id: '', text: '' })
  const [destination, setDestination] = useState({ id: '', text: '' })
  const [rows, setRows] = useState([0])
  const [nextRow, setNextRow] = useState(1)
  const options = excluded => points.filter(point => point.id !== excluded)
    .map(point => ({ value: point.id, label: `${point.city}, ${point.name}` }))

  async function create(event) {
    const form = values(event)
    const result = await action.run(async () => {
      const seats = rows.map(row => ({ seatCode: form[`seat-${row}`].trim(), price: Number(form[`price-${row}`]) }))
      const departureAt = isoLocal(form.departureAt)
      const arrivalAt = isoLocal(form.arrivalAt)
      if (new Date(departureAt) <= new Date() || arrivalAt <= departureAt) {
        throw new Error('Время отправления должно быть в будущем, а прибытие позже отправления.')
      }
      if (!departure.id || !destination.id || departure.id === destination.id) {
        throw new Error('Выберите два разных пункта из справочника.')
      }
      if (new Set(seats.map(seat => seat.seatCode)).size !== seats.length) {
        throw new Error('Коды мест должны различаться.')
      }
      return post(api, '/trips', { transporterId: carrier, departurePointId: departure.id,
        destinationPointId: destination.id, departureAt, arrivalAt, seats })
    })
    if (result) location.hash = `#/trips/${result.id}`
  }
  return <form className="panel stack" onSubmit={create}>
    <div className="fields">
      <SearchPicker label="Пункт отправления" options={options(destination.id)} text={departure.text} required paginated
        onText={text => setDeparture(current => ({ ...current, text }))}
        onSelect={id => setDeparture(current => ({ ...current, id }))} />
      <SearchPicker label="Пункт назначения" options={options(departure.id)} text={destination.text} required paginated
        onText={text => setDestination(current => ({ ...current, text }))}
        onSelect={id => setDestination(current => ({ ...current, id }))} />
      <Field label="Отправление" validate={value => value && new Date(value) <= new Date() ? 'Выберите время в будущем.' : ''}><input type="datetime-local" required name="departureAt" /></Field>
      <Field label="Прибытие" validate={(value, input) => {
        const departureAt = input.form.elements.departureAt.value
        return value && departureAt && value <= departureAt ? 'Прибытие должно быть позже отправления.' : ''
      }}><input type="datetime-local" required name="arrivalAt" /></Field>
    </div>
    <p className="muted">Дата и время указываются в часовом поясе устройства.</p>
    <fieldset className="stack"><legend>Места и цены</legend>
      {rows.map((row, index) => <div className="seat-row" key={row}>
        <Field label={`Код места ${index + 1}`} validate={(_, input) =>
          uniqueFieldValue(input, 'seat-') ? '' : 'Код места уже указан.'}>
          <input name={`seat-${row}`} required maxLength={20} pattern=".*\S.*" title="Введите код места." />
        </Field>
        <Field label="Цена за место, ₽"><input name={`price-${row}`} type="number" min="0" max="9999999999.99" step="0.01" required /></Field>
        <button type="button" className="secondary" disabled={rows.length === 1}
          onClick={() => setRows(current => current.filter(key => key !== row))}>Убрать</button>
      </div>)}
      <button type="button" className="secondary" disabled={rows.length === 1000}
        onClick={() => { setRows(current => [...current, nextRow]); setNextRow(nextRow + 1) }}>Добавить место</button>
    </fieldset>
    <Status error={action.error} />
    <button disabled={action.busy}>Опубликовать рейс</button>
  </form>
}

const roles = {
  PORTAL_ADMIN: 'Администратор портала',
  REGISTRATION_MANAGER: 'Начальник отдела рассмотрения заявлений',
  REGISTRATION_EXECUTOR: 'Исполнитель по заявлениям',
  REGISTRATION_APPROVER: 'Согласующий решения',
}

export function Admin({ api, session }) {
  const [active, setActive] = useState('')
  const { permissions } = session
  if (!canAdmin(permissions)) return <Empty>Этот раздел доступен сотрудникам администрации.</Empty>
  const tabs = [
    permissions.includes('organization.registration.decide') && ['organizations', 'Подключение организаций'],
    permissions.some(permission => permission.startsWith('transporter.')) && ['requests', 'Заявления'],
    permissions.includes('account.staff.create') && ['staff', 'Сотрудники администрации'],
  ].filter(Boolean)
  const tab = tabs.find(([key]) => key === active)?.[0] || tabs[0]?.[0]
  return <>
    <PageTitle title="Администрация" />
    <Tabs active={tab} items={tabs} onChange={setActive} label="Администрация" />
    {tab === 'staff' && <StaffForm api={api} />}
    {tab === 'organizations' && <OrganizationQueue api={api} session={session} admin />}
    {tab === 'requests' && <>
      {permissions.includes('transporter.admin-cancellation.submit') &&
        <a className="button request-action" href="#/registration/new/4">Подать заявление на отмену регистрации</a>}
      <RegistrationQueue api={api} session={session} admin />
    </>}
  </>
}

const inheritedRoles = {
  PORTAL_ADMIN: ['REGISTRATION_MANAGER', 'REGISTRATION_EXECUTOR', 'REGISTRATION_APPROVER'],
  REGISTRATION_MANAGER: ['REGISTRATION_EXECUTOR'],
}

function StaffForm({ api }) {
  const action = useAction()
  const [selected, setSelected] = useState([])
  const [rolesTouched, setRolesTouched] = useState(false)
  function toggle(role, checked) {
    setSelected(current => checked
      ? [...current.filter(item => !inheritedRoles[role]?.includes(item)), role]
      : current.filter(item => item !== role))
  }
  return <section className="panel section">
    <h2>Новый сотрудник</h2>
    <form className="stack" onSubmit={event => {
      const form = event.currentTarget
      const data = new FormData(form)
      event.preventDefault()
      action.run(async () => {
        const roleNames = data.getAll('roleNames')
        if (!roleNames.length) throw new Error('Выберите хотя бы одну роль сотрудника.')
        const account = await post(api, '/users', { fullName: data.get('fullName'), username: data.get('username'),
          email: data.get('email'), password: data.get('password'), roleNames })
        form.reset()
        setSelected([])
        setRolesTouched(false)
        return account
      }, 'Аккаунт сотрудника создан.')
    }}>
      <AccountFields />
      <fieldset className="stack" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setRolesTouched(true)
      }}><legend>Роли</legend>
        {Object.entries(roles).map(([key, label]) => {
          const inherited = selected.some(role => inheritedRoles[role]?.includes(key))
          return <label key={key} className="check"><input type="checkbox" name="roleNames" value={key}
            checked={inherited || selected.includes(key)} disabled={inherited}
            onChange={event => toggle(key, event.target.checked)} /> {label}{inherited && ' · входит в выбранную роль'}</label>
        })}
        {rolesTouched && !selected.length && <span className="field-error" role="alert">
          Выберите хотя бы одну роль сотрудника.
        </span>}
      </fieldset>
      <Status error={action.error} notice={action.notice} />
      <button disabled={action.busy}>Создать аккаунт сотрудника</button>
    </form>
  </section>
}
