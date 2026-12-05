import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowUpRight, Bell, ClipboardList, Clock3, CircleCheck, CircleX, Wallet } from 'lucide-react'
import { statuses, roles } from '../../server/shared/engines'
import { api, currency, date, type Claim, type Event, type Product, type Viewer } from './api'
import { Empty, FieldLabel, Header, Message, percent, Status, useApi } from './components'

type Filters = { q: string; status: string; type: string; from: string; to: string; sort: string; mine: string }
const defaults = { q:'',status:'',type:'',from:'',to:'',sort:'recent',mine:'' }
const ProductChart = lazy(() => import('./chart'))
const queryString = (values: Record<string,string>) => new URLSearchParams(Object.entries(values).filter(([,value]) => value)).toString()
function FilterBar({ value, change, staff, search = false }: { value: Filters, change: (filters: Filters) => void, staff?: boolean, search?: boolean }) {
  const { data: products } = useApi<Product[]>('/products')
  const types = [...new Set((products ?? []).map(item => item.type))]
  const set = (key: keyof Filters, next: string) => change({ ...value, [key]: next })
  return <div className="filter-bar">
    {search && <input aria-label="Search claims" placeholder="Search claim ID or product" value={value.q} onChange={e => set('q', e.target.value)} />}
    <select aria-label="Insurance type" value={value.type} onChange={e => set('type',e.target.value)}><option value="">All insurance types</option>{types.map(type => <option key={type}>{type}</option>)}</select>
    <select aria-label="Claim status" value={value.status} onChange={e => set('status',e.target.value)}><option value="">All statuses</option>{statuses.filter(status => staff === false || status !== 'Draft').map(status => <option key={status}>{status}</option>)}</select>
    {search && <select aria-label="Sort claims" value={value.sort} onChange={e => set('sort',e.target.value)}><option value="recent">Recently updated</option><option value="oldest">Oldest first</option><option value="amount">Highest amount</option><option value="deadline">Processing deadline</option></select>}
    <FieldLabel label="From"><input type="date" value={value.from} onChange={e => set('from',e.target.value)} /></FieldLabel>
    <FieldLabel label="To"><input type="date" min={value.from} value={value.to} onChange={e => set('to',e.target.value)} /></FieldLabel>
    {search && staff && <label className="inline"><input type="checkbox" checked={value.mine === 'true'} onChange={e => set('mine', e.target.checked ? 'true' : '')} /> Assigned to me</label>}
    {Object.entries(value).some(([key,val]) => val !== defaults[key as keyof Filters]) && <button className="button subtle" onClick={() => change(defaults)}>Clear</button>}
  </div>
}

interface ProductReport { _id:string; name:string; count:number; approved:number; rejected:number; requested:number; approvedAmount:number; averageHours?:number }
interface Dashboard { metrics: Record<string,number | null>; products: ProductReport[]; approaching: Claim[] }
export function DashboardPage({ viewer }: { viewer: Viewer }) {
  const [filters,setFilters] = useState(defaults)
  const { data, error } = useApi<Dashboard>('/dashboard?' + queryString(filters))
  const report = data?.metrics
  return <>
    <Header title="Dashboard" subtitle={viewer.role === 'Customer' ? 'Track your claims and recent decisions.' : 'Monitor claim activity, approvals, and processing deadlines.'} action={viewer.role === 'Customer' && <Link className="button primary" to="/new">New claim <ArrowUpRight size={16}/></Link>}/>
    <FilterBar value={filters} change={setFilters} />
    <Message>{error}</Message>
    {!data ? !error && <Empty>Loading claim activity…</Empty> : <>
      <div className="metrics">
        {[
          ['Total claims', report?.total ?? 0, ClipboardList], ['Pending',report?.pending ?? 0,Clock3],
          ['Approved',report?.approved ?? 0,CircleCheck], ['Rejected',report?.rejected ?? 0,CircleX],
          ['Requested amount',currency(report?.requested ?? 0),Wallet], ['Approved amount',currency(report?.approvedAmount ?? 0),Wallet],
          ['Avg. processing time',report?.averageHours == null ? '—' : report.averageHours.toFixed(1) + ' hrs',Clock3],
        ].map(([label,value,Graphic]) => {
          const Icon = Graphic as typeof Clock3
          return <div className="metric" key={label as string}><Icon size={18}/><span>{label as string}</span><strong>{value as string}</strong></div>
        })}
      </div>
      <div className="dashboard-grid">
        <section className="card chart"><h2>Claims by product</h2>{data.products.length ? <Suspense fallback={<Empty>Loading chart…</Empty>}><ProductChart data={data.products}/></Suspense> : <Empty>No claims in this view.</Empty>}</section>
        <section className="card deadlines"><h2><AlertCircle size={19}/> Processing deadlines</h2><p className="muted">Due in the next 24 hours or overdue</p>
          {data.approaching.length ? <ul className="stack-list">{data.approaching.map(item => <li key={item._id}><Link to={'/claims/' + item._id}>{item.number}<small>{item.productName}</small></Link><time>{date(item.dueAt)}</time></li>)}</ul> : <Empty>No approaching deadlines.</Empty>}
        </section>
      </div>
      <section className="card"><h2>Product performance</h2><div className="table-wrap"><table><thead><tr><th>Product</th><th>Claims</th><th>Approval rate</th><th>Avg. hours</th><th>Requested</th><th>Approved</th></tr></thead><tbody>
        {data.products.map(item => <tr key={item._id}><td>{item.name}</td><td>{item.count}</td><td>{percent(item.approved,item.approved+item.rejected)}</td><td>{item.averageHours?.toFixed(1) ?? '—'}</td><td>{currency(item.requested)}</td><td>{currency(item.approvedAmount)}</td></tr>)}
      </tbody></table>{!data.products.length && <Empty>No product activity for the selected filters.</Empty>}</div></section>
    </>}
  </>
}
export function ClaimsPage({ viewer }: { viewer: Viewer }) {
  const [filters,setFilters] = useState(defaults)
  const [page,setPage] = useState(1)
  const { data,error } = useApi<{items:Claim[]; total:number; size:number}>('/claims?' + queryString({ ...filters, page:String(page) }))
  return <>
    <Header title={viewer.role === 'Customer' ? 'My claims' : 'Claims'} subtitle="Search and filter claim activity." action={viewer.role === 'Customer' && <Link className="button primary" to="/new">New claim</Link>}/>
    <FilterBar value={filters} change={value => { setFilters(value); setPage(1) }} staff={viewer.role !== 'Customer'} search />
    <Message>{error}</Message>
    <section className="card flush">{data?.items.length ? <>
      <div className="table-wrap"><table><thead><tr><th>Claim</th><th>Product</th><th>Status</th><th>Stage</th><th>Amount</th><th>Updated</th></tr></thead><tbody>
      {data.items.map(item => <tr key={item._id}><td><Link className="strong" to={'/claims/' + item._id}>{item.number}</Link></td><td>{item.productName}</td><td><Status>{item.status}</Status></td><td>{item.stageLabel ?? '—'}</td><td>{currency(item.amount)}</td><td>{date(item.updatedAt)}</td></tr>)}</tbody></table></div>
      <div className="pagination"><span>{(page-1)*data.size+1}–{Math.min(page*data.size,data.total)} of {data.total} claims</span><button className="button subtle" disabled={page===1} onClick={() => setPage(page-1)}>Previous</button><button className="button subtle" disabled={page*data.size>=data.total} onClick={() => setPage(page+1)}>Next</button></div>
    </> : <Empty>{data ? 'No matching claims.' : error ? 'Claims could not be loaded.' : 'Loading claims…'}</Empty>}</section>
  </>
}
export function NewClaimPage() {
  const { data,error } = useApi<Product[]>('/products')
  const [problem,setProblem] = useState('')
  const [busy,setBusy] = useState(false)
  const navigate = useNavigate()
  async function create(id:string) {
    setProblem(''); setBusy(true)
    try { const claim = await api<Claim>('/claims','POST',{ productId:id }); navigate('/claims/' + claim._id) }
    catch(e) { setProblem((e as Error).message) } finally { setBusy(false) }
  }
  return <><Header title="New claim" subtitle="Choose your insurance product to start a draft."/><Message>{error ?? problem}</Message><div className="product-grid">
    {data?.map(product => <article className="card" key={product._id}><ClipboardList size={24}/><h2>{product.name}</h2><p>{product.description}</p><button disabled={busy} className="button primary" onClick={() => void create(product._id)}>Start claim <ArrowUpRight size={16}/></button></article>)}
    {data && !data.length && <Empty>No published products are available.</Empty>}
  </div></>
}
export function NotificationsPage() {
  const {data,error} = useApi<Array<{claimId:string;number:string;event:Event}>>('/notifications')
  return <><Header title="Notifications" subtitle="Recent claim assignments, decisions and requests."/><Message>{error}</Message><section className="card"><ul className="stack-list">{data?.map(item => <li key={item.event._id}><Bell size={18}/><Link to={'/claims/'+item.claimId}>{item.event.kind} · {item.number}<small>{item.event.detail}</small></Link><time>{date(item.event.at)}</time></li>)}</ul>{!data?.length && <Empty>{data ? 'No notifications yet.' : 'Loading notifications…'}</Empty>}</section></>
}
export function AdminDirectory({ organizations = false }: { organizations?: boolean }) {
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
    {!organizations && <FieldLabel label="Role"><select name="role">{roles.slice(1).map(role => <option key={role}>{role}</option>)}</select></FieldLabel>}
    <button className="button primary" disabled={busy}>{organizations ? 'Create organization' : 'Create account'}</button>
  </form></div></>
}
