import { cloneElement, useEffect, useId, useRef, useState } from 'react'

export function Status({ error, notice }) {
  return <>
    {error && <p className="message error" role="alert">{error.message || error}</p>}
    {notice && <p className="message notice" role="status">{notice}</p>}
  </>
}

export function Resource({ value, children }) {
  if (value.loading) return <p role="status" className="muted">Загрузка…</p>
  return <>
    {value.error && <div className="resource-error"><Status error={value.error} />
      <button type="button" className="secondary" onClick={value.reload}>Повторить</button></div>}
    {value.data != null && children(value.data)}
  </>
}

function validationMessage(input) {
  const { validity, minLength, maxLength, min, max } = input
  if (validity.customError) return input.validationMessage
  if (validity.valueMissing) return 'Заполните это поле.'
  if (validity.typeMismatch) return input.type === 'email' ? 'Введите адрес электронной почты.' : 'Проверьте формат значения.'
  if (validity.patternMismatch) return input.title || 'Проверьте формат значения.'
  if (validity.tooShort) return `Введите не менее ${minLength} символов.`
  if (validity.tooLong) return `Введите не более ${maxLength} символов.`
  if (validity.rangeUnderflow) return `Минимальное значение — ${min}.`
  if (validity.rangeOverflow) return `Максимальное значение — ${max}.`
  if (validity.stepMismatch) return input.type === 'number' ? 'Проверьте точность числа.' : 'Проверьте дату и время.'
  if (validity.badInput) return 'Проверьте введённое значение.'
  return ''
}

export function Field({ label, children, validSelection }) {
  const id = useId()
  const [error, setError] = useState('')
  const message = validSelection ? '' : error
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {cloneElement(children, {
      id,
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? id + '-error' : undefined,
      onInvalid: event => {
        setError(validationMessage(event.currentTarget))
        children.props.onInvalid?.(event)
      },
      onInput: event => {
        children.props.onInput?.(event)
        if (error) setError(validationMessage(event.currentTarget))
      },
    })}
    {message && <span className="field-error" id={id + '-error'} role="alert">{message}</span>}
  </div>
}

export function FilterPanel({ children }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className="filters">
    <button className="secondary filter-button" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M3 6h18M6 12h12m-9 6h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      Фильтры
    </button>
    <div id={id} hidden={!open}>{children}</div>
  </div>
}

export function Tabs({ active, items, onChange, label }) {
  return <div className="switches section-tabs" aria-label={label}>{items.map(([id, name]) =>
    <button key={id} type="button" className={id === active ? 'selected' : 'secondary'}
      aria-pressed={id === active} onClick={() => onChange(id)}>{name}</button>)}</div>
}

export function SearchPicker({ label, options, text, onText, onSelect, required = false, loading = false }) {
  const id = useId()
  const input = useRef(null)
  const [hasFocus, setHasFocus] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [selected, setSelected] = useState(null)
  const filtered = options.filter(option => option.label.toLocaleLowerCase('ru').includes(text.trim().toLocaleLowerCase('ru')))
  const open = hasFocus
  useEffect(() => {
    input.current?.setCustomValidity(required && selected !== text ? 'Выберите значение из списка.' : '')
  }, [required, selected, text])

  function choose(option) {
    setSelected(option.label)
    input.current.setCustomValidity('')
    onText(option.label)
    onSelect?.(option.value)
    setHasFocus(false)
    setCursor(-1)
  }

  return <div className="picker">
    <Field label={label} validSelection={selected != null && selected === text}>
      <input ref={input} role="combobox" aria-controls={id} aria-expanded={open}
        aria-activedescendant={open && cursor >= 0 ? id + '-' + cursor : undefined}
        value={text} autoComplete="off" maxLength={255} required={required}
        onFocus={() => setHasFocus(true)} onBlur={() => { setHasFocus(false); setCursor(-1) }}
        onChange={event => {
          setSelected(null)
          onText(event.target.value)
          onSelect?.('')
          setHasFocus(true)
          setCursor(-1)
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') { setHasFocus(false); setCursor(-1) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setHasFocus(true)
            const inc = event.key === 'ArrowDown' ? 1 : -1
            setCursor(Math.max(-1, Math.min(cursor + inc, filtered.length - 1)))
          }
          if (event.key === 'Enter' && open && filtered[cursor]) {
            event.preventDefault()
            choose(filtered[cursor])
          }
        }} />
    </Field>
    {open && <div className="picker-popup">
      <ul role="listbox" id={id} aria-label={label}>{filtered.map((option, index) =>
        <li key={option.value} id={id + '-' + index} role="option" aria-selected={cursor === index}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>
      )}</ul>
      {!filtered.length && <p role="status">{loading ? 'Загрузка…' : 'Ничего не найдено.'}</p>}
    </div>}
  </div>
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>
}

export function PageTitle({ title, children }) {
  return <header className="page-title"><h1>{title}</h1>{children && <p>{children}</p>}</header>
}

export function Badge({ children, tone = '' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Pager({ offset, size, count, onChange }) {
  if (!offset && count < size) return null
  return <nav className="pager" aria-label="Страницы">
    <button className="secondary" disabled={!offset} onClick={() => onChange(Math.max(0, offset - size))}>Назад</button>
    <span>Страница {Math.floor(offset / size) + 1}</span>
    <button className="secondary" disabled={count < size} onClick={() => onChange(offset + size)}>Далее</button>
  </nav>
}
