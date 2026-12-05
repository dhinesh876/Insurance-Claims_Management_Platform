import { useEffect, useState } from 'react'
import { restoreViewer } from '../lib/api'
import type { Viewer } from '../types/api'

/** Own the application session state and react to a failed token refresh. */
export function useSession() {
  const [viewer,setViewer]=useState<Viewer|null|undefined>(undefined)
  useEffect(() => {
    let current = true
    const expire = () => setViewer(null)
    window.addEventListener('claimflow-session-expired', expire)
    restoreViewer().then(
      restored => { if (current) setViewer(restored) },
      () => { if (current) setViewer(null) },
    )
    return () => {
      current = false
      window.removeEventListener('claimflow-session-expired', expire)
    }
  }, [])
  return { viewer, setViewer, loading: viewer===undefined }
}
