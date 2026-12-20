import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import axios from 'axios'
import { message, type Session } from './api'

type User = { id: number; email: string; role: string }
const roles = ['ADMIN', 'MANAGER', 'SALES_REP']

export function Users({ session }: { session: Session }) {
  const api = useMemo(
    () =>
      axios.create({
        baseURL: '/api',
        headers: { Authorization: 'Bearer ' + session.token },
      }),
    [session.token],
  )
  const [users, setUsers] = useState<User[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('SALES_REP')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      setUsers((await api.get<User[]>('/admin/users')).data)
      setError('')
    } catch (cause) {
      setError(message(cause))
    }
  }, [api])
  useEffect(() => {
    void load()
  }, [load])

  async function create(event: FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      await api.post('/auth/users', { email, password, role })
      setEmail('')
      setPassword('')
      setRole('SALES_REP')
      setNotice('User created.')
      await load()
    } catch (cause) {
      setError(message(cause))
    }
  }

  async function update(user: User) {
    setError('')
    setNotice('')
    try {
      await api.patch('/admin/users/' + user.id, { role: user.role })
      setNotice('Role updated.')
      await load()
    } catch (cause) {
      setError(message(cause))
    }
  }

  async function remove(user: User) {
    if (!window.confirm('Remove ' + user.email + '?')) return
    setError('')
    try {
      await api.delete('/admin/users/' + user.id)
      setNotice('User removed.')
      await load()
    } catch (cause) {
      setError(message(cause))
    }
  }

  return (
    <details className="settings">
      <summary>Team access</summary>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <form className="toolbar" onSubmit={create}>
        <label>
          Email
          <input
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Temporary password (12+ characters)
          <input
            required
            minLength={12}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label>
          Role
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            {roles.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button className="primary">Create user</button>
      </form>
      <ul>
        {users.map((user) => (
          <li className="row" key={user.id}>
            <span>{user.email}</span>
            <select
              aria-label={'Role for ' + user.email}
              value={user.role}
              onChange={(event) =>
                setUsers((current) =>
                  current.map((item) =>
                    item.id === user.id
                      ? { ...item, role: event.target.value }
                      : item,
                  ),
                )
              }
            >
              {roles.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <button onClick={() => void update(user)}>Save role</button>
            <button onClick={() => void remove(user)}>Remove</button>
          </li>
        ))}
      </ul>
    </details>
  )
}
