import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import { maxPageSize, pageSizes, usePagination } from './hooks'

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

export function Field({ label, children, validSelection, validate, errorMessage }) {
  const id = useId()
  const [error, setError] = useState('')
  const message = errorMessage || (validSelection ? '' : error)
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
  placeholder, selectedLabel, inputMode, onCommit, errorMessage, filterOptions = true, dropdownToggle = false }) {
  const id = useId()
  const input = useRef(null)
  const [hasFocus, setHasFocus] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [selected, setSelected] = useState(null)
  const confirmed = selectedLabel !== undefined ? selectedLabel === text && Boolean(text) : selected === text
  const filter = confirmed || !filterOptions ? '' : text.trim().toLocaleLowerCase('ru')
  const filtered = filter ? options.filter(option => option.label.toLocaleLowerCase('ru').includes(filter)) : options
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
  }

  function clear() {
    setSelected(null)
    onText('')
    onSelect?.('')
    setCursor(-1)
    input.current.focus()
    setHasFocus(true)
  }

  function close() {
    setHasFocus(false)
    setCursor(-1)
  }

  function toggleDropdown() {
    input.current.focus()
    if (open) close()
    else setHasFocus(true)
  }

  return <div className={`picker${dropdownToggle ? ' picker-with-toggle' : text ? ' has-value' : ''}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }} onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <Field label={label} validSelection={confirmed} errorMessage={errorMessage}>
      <input ref={input} role="combobox" aria-controls={id} aria-expanded={open}
        aria-activedescendant={open && filtered[cursor] ? id + '-' + cursor : undefined}
        value={text} placeholder={placeholder} autoComplete="off" maxLength={255} required={required} inputMode={inputMode}
        onFocus={() => setHasFocus(true)} onClick={() => setHasFocus(true)}
        onBlur={() => onCommit?.(text)}
        onChange={event => {
          setSelected(null)
          onSelect?.('')
          onText(event.target.value)
          setHasFocus(true)
          setCursor(-1)
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setHasFocus(true)
            const inc = event.key === 'ArrowDown' ? 1 : -1
            setCursor(Math.max(-1, Math.min(cursor + inc, filtered.length - 1)))
          }
          if (event.key === 'Enter' && open && filtered[cursor]) {
            event.preventDefault()
            choose(filtered[cursor])
          } else if (event.key === 'Enter' && onCommit) {
            event.preventDefault()
            if (onCommit(text)) close()
          }
        }} />
    </Field>
    {dropdownToggle ? <button className="picker-toggle" type="button" aria-label={`Варианты: ${label}`}
      aria-controls={id} aria-expanded={open}
      onPointerDown={event => event.preventDefault()} onClick={toggleDropdown}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button> : text && <button className="picker-clear" type="button" aria-label={`Очистить: ${label}`}
      onPointerDown={event => event.preventDefault()} onClick={clear}>×</button>}
    {open && <div className="picker-popup">
      <ul role="listbox" id={id} aria-label={label}>{filtered.map((option, index) =>
        <li key={option.value} id={id + '-' + index} role="option" aria-selected={cursor === index}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>
      )}</ul>
      {!filtered.length && <p role="status">{loading ? 'Загрузка…' : empty}</p>}
    </div>}
  </div>
}

/** Поиск по вариантам с отдельным значением для отправки формы. */
export function SelectField({ label, options, value, defaultValue = '', onChange, name, required, placeholder, empty }) {
  const [uncontrolled, setUncontrolled] = useState(defaultValue)
  const [query, setQuery] = useState('')
  const selected = value ?? uncontrolled
  const selectedLabel = options.find(option => option.value === selected)?.label || ''
  return <>
    <SearchPicker label={label} options={options} selectedLabel={selectedLabel} text={selectedLabel || query}
      required={required} placeholder={placeholder} empty={empty} onText={setQuery}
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

function PageSizeInput({ size, changeSize }) {
  const [value, setValue] = useState(String(size))
  const [error, setError] = useState(false)
  useEffect(() => {
    setValue(String(size))
    setError(false)
  }, [size])

  function apply(text) {
    const trimmed = text.trim()
    const next = Number(trimmed)
    if (!/^\d+$/.test(trimmed) || next < 1 || next > maxPageSize) {
      setError(true)
      return false
    }
    setValue(String(next))
    setError(false)
    if (next !== size) changeSize(next)
    return true
  }

  return <div className="pager-size-field">
    <SearchPicker label="На странице" text={value} inputMode="numeric" filterOptions={false} dropdownToggle
      options={pageSizes.map(option => ({ value: String(option), label: String(option) }))}
      onText={text => { setValue(text); setError(false) }}
      onSelect={option => { if (option) apply(option) }} onCommit={apply}
      errorMessage={error ? `Введите целое число от 1 до ${maxPageSize}.` : ''} />
  </div>
}

function Pager({ page, size, hasNext, setPage, changeSize, label, position, loading = false }) {
  return <nav className={`pager pager-${position}`} aria-label={`Страницы: ${label} (${position === 'top' ? 'сверху' : 'снизу'})`}>
    <PageSizeInput size={size} changeSize={changeSize} />
    <div className="pager-controls">
      <button type="button" className="secondary" disabled={!page || loading} onClick={() => setPage(page - 1)}>Назад</button>
      <span aria-live="polite">Страница {page + 1}</span>
      <button type="button" className="secondary" disabled={!hasNext || loading} onClick={() => setPage(page + 1)}>Далее</button>
    </div>
  </nav>
}

function PagedList({ pagination, label, loading, hasItems, children }) {
  const controls = { ...pagination, label, loading }
  return <>
    <Pager {...controls} position="top" />
    {children}
    {hasItems && <Pager {...controls} position="bottom" />}
  </>
}

export function PagedResource({ resource, pagination, label, children }) {
  return <PagedList pagination={{ ...pagination, hasNext: resource.data?.hasNext }} label={label} loading={resource.loading}
    hasItems={Boolean(resource.data?.items.length)}>
    <Resource value={resource}>{({ items, details }) => children(items, details)}</Resource>
  </PagedList>
}

export function PagedItems({ items, label, children }) {
  const pagination = usePagination(items.length)
  const { offset, size } = pagination
  const pageItems = items.slice(offset, offset + size)
  return <PagedList pagination={pagination} label={label} hasItems={pageItems.length > 0}>
    {children(pageItems)}
  </PagedList>
}
