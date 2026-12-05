import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, Message, Status } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { currency, date } from '../../utils/format'
import type { Claim, Viewer } from '../../types/api'
import { defaults, queryString } from '../../constants/claim-filters'
import { FilterBar } from '../../components/common/ClaimFilters'

/** Request one server-filtered page of claims at a time. */
export function ClaimsPage({ viewer }: { viewer: Viewer }) {
  const [filters,setFilters] = useState(defaults)
  const [page,setPage] = useState(1)
  const { data,error } = useApi<{items:Claim[]; total:number; size:number}>('/claims?' + queryString({ ...filters, page:String(page) }))
  return <>
    <Header title={viewer.role === 'Customer' ? 'My claims' : 'Claims'} subtitle="Search and filter claim activity." action={viewer.role === 'Customer' && <Link className="button primary" to="/new">New claim</Link>}/>
    <FilterBar value={filters} change={value => { setFilters(value); setPage(1) }} staff={viewer.role !== 'Customer'} search />
    <Message>{error}</Message>
    <section className="card flush">{data?.items.length ? <>
      <div className="table-wrap" role="region" aria-label="Claims table" tabIndex={0}><table><thead><tr><th>Claim</th><th>Product</th><th>Status</th><th>Stage</th><th>Amount</th><th>Updated</th></tr></thead><tbody>
      {data.items.map(item => <tr key={item._id}><td><Link className="strong" to={'/claims/' + item._id}>{item.number}</Link></td><td>{item.productName}</td><td><Status>{item.status}</Status></td><td>{item.stageLabel ?? '—'}</td><td>{currency(item.amount)}</td><td>{date(item.updatedAt)}</td></tr>)}</tbody></table></div>
      <div className="pagination"><span>{(page-1)*data.size+1}–{Math.min(page*data.size,data.total)} of {data.total} claims</span><button className="button subtle" disabled={page===1} onClick={() => setPage(page-1)}>Previous</button><button className="button subtle" disabled={page*data.size>=data.total} onClick={() => setPage(page+1)}>Next</button></div>
    </> : <Empty>{data ? 'No matching claims.' : error ? 'Claims could not be loaded.' : 'Loading claims…'}</Empty>}</section>
  </>
}
