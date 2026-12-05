import { Trash2 } from 'lucide-react'
import type { Condition, Field } from '../../../../server/src/engines'
import { FieldLabel } from '../../components/ui/feedback'

const operators = [['eq','Equals'],['neq','Does not equal'],['gt','Greater than'],['gte','At least'],['lt','Less than'],['lte','At most'],['includes','Contains']] as const
export type Choice = {id:string;label:string;type?:Field['type']}
export const defaultRule = (fields:Choice[]):Condition => ({field:fields[0]?.id ?? '',operator:'eq',value:fields[0]?.type==='number'?0:fields[0]?.type==='checkbox'?true:''})

/** Edit one typed condition for form fields, eligibility, or workflow routing. */
export function RuleInput({ rule, change, fields, remove }: {rule:Condition;change:(rule:Condition)=>void;fields:Choice[];remove?:()=>void}) {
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
