import { useCallback, useState } from 'react'
import { dateTime, listAll, post, query } from '../api'
import { Badge, Empty, Field, FilterPanel, PageTitle, Pager, Resource, SearchPicker, Status } from '../ui'
import { useAction, useResource } from '../hooks'
import { values } from '../api'
import { hasOrganizationPermission, requestTypes, submissionPermission } from '../permissions'

const statuses = { 0: 'Черновик', 1: 'Подано', 2: 'На рассмотрении', 3: 'Одобрено', 4: 'Отклонено',
  5: 'Отозвано', 6: 'На согласовании', 7: 'На доработке' }

const prefixes = { 1: 'registration', 2: 'amendment', 3: 'carrier-cancellation', 4: 'admin-cancellation' }
const permissionsFor = type => `transporter.${prefixes[type]}.`
const size = 15
const openRequest = item => [1, 2, 6, 7].includes(item.status)
const decisionVisible = (status, pending) => !pending && [2, 3, 4, 6, 7].includes(status)
const versionLabels = { 1: 'Текущая версия', 2: 'Архивная версия', 3: 'Аннулированная версия' }
const badgeTone = status => status === 3 ? 'green' : [1, 2, 6, 7].includes(status) ? 'amber' : ''

export function RegistrationQueue({ api, session }) {
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [offset, setOffset] = useState(0)
  const load = useCallback(signal => api('/registration-requests' + query({ status, type: type === 'cancel' ? undefined : type, cancellationsOnly: type === 'cancel' || undefined, offset, limit: size }), { signal }), [api, status, type, offset])
  const requests = useResource(load, { poll: 4000 })
  return <section className="section">
    <h2>Заявления перевозчиков</h2>
    <FilterPanel><div className="filter-row"><Field label="Статус заявления">
      <select value={status} onChange={event => { setStatus(event.target.value); setOffset(0) }}>
        <option value="">Все</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </Field>
      <Field label="Вид заявления"><select value={type} onChange={event => { setType(event.target.value); setOffset(0) }}>
        <option value="">Все</option><option value="1">{requestTypes[1]}</option><option value="2">{requestTypes[2]}</option>
        <option value="cancel">Отмена регистрации</option>
      </select></Field>
    </div></FilterPanel>
    <Resource value={requests}>{data => <>
      {!data.length && <Empty>Заявлений пока нет.</Empty>}
      <div className="results">{data.map(item => <article key={item.id} className="panel org-card">
        <div><h3>{requestTypes[item.type]}</h3><p className="muted">
          {session.organizations.find(org => org.id === item.organizationId)?.name || (item.applicantContactId === session.account.id ? 'Моё заявление' : '')}
          {' '}{dateTime(item.createdAt)}</p></div>
        <div className="actions"><Badge tone={badgeTone(item.status)}>{statuses[item.status]}</Badge>
          <a className="button secondary" href={`#/registration-requests/${item.id}`}>Открыть заявление</a></div>
      </article>)}</div>
      <Pager offset={offset} size={size} count={data.length} onChange={setOffset} />
    </>}</Resource>
  </section>
}

function OrganizationLookup({ api, ids, admin, onSelect, required }) {
  const [text, setText] = useState('')
  const load = useCallback(signal => admin
    ? api('/transporter-organizations' + query({ search: text, limit: 30 }), { signal })
    : ids ? Promise.all(ids.split(',').map(id => api(`/transporter-organizations/${id}`, { signal }))) : Promise.resolve([]),
  [api, admin, ids, text])
  const result = useResource(load)
  return <>
    <SearchPicker label="Организация" options={(result.data || []).map(org => ({
      value: org.id, label: `${org.name} · ИНН ${org.inn}`,
    }))} text={text} onText={setText} onSelect={onSelect} loading={result.loading} required={required} />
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
    }))} text={text} onText={setText} onSelect={onSelect} required loading={result.loading} />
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
    <Field label="Вид транспорта"><select required name="transportKindId" defaultValue={initial?.transportKindId || ''}>
      <option value="" disabled>Выберите вид транспорта</option>
      {kinds.map(kind => <option value={kind.id} key={kind.id}>{kind.name}</option>)}
    </select></Field>
    <div className="split"><h2>Лицензии</h2><button type="button" className="secondary" disabled={licenses.length >= 100}
      onClick={() => { setLicenses(items => [...items, { key: nextKey }]); setNextKey(nextKey + 1) }}>Добавить лицензию</button></div>
    {licenses.map((license, index) => <fieldset key={license.key} className="stack">
      <legend>Лицензия {index + 1}</legend>
      <Field label="Номер лицензии"><input name={`number-${license.key}`} required maxLength={100}
        defaultValue={license.licenseNumber} pattern=".*\S.*" title="Введите номер лицензии." /></Field>
      <Field label="Дата выдачи"><input name={`issued-${license.key}`} type="date" required defaultValue={license.issuedAt} /></Field>
      <Field label="Действует до"><input name={`expires-${license.key}`} type="date" required defaultValue={license.expiresAt} /></Field>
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
  const organizationId = item.organizationId
  const loadOrganization = useCallback(signal => api(`/transporter-organizations/${organizationId}`, { signal }), [api, organizationId])
  const organization = useResource(loadOrganization)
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

  return <>
    <PageTitle title={requestTypes[item.type]}>{organization.data?.name || 'Заявление перевозчика'} · {dateTime(item.createdAt)}</PageTitle>
    <section className="panel stack">
      <div className="actions"><Badge tone={badgeTone(item.status)}>{statuses[item.status]}</Badge>
        {item.executorId === session.account.id && <span className="muted">Вы исполнитель</span>}</div>
      {item.proposedData && <Snapshot data={item.proposedData} kinds={kinds} />}
      {item.transporterId && <a href={`#/certificates/${item.transporterId}`}>Удостоверение и история перевозчика</a>}
      {canShowDecision && <Resource value={decisionResource}>{current => <div><h2>Решение · редакция {current.revision}</h2>
        <p>{current.type === 1 ? 'Одобрить' : 'Отказать'}</p>
        {current.comment && <p>Комментарий: {current.comment}</p>}
        {current.changeDescription && <p>Изменения: {current.changeDescription}</p>}
        {current.returnReason && <p>Причина возврата: {current.returnReason}</p>}
      </div>}</Resource>}
      {pending && <Status notice="Действие принято. Статус обновится после обработки." />}
      {!pending && <div className="actions">
        {own && item.status === 0 && <button disabled={action.busy} onClick={() => operate('/submit', undefined, false)}>Подать заявление</button>}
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
      <IssueDecision key={decision?.revision || 0} type={item.type} initial={decision} busy={action.busy} submit={form => operate('/decision', form)} />}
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
        <Field label="Исполнитель"><select name="executorId" required defaultValue="">
          <option value="" disabled>Выберите сотрудника</option>
          {others.map(member => <option key={member.id} value={member.id}>{member.fullName}</option>)}
        </select></Field><button disabled={busy}>Назначить</button>
      </form> : <p className="muted">Других сотрудников с правом рассмотрения пока нет.</p>
    }}</Resource>
  </section>
}

function IssueDecision({ type, initial, busy, submit }) {
  const [result, setResult] = useState(String(initial?.type || 1))
  return <section className="panel section">
    <h2>Проект решения</h2>
    <form className="stack" onSubmit={event => {
      const { comment, changeDescription } = values(event)
      submit({ type: Number(result), comment: comment.trim(), ...(changeDescription && { changeDescription: changeDescription.trim() }) })
    }}>
      <Field label="Предлагаемое решение"><select value={result} onChange={event => setResult(event.target.value)}>
        <option value="1">Одобрить</option><option value="2">Отказать</option>
      </select></Field>
      <Field label="Комментарий"><textarea name="comment" defaultValue={initial?.comment || ''} maxLength={2048} /></Field>
      {type === 2 && result === '1' && <Field label="Описание изменений">
        <textarea name="changeDescription" defaultValue={initial?.changeDescription || ''} maxLength={2048} />
      </Field>}
      <button disabled={busy}>Передать на согласование</button>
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
      <Field label="Причина возврата"><textarea name="reason" required maxLength={2048} /></Field>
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
    {!data.licenses?.length ? <p className="muted">Лицензий нет.</p> : <ul className="license-list">{data.licenses.map(license =>
      <li key={license.id || license.licenseNumber}><strong>{license.licenseNumber}</strong> · {license.issuingAuthority}
        <br /><span className="muted">{license.issuedAt} — {license.expiresAt}</span></li>)}</ul>}
  </div>
}

export function Certificate({ api, id, kinds }) {
  const [selected, setSelected] = useState('')
  const load = useCallback(async signal => {
    const certificate = await api(`/transporters/${id}/registration-certificate`, { signal })
    const versions = await listAll(api, `/registration-certificates/${certificate.id}/versions`, {}, signal)
    return { certificate, versions }
  }, [api, id])
  const result = useResource(load)
  return <>
    <a className="back" href="#/carrier">← К кабинету перевозчика</a>
    <Resource value={result}>{({ certificate, versions }) => <>
      <PageTitle title={`Удостоверение № ${certificate.certificateNumber}`}>История версий перевозчика и лицензий.</PageTitle>
      <div className="panel stack"><div className="actions"><Badge tone={certificate.status === 1 ? 'green' : ''}>
        {certificate.status === 1 ? 'Действует' : 'Аннулировано'}</Badge><span>Оформлено {dateTime(certificate.createdAt)}</span></div>
        {!!versions.length && <Field label="Версия удостоверения"><select value={selected || certificate.currentVersionId || versions[0].id}
          onChange={event => setSelected(event.target.value)}>
          {versions.map(version => <option key={version.id} value={version.id}>Версия {version.versionNumber} · {dateTime(version.createdAt)}</option>)}
        </select></Field>}
        <CertificateVersion api={api} carrier={id} version={versions.find(version =>
          version.id === (selected || certificate.currentVersionId)) || versions[0]} kinds={kinds} />
      </div>
    </>}</Resource>
  </>
}

function CertificateVersion({ api, carrier, version, kinds }) {
  const id = version?.transporterVersionId
  const load = useCallback(signal => id ? api(`/transporters/${carrier}/versions/${id}`, { signal }) : Promise.resolve(null), [api, carrier, id])
  const snapshot = useResource(load)
  return version && <>
    <div><Badge tone={version.status === 1 ? 'green' : ''}>{versionLabels[version.status] || 'Версия'}</Badge>
      <p>№ {version.certificateNumber}</p>
      {version.changeDescription && <p>{version.changeDescription}</p>}</div>
    <Resource value={snapshot}>{data => <Snapshot data={data} kinds={kinds} />}</Resource>
  </>
}
