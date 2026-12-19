import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, ChevronLeft, ChevronRight, CircleUserRound, FileText, LayoutDashboard,
  BookOpenCheck, Columns3, LogOut, Menu, Plus, ShieldAlert, Sparkles, TicketCheck, UsersRound, X,
} from 'lucide-react'
import Brand from '../components/Brand'
import { useAuth } from '../context/useAuth'
import api from '../services/api'

const pageTitles = {
  '/': 'Dashboard',
  '/incidents': 'My Incidents',
  '/assigned': 'Assigned Incidents',
  '/incidents/new': 'Create incident',
  '/profile': 'My profile',
  '/engineers': 'Engineer workload',
  '/sla-monitor': 'SLA Monitor',
  '/knowledge': 'Knowledge Base',
  '/kanban': 'Kanban Board',
  '/notifications': 'Notifications',
  '/reports': 'Reports',
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationUnavailable, setNotificationUnavailable] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const isEngineer = user.role === 'IT Support Engineer'

  useEffect(() => {
    let active = true
    const poll = async () => {
      try {
        const { data } = await api.get('/notifications', { params: { limit: 1 } })
        if (active) {
          setUnreadCount(data.data.unreadCount)
          setNotificationUnavailable(false)
        }
      } catch {
        if (active) setNotificationUnavailable(true)
      }
    }
    poll()
    const timer = window.setInterval(poll, 60000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  const navigationGroups = [
    { title: 'OPERATIONS', items: [
      { to: '/', label: 'Command Center', icon: LayoutDashboard, end: true },
      { to: '/incidents', label: isEngineer ? 'Assigned Incidents' : user.role === 'Admin' ? 'Incidents' : 'My Incidents', icon: TicketCheck },
      { to: '/incidents/new', label: 'Create Incident', icon: Plus },
      { to: '/kanban', label: 'Kanban Board', icon: Columns3 },
    ] },
    { title: 'INTELLIGENCE', items: [
      { to: '/incidents/new#assistant', label: 'Incident Assistant', icon: Sparkles },
      { to: '/sla-monitor', label: 'SLA Monitor', icon: ShieldAlert },
      { to: '/knowledge', label: 'Knowledge Base', icon: BookOpenCheck },
    ] },
    ...(user.role === 'Admin' ? [{ title: 'ADMINISTRATION', items: [
      { to: '/engineers', label: 'Engineer Workload', icon: UsersRound },
      { to: '/assignments', label: 'Assignment Recommendations', icon: TicketCheck },
      { to: '/reports', label: 'Reports', icon: FileText },
    ] }] : []),
  ]

  const closeMobile = () => setMobileOpen(false)
  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}${mobileOpen ? ' mobile-nav-open' : ''}`}>
      {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={closeMobile} />}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Brand compact={collapsed} />
          <button className="icon-button sidebar-collapse" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <button className="icon-button mobile-close" onClick={closeMobile} aria-label="Close navigation"><X size={20} /></button>
        </div>
        <nav aria-label="Main navigation">
          {navigationGroups.map((group) => <section key={group.title}>
            <div className="nav-section-label">{group.title}</div>
            <div className="side-nav">{group.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} onClick={closeMobile} title={collapsed ? label : undefined}>
                <Icon size={19} /><span>{label}</span>
              </NavLink>
            ))}</div>
          </section>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="nav-section-label">ACCOUNT</div>
          <NavLink to="/notifications" onClick={closeMobile} title={collapsed ? 'Notifications' : undefined}>
            <Bell size={19} /><span>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
          </NavLink>
          <NavLink to="/profile" onClick={closeMobile} title={collapsed ? 'Profile' : undefined}>
            <CircleUserRound size={19} /><span>Profile</span>
          </NavLink>
          <button className="logout-link" onClick={handleLogout} title={collapsed ? 'Sign out' : undefined}>
            <LogOut size={19} /><span>Sign out</span>
          </button>
          <div className="sidebar-user">
            <div className="avatar">{user.name?.slice(0, 1).toUpperCase()}</div>
            <span className="sidebar-user-copy"><strong>{user.name}</strong><small>{user.role}</small></span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={21} /></button>
          <div className="topbar-title">
            <span className="breadcrumb">Workspace <span>/</span> {pageTitles[location.pathname] || (location.pathname.startsWith('/incidents/') ? 'Incident details' : 'ResolveOps')}</span>
            <h1>{pageTitles[location.pathname] || (location.pathname.startsWith('/incidents/') ? 'Incident details' : 'ResolveOps')}</h1>
          </div>
          <Link className={`notification-bell${notificationUnavailable ? ' notification-unavailable' : ''}`} to="/notifications" aria-label={notificationUnavailable ? 'Notifications unavailable' : `Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} title={notificationUnavailable ? 'Notifications unavailable' : 'Notifications'}>
            <Bell size={19} />
            {unreadCount > 0 && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}
          </Link>
          <div className="topbar-user">
            <div className="topbar-user-copy"><strong>{user.name}</strong><small>{user.role}</small></div>
            <div className="avatar avatar-light">{user.name?.slice(0, 1).toUpperCase()}</div>
          </div>
        </header>
        <main className="main-content"><Outlet /></main>
      </div>
    </div>
  )
}
