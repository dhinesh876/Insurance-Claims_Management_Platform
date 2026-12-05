import { Empty } from './components/ui/feedback'
import { AuthPage } from './features/auth/AuthPage'
import { PasswordPage } from './features/auth/PasswordPage'
import { WorkspaceLayout } from './components/layout/WorkspaceLayout'
import { useSession } from './stores/useSession'

/** Keep temporarily authenticated users on the password change screen. */
export function App() {
  const { viewer, setViewer, loading } = useSession()
  if (loading) return <Empty>Loading workspace…</Empty>
  if (!viewer) return <AuthPage signedIn={setViewer}/>
  const signedOut = () => setViewer(null)
  if (viewer.mustChangePassword) {
    return <main className="workspace password-gate"><PasswordPage changed={setViewer} signOut={signedOut}/></main>
  }
  return <WorkspaceLayout key={viewer.id} viewer={viewer} signedOut={signedOut} updateViewer={setViewer}/>
}
