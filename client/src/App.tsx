import { useEffect, useState } from 'react'
import { Empty } from './components/ui/feedback'
import { AuthPage } from './features/auth/AuthPage'
import { PasswordPage } from './features/auth/PasswordPage'
import { WelcomeSplash } from './features/auth/WelcomeSplash'
import { WorkspaceLayout } from './components/layout/WorkspaceLayout'
import { useSession } from './stores/useSession'

/** Keep temporarily authenticated users on the password change screen. */
export function App() {
  const { viewer, setViewer, loading } = useSession()
  const [welcomeFinished, setWelcomeFinished] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setWelcomeFinished(true), 10_000)
    return () => window.clearTimeout(timer)
  }, [])

  if (!viewer && !welcomeFinished) return <WelcomeSplash/>
  if (loading) return <Empty>Loading workspace…</Empty>
  if (!viewer) return <AuthPage signedIn={setViewer}/>
  const signedOut = () => {
    setWelcomeFinished(true)
    setViewer(null)
  }
  if (viewer.mustChangePassword) {
    return <main className="workspace password-gate"><PasswordPage changed={setViewer} signOut={signedOut}/></main>
  }
  return <WorkspaceLayout key={viewer.id} viewer={viewer} signedOut={signedOut} updateViewer={setViewer}/>
}
