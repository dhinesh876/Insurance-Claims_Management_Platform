import { useEffect, useState } from 'react'
import { api } from '../lib/api'

/** Load a resource and ignore responses from outdated routes or unmounted pages. */
export function useApi<T>(route: string) {
  const [state, setState] = useState<{ route: string; data?: T; error?: string }>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let current = true
    api<T>(route).then(data => { if (current) setState({ route, data }) }, error => {
      if (current) setState({ route, error: error instanceof Error ? error.message : 'Request failed.' })
    })
    return () => { current = false }
  }, [route, version])
  return { data: state?.route === route ? state.data : undefined, error: state?.route === route ? state.error : undefined, refresh: () => setVersion(value => value + 1) }
}
