import { useEffect, useRef, useState, type FormEvent } from 'react'
import axios from 'axios'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import Brand from './Brand'
import { checkReadiness, type Readiness } from './readiness'
import { message, type Session } from './api'
export default function Login({ start }: { start: (s: Session) => void }) {
  const [email, setEmail] = useState('')
  const passwordInput = useRef<HTMLInputElement>(null)
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<Readiness>('checking')
  const [healthRevision, retryHealth] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setHealth('checking')
    void checkReadiness(controller.signal).then(status => {
      if (!controller.signal.aborted) setHealth(status)
    })
    return () => controller.abort()
  }, [healthRevision])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (/^VG_SEED_\w+_PASSWORD$/.test(passwordInput.current?.value.trim() || '')) {
      setError('Enter the password value after the equals sign in your saved .env file.')
      return
    }
    if (health !== 'ready') return
    setError('')
    setBusy(true)
    try {
      start(
        (
          await axios.post(
            '/api/auth/login',
            Object.fromEntries(new FormData(e.currentTarget)),
            { timeout: 12000 },
          )
        ).data,
      )
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined
      if (status === 401 || (status && status < 500)) setError(message(err))
      else {
        const readiness = await checkReadiness()
        setHealth(readiness)
        if (readiness === 'ready') setError(message(err))
      }
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <section className="blueprint">
        <Brand size="large" />
        <h1>
          Every Unit
          <br />
          Has a Value.
        </h1>
        <img src="/tower.svg" alt="" />
        <p>Real Estate Pricing &amp; Sales Intelligence</p>
      </section>
      <section className="entry">
        <form onSubmit={submit} aria-busy={busy}>
          <div>
            <h1>Sign in</h1>
            <p>Access your ValuGrid workspace.</p>
          </div>
          <label>
            Email address
            <input
              name="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setError('') }}
              type="email"
              autoComplete="username"
              required
              placeholder="you@example.com"
            />
          </label>
          <div className="password-field">
            <label htmlFor="login-password">Password</label>
            <span className="relative block">
              <input
                name="password"
                id="login-password"
                ref={passwordInput}
                onChange={() => setError('')}
                type={show ? 'text' : 'password'}
                required
                autoComplete="current-password"
              />
              <button
                className="reveal"
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? 'Hide password' : 'Show password'}
              >
                {show ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </span>
          </div>
          {health !== 'ready' && <div className="service-state" role="status">
            <strong>{health === 'checking' ? 'Checking ValuGrid…' : health === 'database' ? 'Database not ready' : 'ValuGrid server is offline'}</strong>
            {health !== 'checking' && <>
              <p>Run Start-ValuGrid.ps1 from the project folder, then retry.</p>
              <button type="button" onClick={() => { setError(''); retryHealth(n => n + 1) }}>Retry connection</button>
            </>}
          </div>}
          <p className="login-feedback" role="alert">{error}</p>
          <button className="primary w-full" disabled={busy || health !== 'ready'}>
            {busy ? 'Signing in…' : 'Sign in'}
            <ArrowRight size={18} />
          </button>
          <details>
            <summary>Demo accounts</summary>
            <p>Choose an email shortcut, then enter your password.</p>
            {Object.entries({
              Admin: 'vinay@example.com',
              Manager: 'manager@example.com',
              'Rep 1': 'sales1@example.com',
              'Rep 2': 'sales2@example.com',
              'Rep 3': 'sales3@example.com',
            }).map(([role, address]) => (
              <button key={role} type="button" onClick={() => {
                setEmail(address)
                setShow(false)
                setError('')
                if (passwordInput.current) {
                  passwordInput.current.value = ''
                  passwordInput.current.focus()
                }
              }}>{role}</button>
            ))}
          </details>
        </form>
      </section>
    </main>
  )
}
