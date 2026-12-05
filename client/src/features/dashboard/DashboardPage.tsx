import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowUpRight, ClipboardList, Clock3, CircleCheck, CircleX, Wallet } from 'lucide-react'
import { Empty, Message } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { currency, date } from '../../utils/format'
import type { Claim, Viewer } from '../../types/api'
import { defaults, queryString } from '../../constants/claim-filters'
import { FilterBar } from '../../components/common/ClaimFilters'
import { ProductReportTable, type ProductReport } from '../reports/ProductReportTable'

const ProductChart = lazy(() => import('./ProductChart'))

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
      <ProductReportTable products={data.products}/>
    </>}
  </>
}
