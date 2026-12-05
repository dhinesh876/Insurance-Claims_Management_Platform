/** Attach session cookies, retry once after token refresh, and normalize API errors. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public details: Record<string,string> = {}) { super(message) }
}
let pendingRefresh: Promise<boolean> | undefined
const configuredApi = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
const apiBase = configuredApi.endsWith('/api') ? configuredApi : configuredApi + '/api'
// Share one refresh request per tab and serialize it across tabs when Web Locks is available.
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
