import { cloneElement, useId, type ReactElement, type ReactNode } from 'react'

export function Message({ children }: { children?: ReactNode }) { return children ? <div className="message" role="alert">{children}</div> : null }
export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div> }
export function Status({ children }: { children: string }) { return <span className={'badge ' + children.toLowerCase().replaceAll(' ', '-')}>{children}</span> }

/** Connect a visible label to its form control using a stable ID. */
export function FieldLabel({ label, children }: { label: string; children: ReactElement<{id?:string}> }) {
  const generated = useId()
  const id = children.props.id ?? generated
  return <div className="control"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}
