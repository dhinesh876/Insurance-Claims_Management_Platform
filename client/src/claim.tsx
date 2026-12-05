import { useState, type ChangeEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileText, Plus, Upload } from 'lucide-react'
import { requiredDocuments, ruleContext, validateForm, type Answers, type Field } from '../../server/shared/engines'
import { api, ApiError, currency, date, fetchWithSession, type Claim, type Release, type Viewer } from './api'
import { Empty, FieldLabel, Header, Message, Status, useApi } from './components'

type Uploader = (label:string,file:File) => Promise<string | undefined>
function DynamicInputs({ fields, values, change, errors, upload, prefix = '' }: {
  fields: Field[]; values: Answers; change: (values:Answers)=>void; errors: Record<string,string>; upload: Uploader; prefix?:string
}) {
  const evaluation = validateForm({ fields }, values)
  const set = (id:string,value:unknown) => change({ ...values, [id]:value })
  return <div className="form-stack">{fields.filter(field => evaluation.visible.includes(field.id)).map(field => {
    const id = prefix + field.id
    const label = field.label + (evaluation.required.includes(field.id) ? ' *' : '')
    const input = values[field.id]
    const display = typeof input === 'string' || typeof input === 'number' ? input : ''
    if (field.type === 'group') {
      const items = Array.isArray(input) ? input as Answers[] : []
      return <fieldset key={field.id}><legend>{label}</legend><Message>{errors[id]}</Message>{items.map((row,index) => <section key={index} className="group-row"><div className="toolbar"><strong>{field.label} {index+1}</strong><button className="button subtle" onClick={() => set(field.id,items.filter((_,i) => i!==index))}>Remove</button></div>
        <DynamicInputs fields={field.children.map(child => ({ ...child,children:[] }))} values={row} change={next => set(field.id,items.map((item,i) => i===index?next:item))} prefix={id+'.'+index+'.'} errors={errors} upload={upload}/>
      </section>)}<button className="button secondary" disabled={items.length>=15} onClick={() => set(field.id,[...items,{}])}><Plus size={16}/> Add entry</button></fieldset>
    }
    if (field.type === 'radio' || field.type === 'checkbox') return <fieldset key={field.id}><legend>{label}</legend>
      {field.type === 'radio' ? field.options.map(option => <label className="inline" key={option}><input type="radio" name={id} checked={input===option} onChange={() => set(field.id,option)}/>{option}</label>) :
        <label className="inline"><input type="checkbox" checked={input===true} onChange={e => set(field.id,e.target.checked)}/>{field.label}</label>}
      <Message>{errors[id]}</Message></fieldset>
    return <div key={field.id}><FieldLabel label={label}>
      {field.type === 'dropdown' ? <select value={display} onChange={e => set(field.id,e.target.value)}><option value="">Select an option</option>{field.options.map(option => <option key={option}>{option}</option>)}</select>
        : field.type === 'file' ? <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return
          const uploaded = await upload(field.label,file); if (uploaded) set(field.id,uploaded)
        }}/>
        : <input type={field.type} min={field.min} max={field.max} step={field.type==='number'?'any':undefined} readOnly={Boolean(field.calculation)}
            value={field.calculation ? String(evaluation.answers[field.id] ?? '') : display} onChange={e => set(field.id,field.type==='number' && e.target.value!=='' ? e.target.valueAsNumber : e.target.value)}/>}
      </FieldLabel>{field.type === 'file' && Boolean(input) && <small>Evidence attached</small>}<Message>{errors[id]}</Message></div>
  })}</div>
}

type Detail = { claim:Claim; release:Release; canReview:boolean }
export function ClaimPage({ viewer }: { viewer: Viewer }) {
  const { id } = useParams()
  const route = '/claims/' + id
  const { data,error } = useApi<Detail>(route)
  return data ? <ClaimDetails key={id} initial={data} viewer={viewer} route={route} /> : <><Header title="Claim details"/><Message>{error}</Message>{!error && <Empty>Loading claim…</Empty>}</>
}
function ClaimDetails({ initial, viewer, route }: { initial:Detail; viewer:Viewer; route:string }) {
  const [detail,setDetail] = useState(initial)
  const [answers,setAnswers] = useState<Answers>(initial.claim.answers)
  const [amount,setAmount] = useState(initial.claim.amount || '')
  const [approved,setApproved] = useState<number | ''>('')
  const [comment,setComment] = useState('')
  const [busy,setBusy] = useState(false)
  const [problem,setProblem] = useState('')
  const [notice,setNotice] = useState('')
  const [errors,setErrors] = useState<Record<string,string>>({})
  const { claim,release } = detail
  const editable = viewer.role==='Customer' && (claim.status==='Draft'||claim.status==='Needs information')
  const stage = release.config.workflow.stages.find(item => item.id===claim.stageId)
  const evaluation = validateForm(release.config.form, answers)
  const docs = requiredDocuments(release.config,ruleContext(evaluation.answers,Number(amount),claim.insuranceType))
  const documentLabels = [...new Set([...docs.map(doc => doc.label), ...release.config.form.fields.filter(field => field.type==='file').map(field => field.label), 'Other evidence'])]
  const [evidenceLabel,setEvidenceLabel] = useState(documentLabels[0])
  function rejected(error:unknown) {
    setProblem((error as Error).message)
    if(error instanceof ApiError) setErrors(error.details)
  }
  async function download(id:string, filename:string) {
    try {
      const response = await fetchWithSession(route+'/documents/'+id)
      if (!response.ok) throw new Error('The evidence could not be downloaded.')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href=url
      link.download=filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch(e) { rejected(e) }
  }
  function reset() { setProblem(''); setNotice(''); setErrors({}); setBusy(true) }
  async function refresh() {
    const fresh = await api<Detail>(route); setDetail(fresh); setAnswers(fresh.claim.answers); setAmount(fresh.claim.amount || '')
  }
  async function save(submit:boolean) {
    reset()
    try {
      if (submit && Object.keys(evaluation.errors).length) throw new ApiError(422,'Complete the highlighted fields.',evaluation.errors)
      const updated = await api<Claim>(route,'PUT',{ releaseId:release._id, amount:Number(amount), answers,revision:claim.revision })
      setDetail({ ...detail,claim:updated })
      if (submit) { await api(route+'/action','POST',{ action:'submit',revision:updated.revision }); await refresh(); setNotice('Claim submitted.') }
      else setNotice('Progress saved.')
    } catch(e) { rejected(e) } finally { setBusy(false) }
  }
  async function action(value:string) {
    reset()
    try {
      await api(route+'/action','POST',{ action:value,revision:claim.revision,comment,...(approved!=='' && { approvedAmount:approved }) })
      await refresh(); setComment(''); setNotice('Decision recorded.')
    } catch(e) { rejected(e) } finally { setBusy(false) }
  }
  async function upload(label:string,file:File) {
    reset()
    try {
      const body = new FormData(); body.append('label',label); body.append('revision',String(claim.revision)); body.append('file',file)
      const result = await api<{ claim:Claim;documentId:string }>(route+'/documents','POST',body)
      setDetail({ ...detail,claim:result.claim }); setNotice('Evidence uploaded.'); return result.documentId
    } catch(e) { rejected(e) } finally { setBusy(false) }
  }
  async function verify(id:string,state:string) {
    reset()
    try {
      const updated = await api<Claim>(route+'/documents/'+id,'PATCH',{ state,comment,revision:claim.revision })
      setDetail({ ...detail,claim:updated }); setNotice('Document review saved.')
    } catch(e) { rejected(e) } finally { setBusy(false) }
  }
  async function removeEvidence(id:string) {
    reset()
    try {
      const updated = await api<Claim>(route+'/documents/'+id,'DELETE',{ revision:claim.revision })
      setDetail({ ...detail,claim:updated })
      setAnswers(current => Object.fromEntries(Object.entries(current).filter(([,value]) => value!==id)))
      setNotice('Evidence removed.')
    } catch(e) { rejected(e) } finally { setBusy(false) }
  }
  return <>
    <Link className="back" to="/claims"><ArrowLeft size={16}/> All claims</Link>
    <Header title={claim.number} subtitle={claim.productName+' · Configuration v'+release.number} action={<Status>{claim.status}</Status>}/>
    <Message>{problem}</Message>{notice && <div className="success" role="status">{notice}</div>}
    {claim.status==='Draft' && release._id!==claim.releaseId && <div className="success">A new configuration was published. Review the updated fields and save before submitting.</div>}
    <div className="detail-grid"><div className="form-stack">
    <section className="card form-stack"><h2>Claim information</h2>
      {editable ? <>
        <FieldLabel label={'Requested amount (INR) · limit '+currency(release.config.coverageLimit)}><input type="number" min="0" step=".01" value={amount} onChange={e => setAmount(e.target.value===''?'':e.target.valueAsNumber)}/></FieldLabel>
        <Message>{errors.amount ?? errors.eligibility}</Message>
        <fieldset className="inputs" disabled={busy}><DynamicInputs fields={release.config.form.fields} values={answers} change={setAnswers} errors={errors} upload={upload}/></fieldset>
        <div className="toolbar"><button className="button secondary" disabled={busy} onClick={() => void save(false)}>Save progress</button><button className="button primary" disabled={busy} onClick={() => void save(true)}>Submit claim</button></div>
      </> : <dl className="facts">{release.config.form.fields.filter(field => Object.hasOwn(claim.answers,field.id)).map(field => <div key={field.id}><dt>{field.label}</dt><dd>{field.type==='file' ? claim.documents.find(doc => doc._id===claim.answers[field.id])?.filename ?? 'Evidence' : typeof claim.answers[field.id]==='object' ? <pre>{JSON.stringify(claim.answers[field.id],null,2)}</pre> : typeof claim.answers[field.id]==='boolean' ? claim.answers[field.id]?'Yes':'No' : String(claim.answers[field.id])}</dd></div>)}</dl>}
    </section>
    <section className="card form-stack"><h2>Supporting evidence</h2>
      {docs.length>0 && <div className="requirements">{docs.map(doc => <div key={doc.label}><span>{doc.label}</span><Status>{claim.documents.some(file => file.label===doc.label && file.state!=='Rejected') ? 'Attached' : 'Required'}</Status><Message>{errors['evidence.'+doc.label]}</Message></div>)}</div>}
      {editable && <div className="toolbar">
        <select aria-label="Evidence category" value={evidenceLabel} onChange={e => setEvidenceLabel(e.target.value)}>{documentLabels.map(label => <option key={label}>{label}</option>)}</select>
        <label className="button secondary file-button"><Upload size={16}/> Upload evidence<input type="file" disabled={busy} accept=".pdf,.png,.jpg,.jpeg" onChange={(e:ChangeEvent<HTMLInputElement>) => { const file=e.target.files?.[0]; e.target.value=''; if(file) void upload(documentLabels.includes(evidenceLabel)?evidenceLabel:documentLabels[0],file) }}/></label>
      </div>}
      {!claim.documents.length && <Empty>No documents uploaded.</Empty>}
      <ul className="stack-list">{claim.documents.map(doc => <li key={doc._id}><FileText size={18}/><div className="grow"><strong>{doc.label}</strong><small>{doc.filename}</small>{doc.comment && <small>{doc.comment}</small>}</div><Status>{doc.state}</Status><button aria-label={'Download '+doc.filename} className="button subtle" onClick={() => void download(doc._id,doc.filename)}><Download size={16}/></button>
        {editable && doc.state!=='Verified' && <button className="button subtle" disabled={busy} onClick={() => void removeEvidence(doc._id)}>Remove</button>}
        {detail.canReview && <div className="toolbar"><button className="button secondary" disabled={busy} onClick={() => void verify(doc._id,'Verified')}>Verify</button><button className="button subtle" disabled={busy} onClick={() => void verify(doc._id,'Rejected')}>Reject file</button></div>}</li>)}</ul>
    </section>
    </div><aside className="form-stack">
      <section className="card"><h2>Claim summary</h2><dl className="facts"><div><dt>Stage</dt><dd>{claim.stageLabel ?? 'Draft'}</dd></div><div><dt>Requested</dt><dd>{currency(claim.amount)}</dd></div><div><dt>Approved</dt><dd>{currency(claim.approvedAmount)}</dd></div><div><dt>Deadline</dt><dd>{date(claim.dueAt)}</dd></div></dl></section>
      {(detail.canReview || (viewer.role==='Organization Admin' && claim.status==='Pending' && claim.stageDueAt && new Date(claim.stageDueAt)<new Date())) && <section className="card form-stack"><h2>Review decision</h2>
        <FieldLabel label="Decision or document comments"><textarea rows={3} value={comment} onChange={e => setComment(e.target.value)} maxLength={1000}/></FieldLabel>
        {detail.canReview && <><FieldLabel label="Approved amount (optional for final approval)"><input type="number" min="0" step=".01" value={approved} onChange={e => setApproved(e.target.value===''?'':e.target.valueAsNumber)}/></FieldLabel><div className="toolbar"><button className="button primary" disabled={busy} onClick={() => void action('advance')}>{stage?.next || stage?.routes.length ? 'Forward claim' : 'Approve claim'}</button>
        <button className="button secondary" disabled={busy} onClick={() => void action('request')}>Request information</button>{stage?.allowReject && <button className="button danger" disabled={busy} onClick={() => void action('reject')}>Reject claim</button>}</div></>}
        {viewer.role==='Organization Admin' && stage?.escalationRole && claim.stageDueAt && new Date(claim.stageDueAt)<new Date() && <button className="button secondary" disabled={busy} onClick={() => void action('escalate')}>Escalate stage</button>}
      </section>}
      <section className="card"><h2>Activity</h2><ol className="timeline">{[...claim.audit].reverse().map(event => <li key={event._id}><strong>{event.kind}</strong><small>{date(event.at)} · {event.actor}</small><p>{event.detail}</p></li>)}</ol></section>
    </aside></div>
  </>
}
