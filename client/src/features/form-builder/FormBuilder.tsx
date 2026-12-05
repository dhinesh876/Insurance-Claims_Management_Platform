import type { ReactNode } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react'
import { fieldSchema, type Field } from '../../../../shared'
import { FieldLabel } from '../../components/ui/feedback'
import { defaultRule, RuleInput } from '../rules/RuleInput'
import { configurationId } from '../../utils/configuration-id'

const types = ['text','number','date','dropdown','checkbox','radio','file','group'] as const
export const makeField = (type:Field['type'] = 'text'):Field => fieldSchema.parse({ id:configurationId('f'), label:'New '+type+' field', type, ...(['dropdown','radio'].includes(type) && { options:['Option 1','Option 2'] }), ...(type==='group' && { children:[makeField()] }) })

/** Edit a field including its required conditions, calculations, and repeatable children. */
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
function SortableField({ field, children, remove, moveUp, moveDown }: {
  field:Field; children:ReactNode; remove:()=>void; moveUp?:()=>void; moveDown?:()=>void
}) {
  const sortable = useSortable({id:field.id})
  return <div className="editor-card" ref={sortable.setNodeRef} style={{transform:CSS.Transform.toString(sortable.transform),transition:sortable.transition}}>
    <div className="toolbar">
      <button className="button subtle drag" aria-label={'Reorder '+field.label} {...sortable.attributes} {...sortable.listeners}><GripVertical size={18}/></button>
      <strong>{field.label}</strong><span className="badge">{field.type}</span>
      <div className="sort-controls">
        <button className="button subtle" aria-label={'Move '+field.label+' up'} disabled={!moveUp} onClick={moveUp}><ArrowUp size={16}/></button>
        <button className="button subtle" aria-label={'Move '+field.label+' down'} disabled={!moveDown} onClick={moveDown}><ArrowDown size={16}/></button>
      </div>
      <button className="button subtle push" aria-label={'Remove '+field.label} onClick={remove}><Trash2 size={16}/></button>
    </div>{children}
  </div>
}

/** Reorder form fields with pointer or keyboard sensors. */
export function FormBuilder({ fields, changeForm }: { fields: Field[]; changeForm: (fields: Field[]) => void }) {
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}))
  return <><h2>Form fields</h2><div className="toolbar">{types.map(type => <button className="button subtle" key={type} onClick={() => changeForm([...fields,makeField(type)])}><Plus size={14}/>{type}</button>)}</div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}) => {
          if(over && active.id!==over.id) changeForm(arrayMove(fields,fields.findIndex(field => field.id===active.id),fields.findIndex(field => field.id===over.id)))
        }}><SortableContext items={fields.map(field => field.id)} strategy={verticalListSortingStrategy}>
          {fields.map((field,index) => <SortableField key={field.id} field={field}
            moveUp={index > 0 ? () => changeForm(arrayMove(fields,index,index-1)) : undefined}
            moveDown={index < fields.length-1 ? () => changeForm(arrayMove(fields,index,index+1)) : undefined}
            remove={() => changeForm(fields.filter(item => item.id!==field.id))}>
            <FieldEditor field={field} siblings={fields} update={next => changeForm(fields.map(item => item.id===field.id?next:item))}/>
          </SortableField>)}
        </SortableContext></DndContext></>
}
