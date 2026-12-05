import { statuses } from '../../../../server/src/engines'
import type { Product } from '../../types/api'
import { FieldLabel } from '../ui/feedback'
import { useApi } from '../../hooks/useApi'
import { defaults, type Filters } from '../../constants/claim-filters'

/** Reuse the same filter controls in claim search and dashboard reports. */
export function FilterBar({ value, change, staff, search = false }: { value: Filters, change: (filters: Filters) => void, staff?: boolean, search?: boolean }) {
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
