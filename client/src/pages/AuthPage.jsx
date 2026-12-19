import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import Brand from '../components/Brand'
import { useAuth } from '../context/useAuth'
import { getApiError } from '../services/api'

function validate(mode, form) {
  if (mode === 'register' && (form.name.trim().length < 2 || form.name.trim().length > 100)) {
    return 'Name must be between 2 and 100 characters.'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Enter a valid email address.'
  const bytes = new TextEncoder().encode(form.password).length
  if (mode === 'register' && (form.password.length < 8 || form.password.length > 72 || bytes > 72)) {
    return 'Password must be 8–72 characters and no more than 72 UTF-8 bytes.'
  }
  if (mode === 'login' && (!form.password || form.password.length > 72 || bytes > 72)) {
    return 'Enter a valid password (maximum 72 UTF-8 bytes).'
  }
  if (mode === 'register' && form.password !== form.confirmPassword) return 'Passwords do not match.'
  return ''
}

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register'
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const { login, register } = useAuth()
  const navigate = useNavigate()

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const validationError = validate(mode, form)
    if (validationError) {
      setError(validationError)
      return
    }
    setLoading(true)
    try {
      const credentials = isRegister
        ? { name: form.name.trim(), email: form.email.trim(), password: form.password }
        : { email: form.email.trim(), password: form.password }
      if (isRegister) {
        await register(credentials)
        setSuccess('Your Reporter account is ready. Redirecting to your workspace…')
      } else {
        await login(credentials)
      }
      navigate('/', { replace: true, state: isRegister ? { notice: 'Your Reporter account is ready. Welcome to ResolveOps.' } : null })
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Brand />
        <div className="auth-pitch">
          <span className="eyebrow">INCIDENT MANAGEMENT, REIMAGINED</span>
          <h1>Keep every<br />service moving.</h1>
          <p>One clear view of incidents, service health, and the work that keeps your organization running.</p>
        </div>
        <div className="auth-footer">Built for teams that keep business moving.</div>
      </section>
      <section className="auth-form-panel">
        <div className="auth-mobile-brand"><Brand compact /></div>
        <div className="auth-form-wrap">
          <div className="auth-heading">
            <span className="eyebrow">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</span>
            <h2>{isRegister ? 'Create your account' : 'Sign in to ResolveOps'}</h2>
            <p>{isRegister ? 'Create a Reporter account to submit and track incidents.' : 'Enter your credentials to access your workspace.'}</p>
          </div>
          <form onSubmit={submit} noValidate>
            {isRegister && (
              <label className="field">
                <span>Full name</span>
                <span className="input-wrap"><UserRound size={18} /><input autoComplete="name" name="name" value={form.name} onChange={update} placeholder="Your name" required /></span>
              </label>
            )}
            <label className="field">
              <span>Email address</span>
              <span className="input-wrap"><Mail size={18} /><input autoComplete="email" inputMode="email" name="email" type="email" value={form.email} onChange={update} placeholder="you@company.com" required /></span>
            </label>
            <label className="field">
              <span>Password</span>
              <span className="input-wrap"><LockKeyhole size={18} /><input autoComplete={isRegister ? 'new-password' : 'current-password'} name="password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={update} placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'} required /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>
            </label>
            {isRegister && (
              <label className="field">
                <span>Confirm password</span>
                <span className="input-wrap"><LockKeyhole size={18} /><input autoComplete="new-password" name="confirmPassword" type={showPassword ? 'text' : 'password'} value={form.confirmPassword} onChange={update} placeholder="Re-enter your password" required /></span>
              </label>
            )}
            {error && <div className="form-message form-error" role="alert">{error}</div>}
            {success && <div className="form-message form-success" role="status">{success}</div>}
            <button className="button button-primary auth-submit" type="submit" disabled={loading}>
              {loading ? <><span className="spinner" />{isRegister ? 'Creating account…' : 'Signing in…'}</> : isRegister ? 'Create account' : 'Sign in'}
            </button>
          </form>
          <p className="auth-switch">
            {isRegister ? 'Already have an account?' : 'New to ResolveOps?'}{' '}
            <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link>
          </p>
          {isRegister && <p className="auth-note">New accounts are created with the Reporter role. Access permissions are managed by your administrator.</p>}
        </div>
        <div className="auth-legal">ResolveOps · Intelligent IT Incident and Service Management Platform</div>
      </section>
    </main>
  )
}
