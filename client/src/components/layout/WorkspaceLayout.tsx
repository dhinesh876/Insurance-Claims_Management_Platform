import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Bell, Building2, ClipboardList, KeyRound, LayoutDashboard, LogOut, Menu, ShieldCheck, SlidersHorizontal, Users, X } from 'lucide-react'
import { Message } from '../ui/feedback'
import { api } from '../../lib/api'
import type { Viewer } from '../../types/api'
import { WorkspaceRoutes } from '../../routes/WorkspaceRoutes'

/** Render the signed-in sidebar, account controls, and protected workspace. */
export function WorkspaceLayout({ viewer, signedOut, updateViewer }: { viewer:Viewer; signedOut:()=>void; updateViewer:(viewer:Viewer)=>void }) {
  const global=viewer.role==='Super Admin'
  const admin=viewer.role==='Organization Admin'
  const customer=viewer.role==='Customer'
  const [error,setError]=useState('')
  const [menuOpen,setMenuOpen]=useState(false)
  const menuButton=useRef<HTMLButtonElement>(null)
  const { pathname }=useLocation()
  useEffect(() => { setMenuOpen(false) }, [pathname])
  async function logout() {
    try { await api('/session','DELETE');signedOut() }
    catch(e) { setError((e as Error).message) }
  }
  return <div className="layout">
    <aside className="sidebar" data-menu-open={menuOpen} onKeyDown={event => {
      if (event.key==='Escape' && menuOpen) {
        setMenuOpen(false)
        menuButton.current?.focus()
      }
    }}>
      <div className="sidebar-heading">
        <Link className="brand" to="/"><ShieldCheck size={24}/> ClaimFlow</Link>
        <button ref={menuButton} className="button subtle mobile-menu" aria-expanded={menuOpen} aria-controls="workspace-navigation account-controls" onClick={() => setMenuOpen(open => !open)}>
          {menuOpen ? <X size={18}/> : <Menu size={18}/>} {menuOpen ? 'Close menu' : 'Menu'}
        </button>
      </div>
      <nav id="workspace-navigation" aria-label="Workspace navigation">
        {global ? <NavLink to="/organizations"><Building2 size={18}/> Organizations</NavLink> : <>
          <NavLink to="/" end><LayoutDashboard size={18}/> Dashboard</NavLink>
          <NavLink to="/claims"><ClipboardList size={18}/> {customer?'My claims':'Claims'}</NavLink>
          {admin && <><NavLink to="/products"><SlidersHorizontal size={18}/> Products & builders</NavLink><NavLink to="/team"><Users size={18}/> Team directory</NavLink></>}
          <NavLink to="/notifications"><Bell size={18}/> Notifications</NavLink>
        </>}
      </nav>
      <div className="account-controls" id="account-controls">
        <div className="profile"><span className="avatar">{viewer.name.split(' ').slice(0,2).map(word=>word[0]).join('')}</span><div><strong>{viewer.name}</strong><small>{viewer.role}</small></div><button aria-label="Sign out" className="button subtle" onClick={() => void logout()}><LogOut size={17}/></button></div>
        <nav aria-label="Account"><NavLink to="/account/password"><KeyRound size={18}/> Change Password</NavLink></nav>
      </div>
    </aside>
    <main className="workspace"><Message>{error}</Message><WorkspaceRoutes viewer={viewer} updateViewer={updateViewer}/></main>
  </div>
}
