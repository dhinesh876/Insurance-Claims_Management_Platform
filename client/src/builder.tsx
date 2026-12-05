import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeft, GripVertical, Plus, Trash2 } from 'lucide-react'
import { fieldSchema, reviewRoles, type Condition, type Configuration, type Field, type Stage } from '../../server/shared/engines'
import { api, type Product, type Release } from './api'
import { Empty, FieldLabel, Header, Message, Status, useApi } from './components'

const types = ['text','number','date','dropdown','checkbox','radio','file','group'] as const
const operators = [['eq','Equals'],['neq','Does not equal'],['gt','Greater than'],['gte','At least'],['lt','Less than'],['lte','At most'],['includes','Contains']] as const
const fieldId = () => 'f' + crypto.randomUUID().slice(0,8)
const stageId = () => 's' + crypto.randomUUID().slice(0,8)
const makeField = (type:Field['type'] = 'text'):Field => fieldSchema.parse({ id:fieldId(), label:'New '+type+' field', type, ...(['dropdown','radio'].includes(type) && { options:['Option 1','Option 2'] }), ...(type==='group' && { children:[makeField()] }) })
const initialDraft = ():Configuration => ({
  coverageLimit:250000, slaHours:72, eligibility:[], documents:[],
  form:{ fields:[{...makeField(),id:'description',label:'Describe the incident',required:true}] },
  workflow:{ stages:[{ id:'verify',label:'Initial verification',role:'Claims Officer',next:'review',routes:[],allowReject:true }, { id:'review',label:'Claim review',role:'Reviewer',routes:[],allowReject:true }] },
})
type Choice = {id:string;label:string;type?:Field['type']}
const defaultRule = (fields:Choice[]):Condition => ({field:fields[0]?.id ?? '',operator:'eq',value:fields[0]?.type==='number'?0:fields[0]?.type==='checkbox'?true:''})

function RuleInput({ rule, change, fields, remove }: {rule:Condition;change:(rule:Condition)=>void;fields:Choice[];remove?:()=>void}) {
  const type = fields.find(field => field.id===rule.field)?.type
  return <div className="rule-input">
    <FieldLabel label="Field"><select value={rule.field} onChange={e => {
      const field = fields.find(field => field.id===e.target.value)
      if(field) change(defaultRule([field]))
    }}><option value="">Select field</option>{fields.map(field => <option value={field.id} key={field.id}>{field.label}</option>)}</select></FieldLabel>
    <FieldLabel label="Comparison"><select value={rule.operator} onChange={e => change({...rule,operator:e.target.value as Condition['operator']})}>{operators.filter(([id]) => type==='number' ? id!=='includes' : type==='checkbox' ? ['eq','neq'].includes(id) : ['eq','neq','includes'].includes(id)).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></FieldLabel>
    <FieldLabel label="Value">{type==='checkbox' ? <select value={String(rule.value)} onChange={e => change({...rule,value:e.target.value==='true'})}><option value="true">Checked</option><option value="false">Unchecked</option></select> : <input type={type==='number'?'number':type==='date'?'date':'text'} value={String(rule.value)} onChange={e => change({...rule,value:type==='number'?Number(e.target.value):e.target.value})}/>}</FieldLabel>
    {remove && <button className="button subtle" aria-label="Remove condition" onClick={remove}><Trash2 size={16}/></button>}
  </div>
}
function FieldEditor({ field, siblings, update, nested = false }: {field:Field;siblings:Field[];update:(next:Field)=>void;nested?:boolean}) {
  const choices = siblings.filter(choice => choice.id!==field.id && !['file','group'].includes(choice.type))
  const numbers = choices.filter(choice => choice.type==='number')
  return <div className="form-stack">
    <div className="editor-grid">
      <FieldLabel label="Field label"><input value={field.label} onChange={e => update({...field,label:e.target.value})}/></FieldLabel>
      <FieldLabel label="Field type"><select value={field.type} onChange={e => {
        const type = e.target.value as Field['type']
        update({...makeField(type),id:field.id,label:field.label,required:field.required,visibleWhen:field.visibleWhen,requiredWhen:field.requiredWhen})
      }}>{types.filter(type => !nested || !['file','group'].includes(type)).map(type => <option key={type}>{type}</option>)}</select></FieldLabel>
      <label className="inline"><input type="checkbox" checked={field.required} onChange={e => update({...field,required:e.target.checked})}/> Required</label>
    </div>
    {['dropdown','radio'].includes(field.type) && <FieldLabel label="Options, one per line"><textarea rows={3} value={field.options.join('\n')} onChange={e => update({...field,options:e.target.value.split('\n')})}/></FieldLabel>}
    {field.type==='number' && <div className="editor-grid"><FieldLabel label="Minimum"><input type="number" value={field.min??''} onChange={e => update({...field,min:e.target.value ? e.target.valueAsNumber:undefined})}/></FieldLabel><FieldLabel label="Maximum"><input type="number" value={field.max??''} onChange={e => update({...field,max:e.target.value ? e.target.valueAsNumber:undefined})}/></FieldLabel></div>}
    {(['visibleWhen','requiredWhen'] as const).map(key => <div key={key}>
      {field[key] ? <fieldset><legend>{key==='visibleWhen'?'Visible when':'Required when'}</legend><RuleInput rule={field[key]} fields={choices} change={rule => update({...field,[key]:rule})} remove={() => update({...field,[key]:undefined})}/></fieldset>
      : <button disabled={!choices.length} className="button subtle" onClick={() => update({...field,[key]:defaultRule(choices)})}><Plus size={15}/> {key==='visibleWhen'?'Visibility condition':'Required condition'}</button>}
    </div>)}
    {field.type==='number' && (field.calculation ? <fieldset><legend>Calculated value</legend><div className="editor-grid">
      <FieldLabel label="Left field"><select value={field.calculation.left} onChange={e => field.calculation && update({...field,calculation:{...field.calculation,left:e.target.value}})}>{numbers.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></FieldLabel>
      <FieldLabel label="Operation"><select value={field.calculation.operator} onChange={e => field.calculation && update({...field,calculation:{...field.calculation,operator:e.target.value as NonNullable<Field['calculation']>['operator']}})}>{['add','subtract','multiply','divide'].map(op => <option key={op}>{op}</option>)}</select></FieldLabel>
      <FieldLabel label="Right field"><select value={field.calculation.right} onChange={e => field.calculation && update({...field,calculation:{...field.calculation,right:e.target.value}})}>{numbers.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></FieldLabel>
      <button className="button subtle" onClick={() => update({...field,calculation:undefined})}>Remove calculation</button></div></fieldset>
      : <button className="button subtle" disabled={!numbers.length} onClick={() => update({...field,calculation:{left:numbers[0].id,right:numbers[1]?.id??numbers[0].id,operator:'add'}})}><Plus size={15}/> Calculation</button>)}
    {field.type==='group' && <fieldset><legend>Repeatable fields</legend><div className="form-stack">
      {field.children.map(child => <div className="group-row" key={child.id}><FieldEditor field={{...child,children:[]}} siblings={field.children.map(item => ({...item,children:[]}))} nested update={next => update({...field,children:field.children.map(item => item.id===child.id ? next:item)})}/><button className="button subtle" onClick={() => update({...field,children:field.children.filter(item => item.id!==child.id)})}>Remove child</button></div>)}
      <button className="button secondary" onClick={() => update({...field,children:[...field.children,makeField()]})}>Add child field</button>
    </div></fieldset>}
  </div>
}
function SortableField({ field, children, remove }: {field:Field;children:ReactNode;remove:()=>void}) {
  const sortable = useSortable({id:field.id})
  return <div className="editor-card" ref={sortable.setNodeRef} style={{transform:CSS.Transform.toString(sortable.transform),transition:sortable.transition}}>
    <div className="toolbar"><button className="button subtle drag" aria-label={'Reorder '+field.label} {...sortable.attributes} {...sortable.listeners}><GripVertical size={18}/></button><strong>{field.label}</strong><span className="badge">{field.type}</span><button className="button subtle push" aria-label={'Remove '+field.label} onClick={remove}><Trash2 size={16}/></button></div>{children}
  </div>
}
function WorkflowEditor({ stages, fields, change }: {stages:Stage[];fields:Choice[];change:(stages:Stage[])=>void}) {
  function update(stage:Stage) { change(stages.map(item => item.id===stage.id?stage:item)) }
  function remove(id:string) { change(stages.filter(stage => stage.id!==id).map(stage => ({ ...stage,next:stage.next===id?undefined:stage.next,routes:stage.routes.filter(route => route.next!==id) }))) }
  return <div className="form-stack">
    {stages.map((stage,index) => {
      const options = stages.filter(item=>item.id!==stage.id)
      const stageSelect = (value:string | undefined,onChange:(id:string)=>void,empty:string) => <select value={value??''} onChange={e => onChange(e.target.value)}><option value="">{empty}</option>{options.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}</select>
      return <article className="editor-card" key={stage.id}>
        <div className="toolbar"><strong>{index===0?'Entry stage':'Approval stage '+index}</strong>{index>0 && <button className="button subtle push" aria-label={'Remove stage '+stage.label} onClick={() => remove(stage.id)}><Trash2 size={16}/></button>}</div>
        <div className="editor-grid form-stack"><FieldLabel label="Stage name"><input value={stage.label} onChange={e => update({...stage,label:e.target.value})}/></FieldLabel><FieldLabel label="Assigned role"><select value={stage.role} onChange={e => update({...stage,role:e.target.value as Stage['role']})} disabled={index===0}>{reviewRoles.map(role => <option key={role}>{role}</option>)}</select></FieldLabel><FieldLabel label="Default route">{stageSelect(stage.next,id => update({...stage,next:id||undefined}),'Finish as approved')}</FieldLabel></div>
        <label className="inline"><input type="checkbox" checked={stage.allowReject} onChange={e => update({...stage,allowReject:e.target.checked})}/> Allow rejection at this stage</label>
        <div className="editor-grid"><FieldLabel label="Escalate after (hours)"><input type="number" min={1} value={stage.escalationHours??''} onChange={e => update({...stage,escalationHours:e.target.value?e.target.valueAsNumber:undefined})}/></FieldLabel><FieldLabel label="Escalation role"><select value={stage.escalationRole??''} onChange={e => update({...stage,escalationRole:(e.target.value||undefined) as Stage['role']|undefined})}><option value="">No escalation</option>{reviewRoles.map(role => <option key={role}>{role}</option>)}</select></FieldLabel></div>
        {!!stage.routes.length && <h3>Conditional routes</h3>}
        {stage.routes.map((route,i) => <fieldset key={i}><RuleInput rule={route.when} fields={fields} change={when => update({...stage,routes:stage.routes.map((item,j) => j===i?{...item,when}:item)})} remove={() => update({...stage,routes:stage.routes.filter((_,j) => j!==i)})}/>
          <FieldLabel label="Route to stage">{stageSelect(route.next,next => update({...stage,routes:stage.routes.map((item,j) => j===i?{...item,next}:item)}),'Choose a stage')}</FieldLabel></fieldset>)}
        <button className="button subtle" disabled={!options.length} onClick={() => update({...stage,routes:[...stage.routes,{when:defaultRule(fields),next:options[0].id}]})}><Plus size={15}/> Conditional route</button>
      </article>
    })}
    <button className="button secondary" onClick={() => change([...stages,{id:stageId(),label:'New approval stage',role:'Reviewer',routes:[],allowReject:true}])}><Plus size={16}/> Add stage</button>
  </div>
}
export function ProductsPage() {
  const {data,error}=useApi<Product[]>('/products')
  return <><Header title="Insurance products" subtitle="Manage products, claim form drafts, and approval workflows." action={<Link to="/products/new" className="button primary"><Plus size={16}/> Add product</Link>}/><Message>{error}</Message><section className="card flush">
    {data?.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Insurance type</th><th>Published version</th><th>Configuration</th></tr></thead><tbody>{data.map(product => <tr key={product._id}><td><Link className="strong" to={'/products/'+product._id}>{product.name}</Link><small>{product.description}</small></td><td>{product.type}</td><td><Status>{product.sequence ? 'v'+product.sequence : 'Draft'}</Status></td><td><Link className="button subtle" to={'/products/'+product._id}>Edit draft</Link></td></tr>)}</tbody></table></div> : <Empty>{data ? 'Add a product to get started.' : 'Loading products…'}</Empty>}
  </section></>
}
export function ProductPage() {
  const {id}=useParams()
  const {data,error}=useApi<Product[]>('/products')
  if(id==='new') return <Editor key="new"/>
  if(error) return <Message>{error}</Message>
  if(!data) return <Empty>Loading configuration…</Empty>
  const product=data.find(item=>item._id===id)
  return product ? <Editor key={id} product={product}/> : <Empty>Product not found.</Empty>
}
function VersionHistory({ id, revision }: {id:string;revision:number}) {
  const {data,error}=useApi<Array<{_id:string;number:number;createdAt:string}>>('/products/'+id+'/versions?ref='+revision)
  return <><Message>{error}</Message><div className="toolbar">{data?.map(item => <Status key={item._id}>{'v'+item.number}</Status>)}{data && !data.length && <p>No published releases.</p>}</div></>
}
function Editor({ product }: {product?:Product}) {
  const [name,setName]=useState(product?.name??'')
  const [type,setType]=useState(product?.type??'')
  const [description,setDescription]=useState(product?.description??'')
  const [draft,setDraft]=useState<Configuration>(product?.draft??initialDraft)
  const [version,setVersion]=useState(product?.sequence??0)
  const [tab,setTab]=useState('Product rules')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const navigate=useNavigate()
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}))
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
      {tab==='Form builder' && <><h2>Form fields</h2><div className="toolbar">{types.map(type => <button className="button subtle" key={type} onClick={() => changeForm([...draft.form.fields,makeField(type)])}><Plus size={14}/>{type}</button>)}</div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}) => {
          if(over && active.id!==over.id) changeForm(arrayMove(draft.form.fields,draft.form.fields.findIndex(field => field.id===active.id),draft.form.fields.findIndex(field => field.id===over.id)))
        }}><SortableContext items={draft.form.fields.map(field => field.id)} strategy={verticalListSortingStrategy}>{draft.form.fields.map(field => <SortableField key={field.id} field={field} remove={() => changeForm(draft.form.fields.filter(item => item.id!==field.id))}><FieldEditor field={field} siblings={draft.form.fields} update={next => changeForm(draft.form.fields.map(item => item.id===field.id?next:item))}/></SortableField>)}</SortableContext></DndContext></>}
      {tab==='Workflow' && <><h2>Approval stages</h2><WorkflowEditor stages={draft.workflow.stages} fields={fields} change={stages => setDraft({...draft,workflow:{stages}})}/></>}
      {tab==='Versions' && <><h2>Published history</h2>{product ? <VersionHistory id={product._id} revision={version}/> : <Empty>Save this product before publishing versions.</Empty>}</>}
    </section>
  </>
}
