import { useState, type FormEvent } from 'react'
import { organizationAccountRoles } from '../../../../shared'
import { FieldLabel, Message } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { api } from '../../lib/api'

/** Render the shared administration directory and its create-account form. */
export function AccountDirectory({ organizations = false }: { organizations?: boolean }) {
  const endpoint = organizations ? '/organizations' : '/users'
  const {data,error,refresh} = useApi<Array<{ _id?:string; id?:string; name:string; slug?:string; email?:string; role?:string }>>(endpoint)
  const [problem,setProblem] = useState('')
  const [busy,setBusy] = useState(false)
  async function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setProblem('')
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const input = organizations ? { name:fields.name,slug:fields.slug,admin:{name:fields.adminName,email:fields.email,password:fields.password} } : fields
    try { await api(endpoint,'POST',input); form.reset(); refresh() } catch(e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  return <><Header title={organizations ? 'Organizations' : 'Team directory'} subtitle={organizations ? 'Provision an insurance tenant and its first administrator.' : 'Create accounts scoped to your organization.'}/><Message>{error ?? problem}</Message><div className="dashboard-grid"><section className="card"><h2>{organizations ? 'Registered organizations' : 'Active accounts'}</h2><ul className="stack-list">{data?.map(item => <li key={item._id ?? item.id}><span className="strong">{item.name}<small>{item.email ?? item.slug}</small></span>{item.role && <span className="badge">{item.role}</span>}</li>)}</ul></section>
  <form className="card form-stack" onSubmit={create}><h2>{organizations ? 'Add organization' : 'Add account'}</h2>
    <FieldLabel label={organizations ? 'Organization name' : 'Full name'}><input name="name" required minLength={2} maxLength={100}/></FieldLabel>
    {organizations && <><FieldLabel label="Slug"><input name="slug" required pattern="[a-z][a-z0-9-]{1,49}"/></FieldLabel><FieldLabel label="Administrator name"><input name="adminName" required/></FieldLabel></>}
    <FieldLabel label="Email"><input name="email" type="email" required/></FieldLabel><FieldLabel label="Temporary password"><input name="password" type="password" minLength={10} required autoComplete="new-password"/></FieldLabel>
    {!organizations && <FieldLabel label="Role"><select name="role">{organizationAccountRoles.map(role => <option key={role}>{role}</option>)}</select></FieldLabel>}
    <button className="button primary" disabled={busy}>{organizations ? 'Create organization' : 'Create account'}</button>
  </form></div></>
}
