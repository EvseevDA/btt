import { useCallback, useEffect, useRef, useState } from 'react'

export const pageSizes = [10, 20, 50]
export const maxPageSize = 100

export function usePagination(total) {
  const [size, setSize] = useState(pageSizes[0])
  const [page, setPage] = useState(0)
  const lastPage = total == null ? page : Math.max(0, Math.ceil(total / size) - 1)
  const currentPage = Math.min(page, lastPage)

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage)
  }, [page, currentPage])

  return {
    page: currentPage, size, offset: currentPage * size, setPage,
    hasNext: currentPage < lastPage,
    changeSize(nextSize) {
      setSize(nextSize)
      setPage(0)
    },
  }
}

export function useRemotePage(load, { poll, enrich } = {}) {
  const pagination = usePagination()
  const { offset, size, page, setPage } = pagination
  const loadPage = useCallback(async signal => {
    const records = await load(signal, offset, Math.min(size + 1, maxPageSize))
    const items = records.slice(0, size)
    // At the API limit, check for the next row with a separate request.
    const hasNext = records.length > size || (size === maxPageSize && records.length === size
      && (await load(signal, offset + size, 1)).length > 0)
    const details = enrich ? await enrich(items, signal) : undefined
    return { items, details, offset, hasNext }
  }, [load, enrich, offset, size])
  const resource = useResource(loadPage, { poll })

  useEffect(() => {
    // Удаление записи или изменение статусов может опустошить последнюю страницу.
    if (page > 0 && resource.data?.offset === offset && !resource.data.items.length) {
      setPage(page - 1)
    }
  }, [resource.data, offset, page, setPage])

  return { resource, pagination }
}

export function useResource(loader, { poll = 0, shouldPoll } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer
    let inFlight = false
    let keepPolling = true
    setState({ data: null, error: null, loading: true })
    async function load() {
      if (inFlight || controller.signal.aborted) return
      inFlight = true
      clearTimeout(timer)
      try {
        const data = await loader(controller.signal)
        keepPolling = !shouldPoll || shouldPoll(data)
        if (!controller.signal.aborted) setState({ data, error: null, loading: false })
      } catch (error) {
        if (!controller.signal.aborted) setState(current => ({ ...current, error, loading: false }))
      } finally {
        inFlight = false
        if (poll && keepPolling && !controller.signal.aborted) timer = setTimeout(load, poll)
      }
    }
    const onVisibilityChange = () => { if (!document.hidden) load() }
    if (poll) document.addEventListener('visibilitychange', onVisibilityChange)
    load()
    return () => {
      if (poll) document.removeEventListener('visibilitychange', onVisibilityChange)
      controller.abort()
      clearTimeout(timer)
    }
  }, [loader, revision, poll, shouldPoll])
  return { ...state, reload }
}

export function useAction() {
  const [state, setState] = useState({ busy: false, error: null, notice: '' })
  const running = useRef(false)
  const run = async (operation, notice = '') => {
    if (running.current) return null
    running.current = true
    setState({ busy: true, error: null, notice: '' })
    try {
      const result = await operation()
      setState({ busy: false, error: null, notice })
      return result
    } catch (error) {
      setState({ busy: false, error, notice: '' })
      return null
    } finally {
      running.current = false
    }
  }
  return { ...state, run }
}
