import type { Viewer } from '../types/api'

/** Attach session cookies, retry once after token refresh, and normalize API errors. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public details: Record<string,string> = {}) { super(message) }
}
let pendingRefresh: Promise<boolean> | undefined
const configuredApi = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
// When opened from a phone on the LAN, a loopback API address points to the phone.
const useSameOrigin = configuredApi && !loopback.has(window.location.hostname) &&
  loopback.has(new URL(configuredApi, window.location.href).hostname)
const apiAddress = useSameOrigin ? '' : configuredApi
const apiBase = apiAddress.endsWith('/api') ? apiAddress : apiAddress + '/api'
async function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request('claimflow-refresh', operation) : operation()
}
// Share one refresh request per tab and serialize it across tabs when Web Locks is available.
function refreshAccess() {
  if (!pendingRefresh) {
    const refresh = async () => (await fetch(apiBase + '/session/refresh', { method: 'POST', credentials: 'include', headers: { 'X-ClaimFlow': '1' } })).ok
    pendingRefresh = withSessionLock(refresh)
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
  if (response.status === 401 && route !== '/session' && route !== '/session/restore') {
    if (await refreshAccess()) return send()
    window.dispatchEvent(new Event('claimflow-session-expired'))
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

/** Bootstrap the workspace without treating a signed-out browser as an API error. */
export function restoreViewer() {
  return withSessionLock(() => api<Viewer | null>('/session/restore', 'POST'))
}
