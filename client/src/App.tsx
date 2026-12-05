import { Route, Routes } from 'react-router-dom'
import { Empty } from './components/ui/feedback'
import { AuthPage } from './features/auth/AuthPage'
import { WorkspaceLayout } from './components/layout/WorkspaceLayout'
import { useSession } from './stores/useSession'

/** Select the authenticated workspace or public authentication routes. */
export function App() {
  const { viewer, setViewer, loading } = useSession()
  if (loading) return <Empty>Loading workspace…</Empty>
  return viewer ? <WorkspaceLayout key={viewer.id} viewer={viewer} signedOut={() => setViewer(null)}/> : <Routes>
    <Route path="/signup" element={<AuthPage key="signup" signup signedIn={setViewer}/>}/>
    <Route path="*" element={<AuthPage key="login" signedIn={setViewer}/>}/>
  </Routes>
}
