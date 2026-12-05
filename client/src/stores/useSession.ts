import { useEffect, useState } from 'react'
import { useApi } from '../hooks/useApi'
import type { Viewer } from '../types/api'

/** Own the application session state and react to a failed token refresh. */
export function useSession() {
  const session=useApi<Viewer>('/me')
  const [override,setOverride]=useState<Viewer|null|undefined>(undefined)
  useEffect(() => {
    const expire = () => setOverride(null)
    window.addEventListener('claimflow-session-expired', expire)
    return () => window.removeEventListener('claimflow-session-expired', expire)
  }, [])
  const viewer=override===undefined?session.data:override
  return { viewer, setViewer: setOverride, loading: !session.data && !session.error && override===undefined }
}
