export type Filters = { q: string; status: string; type: string; from: string; to: string; sort: string; mine: string }
export const defaults = { q:'',status:'',type:'',from:'',to:'',sort:'recent',mine:'' }
export const queryString = (values: Record<string,string>) => new URLSearchParams(Object.entries(values).filter(([,value]) => value)).toString()
