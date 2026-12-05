import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, ClipboardList } from 'lucide-react'
import { Empty, Message } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { api } from '../../lib/api'
import type { Claim, Product } from '../../types/api'

/** Start a draft for the selected insurance product. */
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
