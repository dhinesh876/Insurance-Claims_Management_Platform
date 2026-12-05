import { cloneElement, useEffect, useId, useState, type ReactElement, type ReactNode } from 'react'
import { api } from './api'

export function useApi<T>(route: string) {
  const [state, setState] = useState<{ route: string; data?: T; error?: string }>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let current = true
    api<T>(route).then(data => { if (current) setState({ route, data }) }, error => {
      if (current) setState({ route, error: error instanceof Error ? error.message : 'Request failed.' })
    })
    return () => { current = false }
  }, [route, version])
  return { data: state?.route === route ? state.data : undefined, error: state?.route === route ? state.error : undefined, refresh: () => setVersion(value => value + 1) }
}
export function Message({ children }: { children?: ReactNode }) { return children ? <div className="message" role="alert">{children}</div> : null }
export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div> }
export function Status({ children }: { children: string }) { return <span className={'badge ' + children.toLowerCase().replaceAll(' ', '-')}>{children}</span> }
export function Header({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</header>
}
export function FieldLabel({ label, children }: { label: string; children: ReactElement<{id?:string}> }) {
  const generated = useId()
  const id = children.props.id ?? generated
  return <div className="control"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}
export function percent(value: number, total: number) { return total ? Math.round(value / total * 100) + '%' : '—' }

