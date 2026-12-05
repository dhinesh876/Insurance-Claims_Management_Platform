import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Activity, ShieldCheck } from 'lucide-react'
import { FieldLabel, Message } from '../../components/ui/feedback'
import { api } from '../../lib/api'
import type { Viewer } from '../../types/api'

type Credentials = { email: string; password: string }

/** Sign in with an account provisioned by an administrator. */
export function AuthPage({ signedIn }: { signedIn: (viewer: Viewer) => void }) {
  const { register, handleSubmit, formState } = useForm<Credentials>()
  const [error, setError] = useState('')
  async function submit(input: Credentials) {
    setError('')
    try { signedIn(await api<Viewer>('/session', 'POST', input)) }
    catch (error) { setError((error as Error).message) }
  }
  return <main className="sign-in">
    <div className="sign-art" aria-hidden="true"><div className="sign-grid"/><Activity size={115} strokeWidth={1}/><div><strong>ClaimFlow</strong><span>Insurance claims management</span></div></div>
    <form className="sign-form form-stack" onSubmit={handleSubmit(submit)}>
      <div className="brand"><ShieldCheck size={24}/> ClaimFlow</div>
      <div><h1>Sign in</h1><p className="muted">Use the account provided by your administrator.</p></div>
      <Message>{error}</Message>
      <FieldLabel label="Work email"><input type="email" autoComplete="username" required maxLength={254} {...register('email')}/></FieldLabel>
      <FieldLabel label="Password"><input type="password" autoComplete="current-password" required maxLength={128} {...register('password')}/></FieldLabel>
      <button className="button primary" disabled={formState.isSubmitting}>{formState.isSubmitting ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>
}
