import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { FieldLabel, Message } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { api } from '../../lib/api'
import type { Viewer } from '../../types/api'

type PasswordFields = { currentPassword: string; newPassword: string; confirmation: string }

/** Use the same verified change form for first sign-in and later account maintenance. */
export function PasswordPage({ changed, signOut }: { changed: (viewer: Viewer) => void; signOut?: () => void }) {
  const required = Boolean(signOut)
  const navigate = useNavigate()
  const { register, handleSubmit, setError, formState, reset } = useForm<PasswordFields>()
  const [error, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  async function submit({ currentPassword, newPassword, confirmation }: PasswordFields) {
    setProblem('')
    setNotice('')
    if (newPassword !== confirmation) {
      setError('confirmation', { message:'Passwords do not match.' }, { shouldFocus:true })
      return
    }
    try {
      const viewer = await api<Viewer>('/session/password', 'PATCH', { currentPassword, newPassword })
      reset()
      changed(viewer)
      if (required) navigate('/', { replace:true })
      else setNotice('Password changed.')
    } catch (error) { setProblem((error as Error).message) }
  }
  async function logout() {
    try { await api('/session', 'DELETE'); signOut?.() }
    catch (error) { setProblem((error as Error).message) }
  }
  return <section className="password-page">
    <Header title="Change Password" subtitle={required ? 'Replace your temporary password to continue.' : 'Verify your current password to set a new one.'}/>
    <Message>{error}</Message>
    {notice && <div className="success" role="status">{notice}</div>}
    <form className="card form-stack" onSubmit={handleSubmit(submit)}>
      <FieldLabel label={required ? 'Temporary password' : 'Current password'}><input type="password" required maxLength={72} autoComplete="current-password" {...register('currentPassword')}/></FieldLabel>
      <FieldLabel label="New password (at least 10 characters)"><input type="password" required minLength={10} maxLength={72} autoComplete="new-password" {...register('newPassword')}/></FieldLabel>
      <FieldLabel label="Confirm new password"><input type="password" required maxLength={72} autoComplete="new-password" {...register('confirmation')}/></FieldLabel>
      <Message>{formState.errors.confirmation?.message}</Message>
      <div className="toolbar">
        <button className="button primary" disabled={formState.isSubmitting}>Change password</button>
        {signOut && <button className="button subtle" type="button" disabled={formState.isSubmitting} onClick={() => void logout()}>Sign out</button>}
      </div>
    </form>
  </section>
}
