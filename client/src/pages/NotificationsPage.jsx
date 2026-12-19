import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, CheckCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'
import { formatDateTime } from '../utils/format'

const typeLabels = {
  assignment: 'Assignment',
  comment: 'Comment',
  status: 'Status change',
  sla_approaching: 'SLA approaching',
  sla_breached: 'SLA breach',
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [slaCheck, setSlaCheck] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const loadNotifications = useCallback(async () => {
    try {
      const { data } = await api.get('/notifications', { params: { page: 1, limit: 100 } })
      setNotifications(data.data.notifications)
      setUnreadCount(data.data.unreadCount)
      setSlaCheck(data.data.slaCheck)
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/notifications', { params: { page: 1, limit: 100 } })
      .then(({ data }) => {
        if (!active) return
        setNotifications(data.data.notifications)
        setUnreadCount(data.data.unreadCount)
        setSlaCheck(data.data.slaCheck)
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    const timer = window.setInterval(loadNotifications, 60000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [loadNotifications])

  async function markRead(notification) {
    if (notification.readAt) return
    setBusy(notification._id)
    setError('')
    try {
      await api.patch(`/notifications/${notification._id}/read`)
      setNotifications((current) => current.map((item) => item._id === notification._id ? { ...item, readAt: new Date().toISOString() } : item))
      setUnreadCount((current) => Math.max(0, current - 1))
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
    }
  }

  async function markAllRead() {
    setBusy('all')
    setError('')
    try {
      await api.post('/notifications/read-all')
      const readAt = new Date().toISOString()
      setNotifications((current) => current.map((item) => ({ ...item, readAt })))
      setUnreadCount(0)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
    }
  }

  if (loading) return <LoadingState label="Loading notifications…" />
  if (error && notifications.length === 0) return <ErrorState message={error} onRetry={() => { setLoading(true); loadNotifications() }} />

  return (
    <div className="notifications-page">
      <div className="page-heading"><div><h2>Notifications</h2><p>{unreadCount} unread notification{unreadCount === 1 ? '' : 's'} for incidents you can access.</p></div><button className="button button-secondary" disabled={!unreadCount || busy === 'all'} onClick={markAllRead}><CheckCheck size={16} />Mark all as read</button></div>
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      <section className="card notification-list">
        {notifications.length === 0
          ? <EmptyState title="You’re all caught up" message="Assignments, comments, status changes, and SLA notices will appear here." />
          : notifications.map((notification) => <article className={`notification-row${notification.readAt ? ' notification-read' : ' notification-unread'}`} key={notification._id}>
            <span className="notification-icon"><Bell size={17} /></span>
            <div className="notification-content">
              <span className="notification-type">{typeLabels[notification.type] || 'Incident update'}</span>
              <strong>{notification.message}</strong>
              <Link to={`/incidents/${notification.incident._id}`}>{notification.incident.incidentId} · {notification.incident.title}</Link>
              <time>{formatDateTime(notification.createdAt)}</time>
            </div>
            {!notification.readAt && <button className="icon-button" disabled={busy === notification._id} onClick={() => markRead(notification)} aria-label="Mark notification as read"><Check size={17} /></button>}
          </article>)}
      </section>
      <p className="notification-limitation">{slaCheck}</p>
    </div>
  )
}
