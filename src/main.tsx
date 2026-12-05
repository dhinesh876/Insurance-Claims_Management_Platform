import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Activity, Bell, Building2, ClipboardList, LayoutDashboard, LogOut, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import { api, type Viewer } from './api'
import { Empty, FieldLabel, Message, useApi } from './components'
import { AdminDirectory, ClaimsPage, DashboardPage, NewClaimPage, NotificationsPage } from './screens'
import { ClaimPage } from './claim'
import { ProductPage, ProductsPage } from './builder'
import './styles.css'

type Credentials = { email:string; password:string }
function SignIn({ signedIn }: { signedIn:(viewer:Viewer)=>void }) {
  const { register,handleSubmit,formState }=useForm<Credentials>()
  const [error,setError]=useState('')
  async function login(input:Credentials) {
    setError('')
    try { signedIn(await api<Viewer>('/session','POST',input)) }
    catch(e) { setError((e as Error).message) }
  }
  return <main className="sign-in">
    <div className="sign-art" aria-hidden="true"><div className="sign-grid"/><Activity size={115} strokeWidth={1}/><div><strong>ClaimFlow</strong><span>Insurance claims management</span></div></div>
    <form className="sign-form form-stack" onSubmit={handleSubmit(login)}>
      <div className="brand"><ShieldCheck size={24}/> ClaimFlow</div>
      <div><h1>Sign in</h1><p className="muted">Access your claims workspace.</p></div><Message>{error}</Message>
      <FieldLabel label="Work email"><input type="email" autoComplete="username" required {...register('email',{required:true})}/></FieldLabel>
      <FieldLabel label="Password"><input type="password" autoComplete="current-password" required {...register('password',{required:true})}/></FieldLabel>
      <button className="button primary" disabled={formState.isSubmitting}>{formState.isSubmitting?'Signing in…':'Sign in'}</button>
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
  const viewer=override===undefined?session.data:override
  if(!session.data && !session.error && override===undefined) return <Empty>Loading workspace…</Empty>
  return viewer ? <Workspace key={viewer.id} viewer={viewer} signedOut={() => setOverride(null)}/> : <SignIn signedIn={setOverride}/>
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>)

