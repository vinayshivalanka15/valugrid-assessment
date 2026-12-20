import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import Login from './Login'
import Explorer from './Explorer'
import type { Session } from './api'
import axios from 'axios'
import './style.css'

function App() {
  const [session, setSessionState] = useState<Session | undefined>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('vg-session') || 'null')
    } catch {
      return undefined
    }
  })
  const setSession = (value: Session | undefined) => {
    if (value) sessionStorage.setItem('vg-session', JSON.stringify(value))
    else sessionStorage.removeItem('vg-session')
    setSessionState(value)
  }
  const logout = async () => {
    if (session)
      await axios
        .post('/api/auth/logout', {}, {
          headers: { Authorization: 'Bearer ' + session.token },
        })
        .catch(() => {})
    setSession(undefined)
  }
  return session ? (
    <Explorer session={session} logout={logout} />
  ) : (
    <Login start={setSession} />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
