import { useCallback, useState } from 'react'
import { dateTime, listAll, post, query } from '../api'
import { Badge, Empty, Field, FilterPanel, PageTitle, PagedItems, PagedResource, Resource, SearchPicker, SelectField, Status } from '../ui'
import { useAction, useRemotePage, useResource } from '../hooks'
import { uniqueFieldValue, values } from '../api'
import { hasOrganizationPermission, requestTypes, submissionPermission } from '../permissions'

const statuses = { 0: 'Черновик', 1: 'Подано', 2: 'На рассмотрении', 3: 'Одобрено', 4: 'Отклонено',
  5: 'Отозвано', 6: 'На согласовании', 7: 'На доработке' }

const prefixes = { 1: 'registration', 2: 'amendment', 3: 'carrier-cancellation', 4: 'admin-cancellation' }
const permissionsFor = type => `transporter.${prefixes[type]}.`
const openRequest = item => [1, 2, 6, 7].includes(item.status)
const decisionVisible = (status, pending) => !pending && [2, 3, 4, 6, 7].includes(status)
const versionLabels = { 1: 'Действует', 2: 'Изменено', 3: 'Аннулировано' }
const serviceNames = {
  ...requestTypes,
  3: 'Отмена регистрации по инициативе перевозчика',
  4: 'Отмена регистрации по инициативе администрации',
}
const kindOptions = kinds => kinds.map(kind => ({ value: kind.id, label: kind.name }))
const statusOptions = labels => Object.entries(labels).map(([value, label]) => ({ value, label }))
const badgeTone = status => status === 3 ? 'green' : [1, 2, 6, 7].includes(status) ? 'amber' : ''

export function RegistrationQueue({ api, session, admin = false }) {
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [assignedToMe, setAssignedToMe] = useState(false)
  const canDecide = session.permissions.some(permission => permission.startsWith('transporter.') && permission.endsWith('.decide'))
  const load = useCallback((signal, offset, limit) => api('/registration-requests' + query({
    status, type: type === 'cancel' ? undefined : type, cancellationsOnly: type === 'cancel' || undefined,
    assignedToMe: assignedToMe || undefined, offset, limit,
  }), { signal }), [api, status, type, assignedToMe])
  const requests = useRemotePage(load, { poll: 4000 })
  const resetPage = () => requests.pagination.setPage(0)
  return <section className="section">
    <h2>{admin ? 'Заявления' : 'Заявления перевозчиков'}</h2>
    <FilterPanel><div className="filter-row">
      <SelectField label="Статус заявления" placeholder="Все" value={status} options={statusOptions(statuses)}
        onChange={value => { setStatus(value); resetPage() }} />
      <SelectField label="Вид заявления" placeholder="Все" value={type} onChange={value => { setType(value); resetPage() }}
        options={[{ value: '1', label: requestTypes[1] }, { value: '2', label: requestTypes[2] },
          { value: 'cancel', label: 'Отмена регистрации' }]} />
      {admin && canDecide && <label className="check"><input type="checkbox" checked={assignedToMe}
        onChange={event => { setAssignedToMe(event.target.checked); resetPage() }} /> Я исполнитель</label>}
    </div></FilterPanel>
    <PagedResource {...requests} label="Заявления перевозчиков">{data => <>
      {!data.length && <Empty>Заявлений пока нет.</Empty>}
      <div className="results">{data.map(item => <article key={item.id} className="panel org-card">
        <div><h3 className="registration-number">{item.requestNumber}</h3>
          <p className="muted">{serviceNames[item.type]} · {dateTime(item.createdAt)}</p>
          {item.organizationName && <p>{item.organizationName}</p>}</div>
        <div className="actions"><Badge tone={badgeTone(item.status)}>{statuses[item.status]}</Badge>
          <a className="button secondary" href={`#/registration-requests/${item.id}`}>Открыть заявление</a></div>
      </article>)}</div>
    </>}</PagedResource>
  </section>
}

function OrganizationLookup({ api, ids, admin, onSelect, required }) {
  const [text, setText] = useState('')
  const load = useCallback(signal => admin
    ? listAll(api, '/transporter-organizations', { search: text }, signal)
    : ids ? Promise.all(ids.split(',').map(id => api(`/transporter-organizations/${id}`, { signal }))) : Promise.resolve([]),
  [api, admin, ids, text])
  const result = useResource(load)
  return <>
    <SearchPicker label="Организация" options={(result.data || []).map(org => ({
      value: org.id, label: `${org.name} · ИНН ${org.inn}`,
    }))} text={text} onText={setText} onSelect={onSelect} loading={result.loading} required={required} paginated />
    <Status error={result.error} />
  </>
}

function CarrierLookup({ api, kinds, organization, orgIds, allOrganizations, onSelect }) {
  const [text, setText] = useState('')
  const load = useCallback(async signal => {
    const ids = organization ? [organization] : allOrganizations && orgIds ? orgIds.split(',') : []
    const lists = await Promise.all(ids.map(organizationId => listAll(api, '/transporters', { organizationId }, signal)))
    return lists.flat().filter(carrier => carrier.status === 1)
  }, [api, organization, orgIds, allOrganizations])
  const result = useResource(load)
  return <>
    <SearchPicker label="Действующий перевозчик" options={(result.data || []).map(carrier => ({
      value: carrier.id,
      label: `${carrier.name} · ${kinds.find(kind => kind.id === carrier.transportKindId)?.name || 'Вид транспорта'}`,
    }))} text={text} onText={setText} onSelect={onSelect} required loading={result.loading} paginated />
    <Status error={result.error} />
  </>
}

export function CreateRegistration({ api, session, kinds, type }) {
  const orgIds = session.organizations.filter(org => hasOrganizationPermission(org, submissionPermission[type]))
    .map(org => org.id).join(',')
  const [organization, setOrganization] = useState('')
  const [carrier, setCarrier] = useState('')
  const [snapshot, setSnapshot] = useState(null)
  const action = useAction()
  const admin = type === 4
  const amendment = type === 2
  const hasPermission = admin ? session.permissions.includes('transporter.admin-cancellation.submit') : Boolean(orgIds)

  async function loadSnapshot(event) {
    event.preventDefault()
    const result = await action.run(async () => {
      const cert = await api(`/transporters/${carrier}/registration-certificate`)
      const version = await api(`/registration-certificates/${cert.id}/versions/${cert.currentVersionId}`)
      return api(`/transporters/${carrier}/versions/${version.transporterVersionId}`)
    })
    if (result) setSnapshot(result)
  }

  async function save(transporterData) {
    const result = await action.run(() => post(api, '/registration-requests', {
      type,
      ...(type === 1 ? { organizationId: organization } : { transporterId: carrier }),
      ...(transporterData && { transporterData }),
    }))
    if (result) location.hash = `#/registration-requests/${result.id}`
  }

  if (!requestTypes[type] || !hasPermission) return <Empty>У вашего аккаунта нет полномочий для этого заявления.</Empty>
  const picker = <OrganizationLookup api={api} ids={orgIds} admin={admin} required
    onSelect={value => { setOrganization(value); setCarrier('') }} />
  const carrierPicker = <CarrierLookup key={organization} api={api} kinds={kinds} organization={organization}
    orgIds={orgIds} allOrganizations={amendment} onSelect={setCarrier} />

  return <>
    <a className="back" href={admin ? '#/admin' : '#/carrier'}>← К кабинету</a>
    <PageTitle title={requestTypes[type]} />
    {type === 1 && <SnapshotForm kinds={kinds} save={save} action={action}>{picker}</SnapshotForm>}
    {amendment && (snapshot
      ? <SnapshotForm kinds={kinds} save={save} action={action} initial={snapshot} onBack={() => {
        setCarrier('')
        setSnapshot(null)
      }} />
      : <form className="panel stack" onSubmit={loadSnapshot}>
        {carrierPicker}
        <Status error={action.error} />
        <button disabled={action.busy}>Перейти к изменениям</button>
      </form>)}
    {(type === 3 || type === 4) && <form className="panel stack" onSubmit={event => {
      event.preventDefault()
      save()
    }}>
      {picker}
      {organization && carrierPicker}
      <Status error={action.error} />
      <button disabled={action.busy || !organization}>Сохранить черновик</button>
    </form>}
  </>
}

function SnapshotForm({ kinds, save, action, initial, onBack, children }) {
  const [licenses, setLicenses] = useState(() => (initial?.licenses || []).map((license, index) => ({ ...license, key: index })))
  const [nextKey, setNextKey] = useState(licenses.length)
  const [error, setError] = useState('')
  return <form className="panel stack" onSubmit={event => {
    const form = values(event)
    const inputs = licenses.map(({ key }) => ({
      licenseNumber: form[`number-${key}`].trim(),
      issuedAt: form[`issued-${key}`],
      expiresAt: form[`expires-${key}`],
      issuingAuthority: form[`authority-${key}`].trim(),
    }))
    if (inputs.some(item => item.expiresAt < item.issuedAt)) {
      setError('Срок окончания лицензии должен быть не раньше даты выдачи.')
      return
    }
    if (new Set(inputs.map(item => item.licenseNumber)).size !== inputs.length) {
      setError('Номера лицензий должны различаться.')
      return
    }
    setError('')
    save({ name: form.name.trim(), transportKindId: form.transportKindId, licenses: inputs })
  }}>
    {children}
    <Field label="Название перевозчика"><input name="name" required maxLength={255} defaultValue={initial?.name}
      pattern=".*\S.*" title="Введите название перевозчика." /></Field>
    <SelectField label="Вид транспорта" name="transportKindId" required paginated
      defaultValue={initial?.transportKindId} options={kindOptions(kinds)} />
    <div className="split"><h2>Лицензии</h2><button type="button" className="secondary" disabled={licenses.length >= 100}
      onClick={() => { setLicenses(items => [...items, { key: nextKey }]); setNextKey(nextKey + 1) }}>Добавить лицензию</button></div>
    {licenses.map((license, index) => <fieldset key={license.key} className="stack">
      <legend>Лицензия {index + 1}</legend>
      <Field label="Номер лицензии" validate={(_, input) =>
        uniqueFieldValue(input, 'number-') ? '' : 'Номер лицензии уже указан.'}>
        <input name={`number-${license.key}`} required maxLength={100}
          defaultValue={license.licenseNumber} pattern=".*\S.*" title="Введите номер лицензии." />
      </Field>
      <Field label="Дата выдачи"><input name={`issued-${license.key}`} type="date" required defaultValue={license.issuedAt} /></Field>
      <Field label="Действует до" validate={(value, input) => {
        const issuedAt = input.form.elements.namedItem(`issued-${license.key}`).value
        return value && issuedAt && value < issuedAt ? 'Срок окончания не может быть раньше даты выдачи.' : ''
      }}><input name={`expires-${license.key}`} type="date" required defaultValue={license.expiresAt} /></Field>
      <Field label="Выдавший орган"><input name={`authority-${license.key}`} required maxLength={255}
        defaultValue={license.issuingAuthority} pattern=".*\S.*" title="Введите название органа, выдавшего лицензию." /></Field>
      <button type="button" className="secondary" onClick={() =>
        setLicenses(items => items.filter(item => item.key !== license.key))}>Убрать лицензию</button>
    </fieldset>)}
    <Status error={error || action.error} />
    <div className="actions">
      {onBack && <button type="button" className="secondary" disabled={action.busy} onClick={onBack}>Назад к перевозчикам</button>}
      <button disabled={action.busy}>Сохранить черновик</button>
    </div>
  </form>
}

export function RegistrationDetails({ api, id, session, kinds }) {
  const path = `/registration-requests/${id}`
  const [queued, setQueued] = useState(false)
  const action = useAction()
  const load = useCallback(signal => api(path, { signal }), [api, path])
  const request = useResource(load, { poll: 2500, shouldPoll: openRequest })
  async function operate(suffix, body, asynchronous = true) {
    const result = await action.run(() => post(api, path + suffix, body))
    if (result) {
      setQueued(asynchronous)
      request.reload()
    }
  }
  return <>
    <a className="back" href={session.permissions.some(permission => permission.endsWith('.decide') || permission.endsWith('.approve')) ? '#/admin' : '#/carrier'}>← К заявлениям</a>
    <Status error={action.error} />
    <Resource value={request}>{item => <RegistrationContent {...{ api, item, session, kinds, queued, action, operate, path }} />}</Resource>
  </>
}

function RegistrationContent({ api, item, session, kinds, queued, action, operate, path }) {
  const pending = item.workflowActionPending ?? queued
  const canShowDecision = decisionVisible(item.status, pending)
  const loadDecision = useCallback(async signal => {
    if (!decisionVisible(item.status, pending)) return null
    try { return await api(path + '/decision', { signal }) }
    catch (error) { if (error.status !== 404) throw error; return null }
  }, [api, path, item.status, pending])
  const decisionResource = useResource(loadDecision)
  const decision = decisionResource.data
  const own = item.applicantContactId === session.account.id
  const rights = permissionsFor(item.type)
  const canDecide = session.permissions.includes(rights + 'decide')
  const canAssign = canDecide && session.permissions.includes(rights + 'assign')
  const canApprove = session.permissions.includes(rights + 'approve')
    && (!decision?.approver || decision.approver.id === session.account.id)

  return <>
    <PageTitle title={item.requestNumber}>{serviceNames[item.type]} · {item.organizationName} · {dateTime(item.createdAt)}</PageTitle>
    <section className="panel stack">
      <div className="actions"><Badge tone={badgeTone(item.status)}>{statuses[item.status]}</Badge>
        {item.executorId === session.account.id && <span className="muted">Вы исполнитель</span>}</div>
      {item.proposedData && <Snapshot data={item.proposedData} kinds={kinds} />}
      {item.transporterId && <a href={`#/certificates/${item.transporterId}`}>Удостоверение и история перевозчика</a>}
      {canShowDecision && <Resource value={decisionResource}>{current => <div><h2 className="registration-number">Решение № {current.decisionNumber}</h2>
        <p className="muted">Редакция {current.revision}</p>
        {current.approver && <p>Согласующий: {current.approver.fullName}</p>}
        <p>{current.type === 1 ? 'Одобрить' : 'Отказать'}</p>
        {current.comment && <p>Комментарий: {current.comment}</p>}
        {current.changeDescription && <p>Изменения: {current.changeDescription}</p>}
        {current.returnReason && <p>Причина возврата: {current.returnReason}</p>}
      </div>}</Resource>}
      {pending && <Status notice="Действие принято. Статус обновится после обработки." />}
      {!pending && <div className="actions">
        {own && item.status === 0 && <button className="request-action" disabled={action.busy}
          onClick={() => operate('/submit', undefined, false)}>Подать заявление</button>}
        {own && [1, 2, 6, 7].includes(item.status) && <button className="secondary" disabled={action.busy} onClick={() => {
          if (window.confirm('Отозвать заявление?')) operate('/withdraw')
        }}>Отозвать заявление</button>}
        {canDecide && item.status === 1 && <button disabled={action.busy} onClick={() => operate('/claim')}>Взять в работу</button>}
      </div>}
    </section>
    {!pending && canAssign && item.status === 1 && <Assignment api={api} permission={rights + 'decide'} session={session}
      busy={action.busy} submit={executorId => operate('/assign-executor', { executorId })} />}
    {!pending && canDecide && item.executorId === session.account.id && [2, 7].includes(item.status)
      && !decisionResource.loading && !decisionResource.error &&
      <IssueDecision key={decision?.revision || 0} api={api} path={path} type={item.type}
        initial={decision} busy={action.busy} submit={form => operate('/decision', form)} />}
    {!pending && canApprove && item.status === 6 && decision && <ReviewDecision busy={action.busy} revision={decision.revision} submit={operate} />}
  </>
}

function Assignment({ api, permission, session, busy, submit }) {
  const load = useCallback(signal => api('/staff' + query({ permission }), { signal }), [api, permission])
  const staff = useResource(load)
  return <section className="panel section">
    <h2>Назначение исполнителя</h2>
    <Resource value={staff}>{data => {
      const others = data.filter(member => member.id !== session.account.id)
      return others.length ? <form className="stack" onSubmit={event => submit(values(event).executorId)}>
        <SelectField label="Исполнитель" name="executorId" required paginated
          options={others.map(member => ({ value: member.id, label: member.fullName }))} />
        <button disabled={busy}>Назначить</button>
      </form> : <p className="muted">Других сотрудников с правом рассмотрения пока нет.</p>
    }}</Resource>
  </section>
}

function IssueDecision({ api, path, type, initial, busy, submit }) {
  const [result, setResult] = useState(String(initial?.type || 1))
  const [approver, setApprover] = useState(initial?.approver?.id || '')
  const load = useCallback(signal => api(path + '/approvers', { signal }), [api, path])
  const candidates = useResource(load)
  const available = candidates.data?.some(candidate => candidate.id === approver)
  return <section className="panel section">
    <h2>Проект решения</h2>
    <form className="stack" onSubmit={event => {
      const { comment, changeDescription } = values(event)
      if (!available) return
      submit({ type: Number(result), approverId: approver, comment: comment.trim(),
        ...(changeDescription && { changeDescription: changeDescription.trim() }) })
    }}>
      <SelectField label="Предлагаемое решение" value={result} onChange={setResult} required
        options={[{ value: '1', label: 'Одобрить' }, { value: '2', label: 'Отказать' }]} />
      <Field label="Комментарий"><textarea name="comment" defaultValue={initial?.comment || ''} maxLength={2048} /></Field>
      {type === 2 && result === '1' && <Field label="Описание изменений">
        <textarea name="changeDescription" defaultValue={initial?.changeDescription || ''} maxLength={2048} />
      </Field>}
      <Resource value={candidates}>{people => people.length
        ? <SelectField label="Согласующий" value={available ? approver : ''} onChange={setApprover} required paginated
          placeholder="Выберите сотрудника"
          options={people.map(person => ({ value: person.id, label: person.fullName }))} />
        : <p className="muted">Нет сотрудников с правом согласования этой услуги.</p>}</Resource>
      <button disabled={busy || !available}>Передать на согласование</button>
    </form>
  </section>
}

function ReviewDecision({ busy, revision, submit }) {
  const [returning, setReturning] = useState(false)
  return <section className="panel section stack">
    <h2>Согласование решения</h2>
    {!returning ? <div className="actions">
      <button disabled={busy} onClick={() => submit('/approve', { revision })}>Согласовать решение</button>
      <button className="secondary" disabled={busy} onClick={() => setReturning(true)}>Вернуть на доработку</button>
    </div> : <form className="stack" onSubmit={event => submit('/return', { revision, reason: values(event).reason.trim() })}>
      <Field label="Причина возврата" validate={value => value.trim() ? '' : 'Укажите причину возврата.'}>
        <textarea name="reason" required maxLength={2048} />
      </Field>
      <div className="actions">
        <button disabled={busy}>Отправить на доработку</button>
        <button type="button" className="secondary" onClick={() => setReturning(false)}>Отмена</button>
      </div>
    </form>}
  </section>
}

export function Snapshot({ data, kinds }) {
  return <div>{data.name && <p>Перевозчик: <strong>{data.name}</strong></p>}<p>Вид транспорта: <strong>{kinds.find(kind => kind.id === data.transportKindId)?.name || '—'}</strong></p>
    <h3>Лицензии</h3>
    {!data.licenses?.length ? <p className="muted">Лицензий нет.</p> :
      <PagedItems items={data.licenses} label="Лицензии">{items => <ul className="license-list">{items.map(license =>
      <li key={license.id || license.licenseNumber}><strong>{license.licenseNumber}</strong> · {license.issuingAuthority}
        <br /><span className="muted">{license.issuedAt} — {license.expiresAt}</span></li>)}</ul>}</PagedItems>}
  </div>
}

export function CertificateDirectory({ api, kinds }) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [resetKey, setResetKey] = useState(0)
  const load = useCallback((signal, offset, limit) => api('/registration-certificates' + query({
    search, transportKindId: kind, status, offset, limit,
  }), { signal }), [api, search, kind, status])
  const certificates = useRemotePage(load)
  const resetPage = () => certificates.pagination.setPage(0)
  return <>
    <PageTitle title="Регистрационные удостоверения" />
    <FilterPanel><div className="panel certificate-filters" role="group" aria-label="Фильтры удостоверений">
      <div className="certificate-filter-fields" key={resetKey}>
        <Field label="Поиск удостоверения"><input maxLength={255} value={search}
          placeholder="Номер РУ, перевозчик, организация или ИНН"
          onChange={event => { setSearch(event.target.value); resetPage() }} /></Field>
        <SelectField label="Вид транспорта" placeholder="Все" value={kind} options={kindOptions(kinds)} paginated
          onChange={value => { setKind(value); resetPage() }} />
        <SelectField label="Статус удостоверения" placeholder="Все" value={status}
          options={statusOptions({ 1: 'Действует', 2: 'Аннулировано' })}
          onChange={value => { setStatus(value); resetPage() }} />
      </div>
      <button className="secondary" type="button" onClick={() => {
        setSearch('')
        setKind('')
        setStatus('')
        resetPage()
        setResetKey(key => key + 1)
      }}>Сбросить фильтры</button>
    </div></FilterPanel>
    <PagedResource {...certificates} label="Регистрационные удостоверения">{items => <>
      {!items.length && <Empty>Удостоверения не найдены.</Empty>}
      <div className="results">{items.map(item => <article className="panel org-card" key={item.id}>
        <div><h3 className="registration-number">{item.certificateNumber}</h3>
          <p>{item.transporterName} · {kinds.find(kind => kind.id === item.transportKindId)?.name}</p>
          <p className="muted">{item.organizationName} · ИНН {item.organizationInn}</p></div>
        <div className="actions">
          <Badge tone={item.status === 1 ? 'green' : ''}>{item.status === 1 ? 'Действует' : 'Аннулировано'}</Badge>
          <a className="button secondary" href={`#/certificates/${item.transporterId}`}>Открыть удостоверение</a>
        </div>
      </article>)}</div>
    </>}</PagedResource>
  </>
}

export function Certificate({ api, id, kinds }) {
  const [selected, setSelected] = useState(null)
  const load = useCallback(async signal => {
    const certificate = await api(`/transporters/${id}/registration-certificate`, { signal })
    const versions = await listAll(api, `/registration-certificates/${certificate.id}/versions`, {}, signal)
    return { certificate, versions }
  }, [api, id])
  const result = useResource(load)
  return <>
    <a className="back" href="#/certificates">← К удостоверениям</a>
    <Resource value={result}>{({ certificate, versions }) => {
      const current = selected ?? certificate.currentVersionId ?? versions[0]?.id ?? ''
      const version = versions.find(item => item.id === current)
      return <>
        <PageTitle title={`Удостоверение № ${version?.certificateNumber || certificate.certificateNumber}`} />
        <div className="panel stack">
          <SelectField label="Версия удостоверения" value={current} onChange={setSelected} paginated
            options={versions.map(item => ({ value: item.id, label: `Версия ${item.versionNumber} · ${dateTime(item.createdAt)}` }))} />
          <CertificateVersion api={api} carrier={id} version={version} status={version?.status} kinds={kinds} />
        </div>
      </>
    }}</Resource>
  </>
}

function CertificateVersion({ api, carrier, version, status, kinds }) {
  const id = version?.transporterVersionId
  const load = useCallback(signal => id ? api(`/transporters/${carrier}/versions/${id}`, { signal }) : Promise.resolve(null), [api, carrier, id])
  const snapshot = useResource(load)
  return version && <>
    <div><Badge tone={status === 1 ? 'green' : ''}>{versionLabels[status] || 'Версия'}</Badge>
      <p>Версия от {dateTime(version.createdAt)}</p>
      {version.changeDescription && <p>{version.changeDescription}</p>}</div>
    <Resource value={snapshot}>{data => <Snapshot data={data} kinds={kinds} />}</Resource>
  </>
}
