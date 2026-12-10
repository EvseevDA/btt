import { useCallback, useState } from 'react'
import { isoLocal, listAll, post } from '../api'
import { Badge, Empty, Field, PageTitle, Resource, Status } from '../ui'
import { useAction, useResource } from '../hooks'
import { values } from '../api'
import { OrganizationQueue } from './Organizations'
import { RegistrationQueue } from './Registration'
import { canAdmin, hasOrganizationPermission, requestTypes, submissionPermission } from '../permissions'

export function Carrier({ api, kinds, session }) {
  const organizationIds = session.organizations.map(org => org.id).join(',')
  const load = useCallback(async signal => {
    if (!organizationIds) return []
    const results = await Promise.all(organizationIds.split(',').map(id => listAll(api, '/transporters', { organizationId: id }, signal)))
    return results.flat()
  }, [api, organizationIds])
  const carriers = useResource(load, { poll: 6000 })
  const availableTypes = [1, 2, 3].filter(type => session.organizations.some(org => hasOrganizationPermission(org, submissionPermission[type])))
  return <>
    <PageTitle title="Кабинет перевозчика">Регистрация, удостоверения и планирование рейсов.</PageTitle>
    {availableTypes.length > 0 && <div className="actions">
      {availableTypes.map(type => <a key={type} className="button secondary" href={`#/registration/new/${type}`}>{requestTypes[type]}</a>)}
    </div>}
    <section className="section"><h2>Перевозчики моих организаций</h2>
      <Resource value={carriers}>{data => <>
        {!data.length && <Empty>Перевозчиков пока нет. Для подачи заявления нужно соответствующее право в организации. <a href="#/organizations">Перейти к организациям</a></Empty>}
        <div className="results">{data.map(carrier => {
          const org = session.organizations.find(item => item.id === carrier.organizationId)
          return <article className="panel org-card" key={carrier.id}>
            <div><h3>{org?.name}</h3><p className="muted">{kinds.find(kind => kind.id === carrier.transportKindId)?.name}</p></div>
            <div className="actions"><Badge tone={carrier.status === 1 ? 'green' : ''}>{carrier.status === 1 ? 'Действует' : 'Не действует'}</Badge>
              <a className="button secondary" href={`#/certificates/${carrier.id}`}>Удостоверение</a>
              {carrier.status === 1 && hasOrganizationPermission(org, 'PUBLISH_TRIPS') && <a className="button" href={`#/schedule/${carrier.id}`}>Создать рейс</a>}
            </div>
          </article>
        })}</div>
      </>}</Resource>
    </section>
    <RegistrationQueue api={api} session={session} />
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
        <PageTitle title="Создать рейс">{org?.name} · {kind}</PageTitle>
        {!hasOrganizationPermission(org, 'PUBLISH_TRIPS') || carrier.status !== 1 ? <Empty>Для создания рейсов нужно право публикации и действующая регистрация перевозчика.</Empty>
          : points.length < 2 ? <Empty>Для этого вида транспорта нужно минимум два пункта в справочнике.</Empty>
            : <ScheduleForm key={carrier.transportKindId} api={api} points={points} carrier={id} />}
      </>
    }}</Resource>
  </>
}

function ScheduleForm({ api, points, carrier }) {
  const action = useAction()
  const [departurePointId, setDeparturePoint] = useState('')
  const [destinationPointId, setDestinationPoint] = useState('')
  async function create(event) {
    const form = values(event)
    const result = await action.run(async () => {
      const seatCodes = form.seatCodes.split(/[\s,;]+/).filter(Boolean)
      const departureAt = isoLocal(form.departureAt)
      const arrivalAt = isoLocal(form.arrivalAt)
      if (new Date(departureAt) <= new Date() || arrivalAt <= departureAt) {
        throw new Error('Время отправления должно быть в будущем, а прибытие позже отправления.')
      }
      if (!seatCodes.length || seatCodes.length > 1000 || new Set(seatCodes).size !== seatCodes.length || seatCodes.some(code => code.length > 20)) {
        throw new Error('Укажите от 1 до 1000 уникальных кодов мест длиной до 20 символов.')
      }
      return post(api, '/trips', { transporterId: carrier, departurePointId, destinationPointId, departureAt, arrivalAt,
        basePrice: Number(form.basePrice), seatCodes })
    })
    if (result) location.hash = `#/trips/${result.id}`
  }
  return <form className="panel stack" onSubmit={create}>
    <div className="fields">
      <PointField label="Пункт отправления" points={points} value={departurePointId}
        excluded={destinationPointId} onChange={setDeparturePoint} />
      <PointField label="Пункт назначения" points={points} value={destinationPointId}
        excluded={departurePointId} onChange={setDestinationPoint} />
    </div>
    <div className="fields">
      <Field label="Отправление"><input type="datetime-local" required name="departureAt" /></Field>
      <Field label="Прибытие"><input type="datetime-local" required name="arrivalAt" /></Field>
    </div>
    <p className="muted">Дата и время указываются в часовом поясе устройства.</p>
    <Field label="Цена билета, ₽"><input type="number" min="0" max="9999999999.99" step="0.01" required name="basePrice" /></Field>
    <Field label="Коды мест"><textarea name="seatCodes" required maxLength={22000} placeholder="Например: 1A, 1B, 2A, 2B" /></Field>
    <Status error={action.error} />
    <button disabled={action.busy}>Опубликовать рейс</button>
  </form>
}

function PointField({ label, points, value, excluded, onChange }) {
  return <Field label={label}>
    <select required value={value} onChange={event => onChange(event.target.value)}>
      <option value="" disabled>Выберите пункт</option>
      {points.map(point => <option key={point.id} value={point.id} disabled={point.id === excluded}>
        {point.city}, {point.name}
      </option>)}
    </select>
  </Field>
}

const roles = {
  PORTAL_ADMIN: 'Администратор портала',
  REGISTRATION_MANAGER: 'Начальник отдела рассмотрения заявлений',
  REGISTRATION_EXECUTOR: 'Исполнитель по заявлениям',
  REGISTRATION_APPROVER: 'Согласующий решения',
}

export function Admin({ api, session }) {
  const [form, setForm] = useState('')
  const { permissions } = session
  if (!canAdmin(permissions)) return <Empty>Этот раздел доступен сотрудникам администрации.</Empty>
  return <>
    <PageTitle title="Администрация">Сотрудники и рассмотрение заявлений.</PageTitle>
    <div className="actions">
      {permissions.includes('account.staff.create') && <button className="secondary" aria-expanded={form === 'staff'} onClick={() =>
        setForm(form === 'staff' ? '' : 'staff')}>Добавить сотрудника</button>}
      {permissions.includes('transporter.admin-cancellation.submit') && <a className="button secondary" href="#/registration/new/4">Подать заявление на отмену регистрации</a>}
    </div>
    {form === 'staff' && <StaffForm api={api} />}
    {permissions.includes('organization.registration.decide') && <OrganizationQueue api={api} session={session} admin />}
    {permissions.some(permission => permission.startsWith('transporter.')) && <RegistrationQueue api={api} session={session} />}
  </>
}

function StaffForm({ api }) {
  const action = useAction()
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
        return account
      }, 'Аккаунт сотрудника создан.')
    }}>
      <div className="fields">
        <Field label="Имя и фамилия"><input name="fullName" required maxLength={255} /></Field>
        <Field label="Электронная почта"><input name="email" type="email" required maxLength={255} /></Field>
        <Field label="Логин сотрудника"><input name="username" required maxLength={100} autoComplete="off" /></Field>
        <Field label="Пароль сотрудника"><input name="password" type="password" required minLength={12} maxLength={64} autoComplete="new-password" /></Field>
      </div>
      <fieldset className="stack"><legend>Роли</legend>
        {Object.entries(roles).map(([key, label]) => <label key={key} className="check"><input type="checkbox" name="roleNames" value={key} /> {label}</label>)}
      </fieldset>
      <Status error={action.error} notice={action.notice} />
      <button disabled={action.busy}>Создать аккаунт сотрудника</button>
    </form>
  </section>
}
