import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import { pageSizes, usePagination } from './hooks'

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

export function Field({ label, children, validSelection, validate }) {
  const id = useId()
  const [error, setError] = useState('')
  const message = validSelection ? '' : error
  const fieldMessage = input => validationMessage(input) || validate?.(input.value, input) || ''
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {cloneElement(children, {
      id,
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? id + '-error' : undefined,
      onInvalid: event => {
        setError(fieldMessage(event.currentTarget))
        children.props.onInvalid?.(event)
      },
      onBlur: event => {
        children.props.onBlur?.(event)
        setError(fieldMessage(event.currentTarget))
      },
      onInput: event => {
        children.props.onInput?.(event)
        if (error) setError(fieldMessage(event.currentTarget))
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
    <button key={id} type="button" className="menu-tab"
      aria-pressed={id === active} onClick={() => onChange(id)}>{name}</button>)}</div>
}

export function SearchPicker({ label, options, text, onText, onSelect, required = false, loading = false, empty = 'Ничего не найдено.',
  placeholder, selectedLabel, paginated = false }) {
  const id = useId()
  const input = useRef(null)
  const [hasFocus, setHasFocus] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [selected, setSelected] = useState(null)
  const confirmed = selectedLabel !== undefined ? selectedLabel === text && Boolean(text) : selected === text
  const filter = confirmed ? '' : text.trim().toLocaleLowerCase('ru')
  const filtered = options.filter(option => option.label.toLocaleLowerCase('ru').includes(filter))
  const pagination = usePagination(filtered.length)
  const visible = paginated ? filtered.slice(pagination.offset, pagination.offset + pagination.size) : filtered
  const open = hasFocus
  useEffect(() => {
    input.current?.setCustomValidity(required && text && !confirmed ? 'Выберите значение из списка.' : '')
  }, [required, confirmed, text])

  function choose(option) {
    input.current.focus()
    setSelected(option.label)
    input.current.setCustomValidity('')
    onText(option.label)
    onSelect?.(option.value)
    setHasFocus(false)
    setCursor(-1)
    pagination.setPage(0)
  }

  function clear() {
    setSelected(null)
    onText('')
    onSelect?.('')
    setCursor(-1)
    pagination.setPage(0)
    input.current.focus()
    setHasFocus(true)
  }

  function close() {
    setHasFocus(false)
    setCursor(-1)
  }

  return <div className={`picker${text ? ' has-value' : ''}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }} onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <Field label={label} validSelection={confirmed}>
      <input ref={input} role="combobox" aria-controls={id} aria-expanded={open}
        aria-activedescendant={open && visible[cursor] ? id + '-' + cursor : undefined}
        value={text} placeholder={placeholder} autoComplete="off" maxLength={255} required={required}
        onFocus={() => setHasFocus(true)} onClick={() => setHasFocus(true)}
        onChange={event => {
          setSelected(null)
          onSelect?.('')
          onText(event.target.value)
          setHasFocus(true)
          setCursor(-1)
          pagination.setPage(0)
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setHasFocus(true)
            const inc = event.key === 'ArrowDown' ? 1 : -1
            setCursor(Math.max(-1, Math.min(cursor + inc, visible.length - 1)))
          }
          if (event.key === 'Enter' && open && visible[cursor]) {
            event.preventDefault()
            choose(visible[cursor])
          }
        }} />
    </Field>
    {text && <button className="picker-clear" type="button" aria-label={`Очистить: ${label}`}
      onPointerDown={event => event.preventDefault()} onClick={clear}>×</button>}
    {open && <div className="picker-popup">
      <ul role="listbox" id={id} aria-label={label}>{visible.map((option, index) =>
        <li key={option.value} id={id + '-' + index} role="option" aria-selected={cursor === index}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>
      )}</ul>
      {!filtered.length && <p role="status">{loading ? 'Загрузка…' : empty}</p>}
      {paginated && filtered.length > 0 && <Pager {...pagination} label={label}
        setPage={page => { pagination.setPage(page); setCursor(-1); input.current.focus() }}
        changeSize={size => { pagination.changeSize(size); setCursor(-1); input.current.focus() }} />}
    </div>}
  </div>
}

/** Поиск по вариантам с отдельным значением для отправки формы. */
export function SelectField({ label, options, value, defaultValue = '', onChange, name, required, placeholder, empty, paginated }) {
  const [uncontrolled, setUncontrolled] = useState(defaultValue)
  const [query, setQuery] = useState('')
  const selected = value ?? uncontrolled
  const selectedLabel = options.find(option => option.value === selected)?.label || ''
  return <>
    <SearchPicker label={label} options={options} selectedLabel={selectedLabel} text={selectedLabel || query}
      required={required} placeholder={placeholder} empty={empty} onText={setQuery} paginated={paginated}
      onSelect={next => {
        if (value === undefined) setUncontrolled(next)
        onChange?.(next)
      }} />
    {name && <input type="hidden" name={name} value={selected} />}
  </>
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

export function Pager({ page, size, hasNext, setPage, changeSize, label, loading = false }) {
  return <nav className="pager" aria-label={`Страницы: ${label}`}>
    <label className="pager-size">На странице
      <select value={size} onChange={event => changeSize(Number(event.target.value))}>
        {pageSizes.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
    <button type="button" className="secondary" disabled={!page || loading} onClick={() => setPage(page - 1)}>Назад</button>
    <span aria-live="polite">Страница {page + 1}</span>
    <button type="button" className="secondary" disabled={!hasNext || loading} onClick={() => setPage(page + 1)}>Далее</button>
  </nav>
}

export function PagedResource({ resource, pagination, label, children }) {
  return <>
    <Resource value={resource}>{({ items, details }) => children(items, details)}</Resource>
    <Pager {...pagination} label={label} hasNext={resource.data?.hasNext} loading={resource.loading} />
  </>
}

export function PagedItems({ items, label, children }) {
  const pagination = usePagination(items.length)
  const { offset, size } = pagination
  return <>
    {children(items.slice(offset, offset + size))}
    <Pager {...pagination} label={label} />
  </>
}
