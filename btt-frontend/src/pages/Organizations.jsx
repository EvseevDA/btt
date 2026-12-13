import { canSeeAllOrganizations, hasOrganizationPermission, isOrganizationRepresentative, organizationPermissions } from '../permissions'
import { useCallback, useState } from 'react'
import { dateTime, post, query } from '../api'
import { Badge, Empty, Field, FilterPanel, PageTitle, PagedItems, PagedResource, Resource, SelectField, Status, Tabs } from '../ui'
import { useAction, useRemotePage, useResource } from '../hooks'
import { values } from '../api'
import { AccountFields, OrganizationFields } from './Auth'

const labels = { 1: 'На проверке', 2: 'Одобрено', 3: 'Отклонено' }
const pendingReview = item => item.status === 1

export function Organizations({ api, session }) {
  const [tab, setTab] = useState('organizations')
  const [form, setForm] = useState(false)
  const action = useAction()
  if (canSeeAllOrganizations(session)) return <OrganizationDirectory api={api} />
  return <>
    <PageTitle title="Организации" />
    <Tabs active={tab} onChange={setTab} label="Разделы организаций"
      items={[['organizations', 'Мои организации'], ['requests', 'Заявки']]} />
    {tab === 'requests' ? <OrganizationQueue api={api} session={session} /> : <>
      {!session.organizations.length && <div className="actions">
        <button className="request-action" aria-expanded={form} onClick={() => setForm(!form)}>Подключить организацию</button>
      </div>}
      {form && <section className="panel section">
        <h2>Подключение организации</h2>
        <form className="stack" onSubmit={async event => {
          const data = values(event)
          const result = await action.run(() => post(api, '/organization-registrations', data))
          if (result) location.hash = `#/organization-requests/${result.id}`
        }}>
          <OrganizationFields />
          <Status error={action.error} />
          <button disabled={action.busy}>Подать заявку</button>
        </form>
      </section>}
    <section className="section"><h2>Мои организации</h2>
      {!session.organizations.length && <Empty>У вас пока нет подключённых организаций.</Empty>}
      <PagedItems items={session.organizations} label="Мои организации">{items => <div className="results">
        {items.map(org => <article className="panel org-card" key={org.id}>
          <div><h3>{org.name}</h3><p className="muted">{isOrganizationRepresentative(org) ? 'Представитель организации' : 'Сотрудник организации'}</p></div>
          {hasOrganizationPermission(org, 'CONFIRM_MEMBERS') && <a className="button secondary" href={`#/organizations/${org.id}/members`}>Сотрудники</a>}
        </article>)}
      </div>}</PagedItems>
    </section>
    </>}
  </>
}

function OrganizationDirectory({ api }) {
  const [search, setSearch] = useState('')
  const load = useCallback((signal, offset, limit) => api('/transporter-organizations' + query({ search, offset, limit }), { signal }),
    [api, search])
  const organizations = useRemotePage(load)
  return <>
    <PageTitle title="Организации">Подключённые организации перевозчиков.</PageTitle>
    <Field label="Поиск по названию, ИНН или ОГРН">
      <input maxLength={255} value={search} onChange={event => { setSearch(event.target.value); organizations.pagination.setPage(0) }} />
    </Field>
    <PagedResource {...organizations} label="Организации">{items => <>
      {!items.length && <Empty>Организации не найдены.</Empty>}
      <div className="results">{items.map(item => <article className="panel org-card" key={item.id}>
        <div><h3>{item.name}</h3><p className="muted">ИНН {item.inn} · ОГРН {item.ogrn}</p><p>{item.legalAddress}</p></div>
      </article>)}</div>
    </>}</PagedResource>
  </>
}

export function OrganizationQueue({ api, session, admin = false }) {
  const [status, setStatus] = useState(admin ? '1' : '')
  const load = useCallback((signal, offset, limit) => api('/organization-requests' + query({ status, type: admin ? 1 : undefined, limit, offset }), { signal }),
    [api, status, admin])
  const requests = useRemotePage(load, { poll: 4000 })
  return <section className="section">
    <h2>{admin ? 'Подключение организаций' : 'Заявки организаций'}</h2>
    <FilterPanel><div className="filter-row"><SelectField label="Статус заявки" placeholder="Все" value={status}
      options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
      onChange={value => { setStatus(value); requests.pagination.setPage(0) }} /></div></FilterPanel>
    <PagedResource {...requests} label="Заявки организаций">{data => <>
      {!data.length && <Empty>Заявок пока нет.</Empty>}
      <div className="results">{data.map(item => <article className="panel org-card" key={item.id}>
        <div><h3>{item.organizationData?.name || session.organizations.find(org => org.id === item.organizationId)?.name || 'Заявка на вступление'}</h3>
          <p className="muted">{item.type === 1 ? 'Подключение' : 'Вступление'} · {item.applicantId === session.account.id ? 'Моя заявка · ' : ''}{dateTime(item.createdAt)}</p>
        </div>
        <div className="actions"><Badge tone={item.status === 2 ? 'green' : item.status === 1 ? 'amber' : ''}>{labels[item.status]}</Badge>
          <a className="button secondary" href={`#/organization-requests/${item.id}`}>Открыть заявку</a></div>
      </article>)}</div>
    </>}</PagedResource>
  </section>
}

export function OrganizationRequest({ api, session, id, refreshSession }) {
  const action = useAction()
  const [submitted, setSubmitted] = useState(false)
  const path = `/organization-requests/${id}`
  const load = useCallback(signal => api(path, { signal }), [api, path])
  const request = useResource(load, { poll: 2500, shouldPoll: pendingReview })
  return <>
    <a className="back" href="#/organizations">← К организациям</a>
    <Resource value={request}>{item => {
      const review = item.applicantId !== session.account.id && (item.type === 1
        ? session.permissions.includes('organization.registration.decide')
        : session.organizations.some(member => member.id === item.organizationId && hasOrganizationPermission(member, 'CONFIRM_MEMBERS')))
      return <>
        <PageTitle title={item.type === 1 ? 'Подключение организации' : 'Вступление в организацию'}>
          {item.organizationData?.name || item.organizationName}
        </PageTitle>
        <div className="panel stack">
          <div className="actions"><Badge tone={item.status === 2 ? 'green' : item.status === 1 ? 'amber' : ''}>{labels[item.status]}</Badge>
            <span className="muted">Подано {dateTime(item.createdAt)}</span></div>
          {item.organizationData && <dl className="facts">
            <div><dt>ИНН</dt><dd>{item.organizationData.inn}</dd></div>
            <div><dt>ОГРН</dt><dd>{item.organizationData.ogrn}</dd></div>
            <div><dt>Адрес</dt><dd>{item.organizationData.legalAddress}</dd></div>
            <div><dt>Подтверждение полномочий</dt><dd>{item.organizationData.authorityEvidence}</dd></div>
          </dl>}
          {item.decisionComment && <p>Комментарий: {item.decisionComment}</p>}
          {item.status === 1 && (item.decidedById || submitted) && <Status notice="Решение принято к обработке. Статус обновится автоматически." />}
          {item.status === 2 && item.applicantId === session.account.id &&
            <a href="#/organizations" onClick={refreshSession}>Перейти к моим организациям</a>}
        </div>
        {review && item.status === 1 && !item.decidedById && !submitted && <section className="panel section">
          <h2>Решение по заявке</h2>
          <ReviewOrganization action={action} submit={async data => {
            const result = await action.run(() => post(api, path + '/decision', data))
            if (result) { setSubmitted(true); request.reload() }
          }} />
        </section>}
      </>
    }}</Resource>
  </>
}

function ReviewOrganization({ action, submit }) {
  const [result, setResult] = useState('true')
  const approved = result === 'true'
  return <form className="stack" onSubmit={event => {
    const { comment } = values(event)
    submit({ approved, ...(comment.trim() ? { comment: comment.trim() } : {}) })
  }}>
    <SelectField label="Результат проверки" value={result} onChange={setResult} required
      options={[{ value: 'true', label: 'Одобрить' }, { value: 'false', label: 'Отклонить' }]} />
    <Field label={approved ? 'Комментарий' : 'Причина отказа'}
      validate={value => !approved && !value.trim() ? 'Укажите причину отказа.' : ''}>
      <textarea name="comment" maxLength={2048} required={!approved} />
    </Field>
    <Status error={action.error} />
    <button disabled={action.busy}>Отправить решение</button>
  </form>
}

export function Members({ api, session, id }) {
  const organization = session.organizations.find(item => item.id === id)
  const canManage = isOrganizationRepresentative(organization)
  const canAdd = hasOrganizationPermission(organization, 'CONFIRM_MEMBERS')
  const action = useAction()
  const load = useCallback(signal => canManage
    ? api(`/transporter-organizations/${id}/members`, { signal })
    : Promise.resolve([]), [api, id, canManage])
  const members = useResource(load)
  return <>
    <a className="back" href="#/organizations">← К организациям</a>
    <PageTitle title="Сотрудники и права">{organization?.name}</PageTitle>
    {canAdd && <details className="panel section">
      <summary>Добавить сотрудника</summary>
      <form className="stack" onSubmit={async event => {
        const form = event.currentTarget
        const data = values(event)
        const permissions = canManage ? new FormData(form).getAll('permissions') : []
        delete data.permissions
        const result = await action.run(() => post(api, `/transporter-organizations/${id}/members`, { ...data, permissions }),
          'Сотрудник добавлен. Передайте ему логин и пароль.')
        if (result) { form.reset(); members.reload() }
      }}>
        <AccountFields />
        {canManage && <fieldset className="stack"><legend>Полномочия сотрудника</legend>
          {Object.entries(organizationPermissions).map(([permission, label]) =>
            <label key={permission} className="check"><input type="checkbox" name="permissions" value={permission} /> {label}</label>)}
        </fieldset>}
        <Status error={action.error} notice={action.notice} />
        <button disabled={action.busy}>Создать аккаунт</button>
      </form>
    </details>}
    {!canAdd && <Empty>У вас нет права добавлять сотрудников этой организации.</Empty>}
    {canManage && <Resource value={members}>{data => <PagedItems items={data} label="Сотрудники организации">{items => <>
      {!items.length && <Empty>Сотрудников пока нет.</Empty>}
      <div className="results">{items.map(member => <Member key={member.account.id} member={member}
        own={member.account.id === session.account.id} api={api} organization={id} reload={members.reload} />)}</div>
    </>}</PagedItems>}</Resource>}
  </>
}

function Member({ member, own, api, organization, reload }) {
  const action = useAction()
  const representative = isOrganizationRepresentative(member)
  const path = `/transporter-organizations/${organization}/members/${member.account.id}`

  return <form className="panel stack" onSubmit={event => {
    event.preventDefault()
    const permissions = new FormData(event.currentTarget).getAll('permissions')
    action.run(() => api(path + '/permissions', { method: 'PUT', body: { permissions } }), 'Полномочия сохранены.')
  }}>
    <h3>{member.account.fullName}{own ? ' · Вы' : ''}</h3>
    <Badge>{representative ? 'Представитель организации' : 'Сотрудник организации'}</Badge>
    {representative ? <p className="muted">Все полномочия в организации.</p> :
      Object.entries(organizationPermissions).map(([permission, label]) =>
        <label className="check" key={permission}><input type="checkbox" name="permissions" value={permission}
          defaultChecked={member.permissions.includes(permission)} disabled={action.busy} /> {label}</label>)}
    <Status error={action.error} notice={action.notice} />
    {!representative && <div className="actions">
      <button disabled={action.busy}>Сохранить полномочия</button>
      <button type="button" className="secondary" disabled={action.busy} onClick={async () => {
        if (!window.confirm(`Назначить ${member.account.fullName} представителем с полными правами в этой организации?`)) return
        const appointed = await action.run(async () => {
          await api(path + '/representative', { method: 'PUT' })
          return true
        })
        if (appointed) reload()
      }}>Назначить представителем</button>
    </div>}
  </form>
}
