export type Readiness = 'checking' | 'ready' | 'database' | 'offline'

export async function checkReadiness(signal?: AbortSignal): Promise<Readiness> {
  try {
    const timeout = AbortSignal.timeout(4000)
    const res = await fetch('/api/health/db', {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    const payload = await res.json().catch(() => null)
    if (res.ok && payload?.database === 'connected') return 'ready'
    if (res.status === 503 && payload?.database === 'unavailable') return 'database'
  } catch {
    // Network failure or timeout: sign-in is not yet available.
  }
  return 'offline'
}
