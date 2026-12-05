import type { Answers, Configuration, Role, Status } from '../../server/shared/engines'
export interface Viewer { id: string; orgId?: string; name: string; email: string; role: Role }
export interface Product { _id: string; name: string; type: string; description: string; draft?: Configuration; current?: string; sequence: number }
export interface Release { _id: string; number: number; config: Configuration; insuranceType: string }
export interface Evidence { _id: string; label: string; filename: string; state: 'Pending' | 'Verified' | 'Rejected'; comment?: string }
export interface Event { _id: string; actor: string; at: string; kind: string; detail: string }
export interface Claim {
  _id: string; productId: string; releaseId: string; number: string; productName: string; insuranceType: string;
  amount: number; approvedAmount?: number; status: Status; revision: number; answers: Answers;
  updatedAt: string; dueAt?: string; stageDueAt?: string; stageId?: string; stageLabel?: string; assignedRole?: Role;
  documents: Evidence[]; audit: Event[];
}
export class ApiError extends Error {
  constructor(public status: number, message: string, public details: Record<string,string> = {}) { super(message) }
}
let pendingRefresh: Promise<boolean> | undefined
const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '') + '/api'
function refreshAccess() {
  if (!pendingRefresh) {
    const refresh = async () => (await fetch(apiBase + '/session/refresh', { method: 'POST', credentials: 'include', headers: { 'X-ClaimFlow': '1' } })).ok
    pendingRefresh = Promise.resolve(navigator.locks ? navigator.locks.request('claimflow-refresh', refresh) : refresh())
      .finally(() => { pendingRefresh = undefined })
  }
  return pendingRefresh
}
export async function fetchWithSession(route: string, method = 'GET', data?: unknown) {
  const multipart = data instanceof FormData
  const send = () => fetch(apiBase + route, {
    method, credentials: 'include', headers: { 'X-ClaimFlow': '1', ...(!multipart && data !== undefined && { 'Content-Type': 'application/json' }) },
    body: data === undefined ? undefined : multipart ? data : JSON.stringify(data),
  })
  const response = await send()
  if (response.status === 401 && route !== '/session' && route !== '/signup') {
    if (await refreshAccess()) return send()
    if (route !== '/me') window.dispatchEvent(new Event('claimflow-session-expired'))
  }
  return response
}
export async function api<T>(route: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetchWithSession(route, method, data)
  if (response.status === 204) return undefined as T
  const result = await response.json()
  if (!response.ok) throw new ApiError(response.status, result.error ?? 'Request failed.', result.details)
  return result
}
const money = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', minimumFractionDigits:0, maximumFractionDigits:2 })
export const currency = (value?: number) => value == null ? '—' : money.format(value)
export const date = (value?: string) => value ? new Intl.DateTimeFormat('en-IN', { day:'numeric', month:'short', year:'numeric' }).format(new Date(value)) : '—'
