import { useState } from 'react'
import { post, values } from '../api'
import { Empty, Field, PageTitle, Status } from '../ui'
import { useAction } from '../hooks'

export function OrganizationFields() {
  return <div className="fields">
    <Field label="Наименование организации"><input name="name" required maxLength={255}
      pattern=".*\S.*" title="Введите наименование организации." /></Field>
    <Field label="ИНН"><input name="inn" required pattern="[0-9]{10}" title="ИНН должен состоять из 10 цифр." inputMode="numeric" maxLength={10} /></Field>
    <Field label="ОГРН"><input name="ogrn" required pattern="[0-9]{13}" title="ОГРН должен состоять из 13 цифр." inputMode="numeric" maxLength={13} /></Field>
    <Field label="Юридический адрес"><input name="legalAddress" required maxLength={2048}
      pattern=".*\S.*" title="Введите юридический адрес." /></Field>
    <Field label="Подтверждение полномочий" validate={value => value.trim() ? '' : 'Опишите, чем подтверждены полномочия.'}>
      <textarea name="authorityEvidence" required maxLength={4096} />
    </Field>
  </div>
}

export function Login({ login, message }) {
  const action = useAction()
  return <section className="auth panel">
    <PageTitle title="Вход" />
    <Status notice={message} error={action.error} />
    <form className="stack" onSubmit={event => {
      const { username, password } = values(event)
      action.run(async () => { await login(username, password); location.hash = '#/trips' })
    }}>
      <Field label="Логин"><input name="username" autoComplete="username" required maxLength={100} /></Field>
      <Field label="Пароль"><input name="password" type="password" autoComplete="current-password" required maxLength={64} /></Field>
      <button disabled={action.busy}>Войти</button>
    </form>
    <p>Впервые здесь? <a href="#/signup">Создать аккаунт</a></p>
  </section>
}

export function AccountFields({ initial = {} }) {
  return <div className="fields">
    <Field label="Имя и фамилия"><input name="fullName" required pattern=".*\S.*" title="Введите имя и фамилию." defaultValue={initial.fullName} autoComplete="name" maxLength={255} /></Field>
    <Field label="Электронная почта"><input name="email" type="email" required defaultValue={initial.email} autoComplete="email" maxLength={255} /></Field>
    <Field label="Логин"><input name="username" required pattern=".*\S.*" title="Введите логин." defaultValue={initial.username} autoComplete="username" maxLength={100} /></Field>
    <Field label="Пароль" validate={value => new TextEncoder().encode(value).length > 72
      ? 'Пароль слишком длинный. Сократите его или используйте символы латиницы.' : ''}>
      <input name="password" type="password" required minLength={12} maxLength={64}
        defaultValue={initial.password} autoComplete="new-password" onInput={event => {
          const input = event.currentTarget
          input.setCustomValidity(new TextEncoder().encode(input.value).length > 72
            ? 'Пароль слишком длинный. Сократите его или используйте символы латиницы.' : '')
        }} />
    </Field>
  </div>
}

export function Signup({ publicApi, login, signedIn, representative }) {
  const [account, setAccount] = useState(null)
  const [organizationStep, setOrganizationStep] = useState(false)
  const action = useAction()
  if (signedIn && !action.busy) return <Empty>Вы уже вошли. <a href="#/trips">К рейсам</a></Empty>

  async function submit(event) {
    const data = values(event)
    if (representative && !organizationStep) {
      setAccount(data)
      setOrganizationStep(true)
      return
    }
    await action.run(async () => {
      const credentials = representative ? account : data
      const request = representative
        ? await post(publicApi, '/representative-registrations', { account: credentials, organization: data })
        : await post(publicApi, '/users', { ...credentials, accountType: 'PASSENGER' })
      try {
        await login(credentials.username, credentials.password)
      } catch {
        location.hash = '#/login'
        return
      }
      location.hash = representative ? `#/organization-requests/${request.id}` : '#/trips'
    })
  }
  return <section className="auth panel">
    <PageTitle title={representative ? 'Регистрация представителя' : 'Регистрация пассажира'} />
    <nav className="switches" aria-label="Регистрация">
      <a className="button secondary" href="#/signup" aria-current={representative ? undefined : 'page'}>Пассажир</a>
      <a className="button secondary" href="#/signup/representative" aria-current={representative ? 'page' : undefined}>Представитель организации</a>
    </nav>
    {representative && <h2>{organizationStep ? 'Данные организации' : 'Данные представителя'}</h2>}
    <form className="stack" key={String(organizationStep)} onSubmit={submit}>
      {organizationStep ? <OrganizationFields /> : <AccountFields initial={account || {}} />}
      <Status error={action.error} />
      <div className="actions">
        {organizationStep && <button className="secondary" type="button" disabled={action.busy} onClick={() => setOrganizationStep(false)}>Назад</button>}
        <button className={organizationStep ? 'request-action' : undefined} disabled={action.busy}>
          {representative ? (organizationStep ? 'Подать заявку' : 'Далее') : 'Создать аккаунт'}
        </button>
      </div>
    </form>
    <p>Сотрудники входят по данным, полученным от организации. <a href="#/login">Войти</a></p>
  </section>
}
