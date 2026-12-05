import { Plus } from 'lucide-react'
import { validateForm, type Answers, type Field } from '../../../server/src/engines'
import { FieldLabel, Message } from '../components/ui/feedback'

/** Render only visible fields, using shared validation for calculations and repeatable groups. */
type Uploader = (label:string,file:File) => Promise<string | undefined>
export function DynamicInputs({ fields, values, change, errors, upload, prefix = '' }: {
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
