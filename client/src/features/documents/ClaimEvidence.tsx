import { useState, type ChangeEvent } from 'react'
import { Download, FileText, Upload } from 'lucide-react'
import type { Evidence } from '../../types/api'
import { Empty, Message, Status } from '../../components/ui/feedback'

interface EvidenceProps {
  documents: Evidence[]
  docs: Array<{ label: string }>
  documentLabels: string[]
  errors: Record<string, string>
  editable: boolean
  canReview: boolean
  busy: boolean
  upload: (label: string, file: File) => Promise<string | undefined>
  download: (id: string, filename: string) => Promise<void>
  removeEvidence: (id: string) => Promise<void>
  verify: (id: string, state: string) => Promise<void>
}

/** Show required files and actions permitted by the current claim state. */
export function ClaimEvidence({documents, docs, documentLabels, errors, editable, canReview, busy, upload, download, removeEvidence, verify}: EvidenceProps) {
  const [evidenceLabel, setEvidenceLabel] = useState(documentLabels[0])
  return <section className="card form-stack"><h2>Supporting evidence</h2>
      {docs.length>0 && <div className="requirements">{docs.map(doc => <div key={doc.label}><span>{doc.label}</span><Status>{documents.some(file => file.label===doc.label && file.state!=='Rejected') ? 'Attached' : 'Required'}</Status><Message>{errors['evidence.'+doc.label]}</Message></div>)}</div>}
      {editable && <div className="toolbar">
        <select aria-label="Evidence category" value={evidenceLabel} onChange={e => setEvidenceLabel(e.target.value)}>{documentLabels.map(label => <option key={label}>{label}</option>)}</select>
        <label className="button secondary file-button"><Upload size={16}/> Upload evidence<input type="file" disabled={busy} accept=".pdf,.png,.jpg,.jpeg" onChange={(e:ChangeEvent<HTMLInputElement>) => { const file=e.target.files?.[0]; e.target.value=''; if(file) void upload(documentLabels.includes(evidenceLabel)?evidenceLabel:documentLabels[0],file) }}/></label>
      </div>}
      {!documents.length && <Empty>No documents uploaded.</Empty>}
      <ul className="stack-list">{documents.map(doc => <li key={doc._id}><FileText size={18}/><div className="grow"><strong>{doc.label}</strong><small>{doc.filename}</small>{doc.comment && <small>{doc.comment}</small>}</div><Status>{doc.state}</Status><button aria-label={'Download '+doc.filename} className="button subtle" onClick={() => void download(doc._id,doc.filename)}><Download size={16}/></button>
        {editable && doc.state!=='Verified' && <button className="button subtle" disabled={busy} onClick={() => void removeEvidence(doc._id)}>Remove</button>}
        {canReview && <div className="toolbar"><button className="button secondary" disabled={busy} onClick={() => void verify(doc._id,'Verified')}>Verify</button><button className="button subtle" disabled={busy} onClick={() => void verify(doc._id,'Rejected')}>Reject file</button></div>}</li>)}</ul>
    </section>
}
