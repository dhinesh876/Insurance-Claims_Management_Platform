import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Activity, Bell, Building2, ClipboardList, LayoutDashboard, LogOut, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import { api, type Viewer } from './api'
import { Empty, FieldLabel, Message, useApi } from './components'
import { AdminDirectory, ClaimsPage, DashboardPage, NewClaimPage, NotificationsPage } from './screens'
import { ClaimPage } from './claim'
import { ProductPage, ProductsPage } from './builder'
import './styles.css'

type Credentials = { email:string; password:string }
type SignupFields = Credentials & { name:string; organizationCode:string; confirmPassword:string }
function AuthPage({ signedIn, signup = false }: { signedIn:(viewer:Viewer)=>void; signup?:boolean }) {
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
function Workspace({ viewer, signedOut }: { viewer:Viewer; signedOut:()=>void }) {
  const global=viewer.role==='Super Admin'
  const admin=viewer.role==='Organization Admin'
  const customer=viewer.role==='Customer'
  const [error,setError]=useState('')
  async function logout() {
    try { await api('/session','DELETE');signedOut() }
    catch(e) { setError((e as Error).message) }
  }
  return <div className="layout">
    <aside className="sidebar">
      <Link className="brand" to="/"><ShieldCheck size={24}/> ClaimFlow</Link>
      <nav aria-label="Workspace navigation">
        {global ? <NavLink to="/organizations"><Building2 size={18}/> Organizations</NavLink> : <>
          <NavLink to="/" end><LayoutDashboard size={18}/> Dashboard</NavLink>
          <NavLink to="/claims"><ClipboardList size={18}/> {customer?'My claims':'Claims'}</NavLink>
          {admin && <><NavLink to="/products"><SlidersHorizontal size={18}/> Products & builders</NavLink><NavLink to="/team"><Users size={18}/> Team directory</NavLink></>}
          <NavLink to="/notifications"><Bell size={18}/> Notifications</NavLink>
        </>}
      </nav>
      <div className="profile"><span className="avatar">{viewer.name.split(' ').slice(0,2).map(word=>word[0]).join('')}</span><div><strong>{viewer.name}</strong><small>{viewer.role}</small></div><button aria-label="Sign out" className="button subtle" onClick={() => void logout()}><LogOut size={17}/></button></div>
    </aside>
    <main className="workspace"><Message>{error}</Message><Routes>
      {global ? <><Route path="/organizations" element={<AdminDirectory organizations/>}/><Route path="*" element={<Navigate to="/organizations" replace/>}/></> : <>
        <Route index element={<DashboardPage viewer={viewer}/>}/>
        <Route path="/claims" element={<ClaimsPage viewer={viewer}/>}/>
        <Route path="/claims/:id" element={<ClaimPage viewer={viewer}/>}/>
        <Route path="/notifications" element={<NotificationsPage/>}/>
        {customer && <Route path="/new" element={<NewClaimPage/>}/>}
        {admin && <><Route path="/team" element={<AdminDirectory/>}/><Route path="/products" element={<ProductsPage/>}/><Route path="/products/:id" element={<ProductPage/>}/></>}
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </>}
    </Routes></main>
  </div>
}
function App() {
  const session=useApi<Viewer>('/me')
  const [override,setOverride]=useState<Viewer|null|undefined>(undefined)
  useEffect(() => {
    const expire = () => setOverride(null)
    window.addEventListener('claimflow-session-expired', expire)
    return () => window.removeEventListener('claimflow-session-expired', expire)
  }, [])
  const viewer=override===undefined?session.data:override
  if(!session.data && !session.error && override===undefined) return <Empty>Loading workspace…</Empty>
  return viewer ? <Workspace key={viewer.id} viewer={viewer} signedOut={() => setOverride(null)}/> : <Routes>
    <Route path="/signup" element={<AuthPage key="signup" signup signedIn={setOverride}/>}/>
    <Route path="*" element={<AuthPage key="login" signedIn={setOverride}/>}/>
  </Routes>
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>)

