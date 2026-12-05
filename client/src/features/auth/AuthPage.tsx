import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Activity, ShieldCheck } from 'lucide-react'
import { FieldLabel, Message } from '../../components/ui/feedback'
import { api } from '../../lib/api'
import type { Viewer } from '../../types/api'

/** Start an authenticated session or register a customer within an insurer’s tenant. */
type Credentials = { email:string; password:string }
type SignupFields = Credentials & { name:string; organizationCode:string; confirmPassword:string }
export function AuthPage({ signedIn, signup = false }: { signedIn:(viewer:Viewer)=>void; signup?:boolean }) {
  const { register,handleSubmit,formState,setError }=useForm<SignupFields>()
  const [error,setRequestError]=useState('')
  const navigate=useNavigate()
  async function submit(input:SignupFields) {
    setRequestError('')
    const { email,password,name,organizationCode,confirmPassword }=input
    if(signup && password!==confirmPassword) {
      setError('confirmPassword',{message:'Passwords must match.'},{shouldFocus:true})
      return
    }
    try {
      const viewer=await api<Viewer>(signup?'/signup':'/session','POST',signup?{email,password,name,organizationCode}:{email,password})
      signedIn(viewer)
      if(signup) navigate('/',{replace:true})
    } catch(e) { setRequestError((e as Error).message) }
  }
  return <main className="sign-in">
    <div className="sign-art" aria-hidden="true"><div className="sign-grid"/><Activity size={115} strokeWidth={1}/><div><strong>ClaimFlow</strong><span>Insurance claims management</span></div></div>
    <form className="sign-form form-stack" onSubmit={handleSubmit(submit)}>
      <div className="brand"><ShieldCheck size={24}/> ClaimFlow</div>
      <div><h1>{signup?'Create customer account':'Sign in'}</h1><p className="muted">{signup?'Use the organization code provided by your insurer.':'Access your claims workspace.'}</p></div><Message>{error}</Message>
      {signup && <>
        <FieldLabel label="Full name"><input autoComplete="name" required minLength={2} maxLength={100} {...register('name')}/></FieldLabel>
        <FieldLabel label="Organization code"><input autoCapitalize="none" spellCheck={false} required maxLength={50} {...register('organizationCode')}/></FieldLabel>
      </>}
      <FieldLabel label={signup?'Email address':'Work email'}><input type="email" autoComplete="username" required maxLength={254} {...register('email')}/></FieldLabel>
      <FieldLabel label={signup?'Password (at least 10 characters)':'Password'}><input type="password" autoComplete={signup?'new-password':'current-password'} required minLength={signup?10:undefined} maxLength={signup?72:128} {...register('password')}/></FieldLabel>
      {signup && <><FieldLabel label="Confirm password"><input type="password" autoComplete="new-password" required {...register('confirmPassword')}/></FieldLabel><Message>{formState.errors.confirmPassword?.message}</Message></>}
      <button className="button primary" disabled={formState.isSubmitting}>{signup?(formState.isSubmitting?'Creating account…':'Create account'):(formState.isSubmitting?'Signing in…':'Sign in')}</button>
      <p className="muted">{signup?'Already have an account?':'New customer?'} <Link to={signup?'/login':'/signup'}>{signup?'Sign in':'Create an account'}</Link></p>
    </form>
  </main>
}
