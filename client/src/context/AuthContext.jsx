import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { getApiError } from '../services/api'
import AuthContext from './auth-context'

const TOKEN_KEY = 'resolveops_token'
const USER_KEY = 'resolveops_user'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState(localStorage.getItem(TOKEN_KEY) ? 'loading' : 'ready')
  const [error, setError] = useState('')

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setUser(null)
    setStatus('ready')
  }, [])

  const refreshSession = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) {
      setUser(null)
      setStatus('ready')
      return
    }
    setStatus('loading')
    setError('')
    try {
      const { data } = await api.get('/auth/me')
      setUser(data.data.user)
      localStorage.setItem(USER_KEY, JSON.stringify(data.data.user))
      setStatus('ready')
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        logout()
        return
      }
      setError(getApiError(requestError))
      setStatus('error')
    }
  }, [logout])

  const authenticate = useCallback(async (endpoint, credentials) => {
    const { data } = await api.post(`/auth/${endpoint}`, credentials)
    const authenticatedUser = data.data.user
    localStorage.setItem(TOKEN_KEY, data.data.token)
    localStorage.setItem(USER_KEY, JSON.stringify(authenticatedUser))
    setUser(authenticatedUser)
    setStatus('ready')
    return authenticatedUser
  }, [])

  useEffect(() => {
    let active = true
    if (!localStorage.getItem(TOKEN_KEY)) return () => { active = false }
    api.get('/auth/me')
      .then(({ data }) => {
        if (!active) return
        setUser(data.data.user)
        localStorage.setItem(USER_KEY, JSON.stringify(data.data.user))
        setStatus('ready')
      })
      .catch((requestError) => {
        if (!active) return
        if (requestError.response?.status === 401) {
          logout()
          return
        }
        setError(getApiError(requestError))
        setStatus('error')
      })
    return () => { active = false }
  }, [logout])

  useEffect(() => {
    window.addEventListener('resolveops:unauthorized', logout)
    return () => window.removeEventListener('resolveops:unauthorized', logout)
  }, [logout])

  const value = useMemo(() => ({
    user,
    status,
    error,
    login: (credentials) => authenticate('login', credentials),
    register: (credentials) => authenticate('register', credentials),
    logout,
    refreshSession,
  }), [user, status, error, authenticate, logout, refreshSession])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
