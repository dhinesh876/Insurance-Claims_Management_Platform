import { ShieldCheck } from 'lucide-react'

const highlights = [
  { title: 'Tenant setup', detail: 'Admin-created accounts and temporary password replacement.' },
  { title: 'Configurable claims', detail: 'Dynamic forms, supporting evidence, and approval routing.' },
  { title: 'Version protection', detail: 'Existing claims retain the release used at submission.' },
]

/** Introduce ClaimFlow before showing sign-in to a signed-out visitor. */
export function WelcomeSplash() {
  return (
    <main className="welcome-splash" aria-labelledby="welcome-title">
      <div className="brand"><ShieldCheck size={24} aria-hidden="true"/> ClaimFlow</div>
      <h1 id="welcome-title">Insurance Claims & Approvals</h1>
      <p className="muted">Manage an insurance claim from submission to approval.</p>
      <div className="welcome-highlights">
        {highlights.map(({ title, detail }) => (
          <section className="card" key={title}>
            <h2>{title}</h2>
            <p>{detail}</p>
          </section>
        ))}
      </div>
      <p className="welcome-status" role="status">Opening sign-in…</p>
    </main>
  )
}
