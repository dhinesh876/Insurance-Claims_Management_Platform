// Use consistent currency, date, and percentage formats across tables and detail pages.
const money = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', minimumFractionDigits:0, maximumFractionDigits:2 })
export const currency = (value?: number) => value == null ? '—' : money.format(value)
export const date = (value?: string) => value ? new Intl.DateTimeFormat('en-IN', { day:'numeric', month:'short', year:'numeric' }).format(new Date(value)) : '—'
export function percent(value: number, total: number) { return total ? Math.round(value / total * 100) + '%' : '—' }
