import { Empty } from '../../components/ui/feedback'
import { currency, percent } from '../../utils/format'

export interface ProductReport {
  _id: string
  name: string
  count: number
  approved: number
  rejected: number
  requested: number
  approvedAmount: number
  averageHours?: number
}

/** Show product totals and compute approval rate from decided claims. */
export function ProductReportTable({ products }: { products: ProductReport[] }) {
  return (
    <section className="card">
      <h2>Product performance</h2>
      <div className="table-wrap" role="region" aria-label="Product performance table" tabIndex={0}>
        <table>
          <thead><tr><th>Product</th><th>Claims</th><th>Approval rate</th><th>Avg. hours</th><th>Requested</th><th>Approved</th></tr></thead>
          <tbody>{products.map(item => (
            <tr key={item._id}>
              <td>{item.name}</td><td>{item.count}</td><td>{percent(item.approved, item.approved + item.rejected)}</td>
              <td>{item.averageHours?.toFixed(1) ?? '—'}</td><td>{currency(item.requested)}</td><td>{currency(item.approvedAmount)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!products.length && <Empty>No product activity for the selected filters.</Empty>}
      </div>
    </section>
  )
}
