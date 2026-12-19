import { Mail, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../context/useAuth'

export default function ProfilePage() {
  const { user } = useAuth()
  return (
    <section className="profile-page">
      <div className="page-heading">
        <div><h2>Account profile</h2><p>Your account details and access level.</p></div>
      </div>
      <article className="card profile-card">
        <div className="profile-avatar">{user.name?.slice(0, 1).toUpperCase()}</div>
        <div className="profile-identity"><h3>{user.name}</h3><span className="role-pill"><ShieldCheck size={14} />{user.role}</span></div>
        <div className="profile-details">
          <div><UserRound size={18} /><span><small>Full name</small><strong>{user.name}</strong></span></div>
          <div><Mail size={18} /><span><small>Email address</small><strong>{user.email}</strong></span></div>
          <div><ShieldCheck size={18} /><span><small>Account role</small><strong>{user.role}</strong></span></div>
        </div>
        <p className="profile-note">Profile changes and role management are handled by your organization administrator.</p>
      </article>
    </section>
  )
}
