import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus } from 'lucide-react'
import type { Configuration, Field } from '../../../../shared'
import { Empty, FieldLabel, Message, Status } from '../../components/ui/feedback'
import { Header } from '../../components/layout/Header'
import { useApi } from '../../hooks/useApi'
import { api } from '../../lib/api'
import type { Product, Release } from '../../types/api'
import { FormBuilder, makeField } from '../form-builder/FormBuilder'
import { WorkflowEditor } from '../workflow-builder/WorkflowEditor'
import { defaultRule, RuleInput, type Choice } from '../rules/RuleInput'

const initialDraft = (slaHours: number):Configuration => ({
  coverageLimit:250000, slaHours, eligibility:[], documents:[],
  form:{ fields:[{...makeField(),id:'description',label:'Describe the incident',required:true}] },
  workflow:{ stages:[{ id:'verify',label:'Initial verification',role:'Claims Officer',next:'review',routes:[],allowReject:true }, { id:'review',label:'Claim review',role:'Reviewer',routes:[],allowReject:true }] },
})

export function ProductsPage() {
  const {data,error}=useApi<Product[]>('/products')
  return <><Header title="Insurance products" subtitle="Manage products, claim form drafts, and approval workflows." action={<Link to="/products/new" className="button primary"><Plus size={16}/> Add product</Link>}/><Message>{error}</Message><section className="card flush">
    {data?.length ? <div className="table-wrap" role="region" aria-label="Insurance products table" tabIndex={0}><table><thead><tr><th>Product</th><th>Insurance type</th><th>Published version</th><th>Configuration</th></tr></thead><tbody>{data.map(product => <tr key={product._id}><td><Link className="strong" to={'/products/'+product._id}>{product.name}</Link><small>{product.description}</small></td><td>{product.type}</td><td><Status>{product.sequence ? 'v'+product.sequence : 'Draft'}</Status></td><td><Link className="button subtle" to={'/products/'+product._id}>Edit draft</Link></td></tr>)}</tbody></table></div> : <Empty>{data ? 'Add a product to get started.' : 'Loading products…'}</Empty>}
  </section></>
}
export function ProductPage() {
  const {id}=useParams()
  const {data,error}=useApi<Product[]>('/products')
  if(id==='new') return <NewProduct/>
  if(error) return <Message>{error}</Message>
  if(!data) return <Empty>Loading configuration…</Empty>
  const product=data.find(item=>item._id===id)
  return product ? <Editor key={id} product={product}/> : <Empty>Product not found.</Empty>
}
function NewProduct() {
  const { data, error } = useApi<{ slaHours: number }>('/products/defaults')
  if (error) return <Message>{error}</Message>
  return data ? <Editor defaultSla={data.slaHours}/> : <Empty>Loading product defaults…</Empty>
}
function VersionHistory({ id, revision }: {id:string;revision:number}) {
  const {data,error}=useApi<Array<{_id:string;number:number;createdAt:string}>>('/products/'+id+'/versions?ref='+revision)
  return <><Message>{error}</Message><div className="toolbar">{data?.map(item => <Status key={item._id}>{'v'+item.number}</Status>)}{data && !data.length && <p>No published releases.</p>}</div></>
}
/** Coordinate the draft editors and publish a version after saving. */
function Editor({ product, defaultSla = 72 }: {product?:Product; defaultSla?:number}) {
  const [name,setName]=useState(product?.name??'')
  const [type,setType]=useState(product?.type??'')
  const [description,setDescription]=useState(product?.description??'')
  const [draft,setDraft]=useState<Configuration>(()=>product?.draft??initialDraft(defaultSla))
  const [version,setVersion]=useState(product?.sequence??0)
  const [tab,setTab]=useState('Product rules')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const navigate=useNavigate()
  const fields:Choice[]=[{id:'requestedAmount',label:'Requested amount',type:'number'},{id:'insuranceType',label:'Insurance type',type:'text'},...draft.form.fields.filter(field => !['group','file'].includes(field.type))]
  const changeForm=(fields:Field[])=>setDraft({...draft,form:{fields}})
  async function save(publish:boolean) {
    setBusy(true);setError('');setNotice('')
    try {
      const payload={name,type,description,draft}
      const saved=await api<Product>(product?'/products/'+product._id:'/products',product?'PUT':'POST',payload)
      if(publish) { const release=await api<Release>('/products/'+saved._id+'/publish','POST');setVersion(release.number);setNotice('Published configuration v'+release.number+'.') }
      else setNotice('Draft saved.')
      if(!product) navigate('/products/'+saved._id)
    } catch(e) {setError((e as Error).message)} finally {setBusy(false)}
  }
  return <><Link to="/products" className="back"><ArrowLeft size={16}/> Products</Link><Header title={product?product.name:'New insurance product'} subtitle={version?'Published v'+version+' · Editing configuration draft':'Unpublished configuration'} action={<div className="toolbar"><button className="button secondary" disabled={busy} onClick={() => void save(false)}>Save draft</button><button className="button primary" disabled={busy} onClick={() => void save(true)}>Publish version</button></div>}/>
    <Message>{error}</Message>{notice && <div className="success" role="status">{notice}</div>}
    <nav aria-label="Builder sections" className="tabs">{['Product rules','Form builder','Workflow','Versions'].map(item => <button key={item} className={tab===item?'selected':''} onClick={() => setTab(item)}>{item}</button>)}</nav>
    <section className="card form-stack">
      {tab==='Product rules' && <>
        <div className="editor-grid"><FieldLabel label="Product name"><input value={name} onChange={e => setName(e.target.value)}/></FieldLabel><FieldLabel label="Insurance type"><input value={type} onChange={e => setType(e.target.value)}/></FieldLabel></div>
        <FieldLabel label="Description"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)}/></FieldLabel>
        <div className="editor-grid"><FieldLabel label="Coverage limit (INR)"><input type="number" min={1} value={draft.coverageLimit} onChange={e => setDraft({...draft,coverageLimit:Number(e.target.value)})}/></FieldLabel><FieldLabel label="Processing deadline (hours)"><input type="number" min={1} value={draft.slaHours} onChange={e => setDraft({...draft,slaHours:Number(e.target.value)})}/></FieldLabel></div>
        <h2>Eligibility rules</h2>
        {draft.eligibility.map((rule,i) => <RuleInput key={i} rule={rule} fields={fields} change={next => setDraft({...draft,eligibility:draft.eligibility.map((item,j) => j===i?next:item)})} remove={() => setDraft({...draft,eligibility:draft.eligibility.filter((_,j) => j!==i)})}/>)}
        <button className="button secondary" onClick={() => setDraft({...draft,eligibility:[...draft.eligibility,defaultRule(fields)]})}><Plus size={16}/> Eligibility rule</button>
        <h2>Required documents</h2>
        {draft.documents.map((doc,index) => {
          const change=(next:typeof doc)=>setDraft({...draft,documents:draft.documents.map((item,i) => i===index?next:item)})
          return <fieldset key={index}><FieldLabel label="Document label"><input value={doc.label} onChange={e => change({...doc,label:e.target.value})}/></FieldLabel>{doc.when ? <RuleInput fields={fields} rule={doc.when} change={when => change({...doc,when})} remove={() => change({...doc,when:undefined})}/> : <button className="button subtle" onClick={() => change({...doc,when:defaultRule(fields)})}>Require conditionally</button>}<button className="button subtle" onClick={() => setDraft({...draft,documents:draft.documents.filter((_,i) => i!==index)})}>Remove requirement</button></fieldset>
        })}
        <button className="button secondary" onClick={() => setDraft({...draft,documents:[...draft.documents,{label:'New evidence'}]})}><Plus size={16}/> Required document</button>
      </>}
      {tab==='Form builder' && <FormBuilder fields={draft.form.fields} changeForm={changeForm}/>}
      {tab==='Workflow' && <><h2>Approval stages</h2><WorkflowEditor stages={draft.workflow.stages} fields={fields} change={stages => setDraft({...draft,workflow:{stages}})}/></>}
      {tab==='Versions' && <><h2>Published history</h2>{product ? <VersionHistory id={product._id} revision={version}/> : <Empty>Save this product before publishing versions.</Empty>}</>}
    </section>
  </>
}
