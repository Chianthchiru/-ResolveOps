import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, GripVertical, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState, PriorityBadge, SlaBadge } from '../components/IncidentUi'
import { useAuth } from '../context/useAuth'
import api, { getApiError } from '../services/api'
import { formatDateTime } from '../utils/format'

const statuses = ['Open', 'In Progress', 'Resolved', 'Closed']

export default function KanbanPage() {
  const { user } = useAuth()
  const canChangeStatus = ['Admin', 'IT Support Engineer'].includes(user.role)
  const [incidents, setIncidents] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [dragged, setDragged] = useState('')

  const loadBoard = useCallback(async (page = 1) => {
    try {
      const { data } = await api.get('/incidents', { params: { page, limit: 100, sort: 'updatedAt', order: 'desc' } })
      setIncidents(data.data.incidents)
      setPagination(data.data.pagination)
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/incidents', { params: { page: 1, limit: 100, sort: 'updatedAt', order: 'desc' } })
      .then(({ data }) => {
        if (!active) return
        setIncidents(data.data.incidents)
        setPagination(data.data.pagination)
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function changeStatus(incident, status) {
    if (!canChangeStatus || status === incident.status || busy) return
    let resolutionNotes
    if (status === 'Resolved') {
      resolutionNotes = window.prompt('Add resolution notes before resolving this incident:')
      if (!resolutionNotes?.trim()) {
        if (resolutionNotes !== null) setError('Resolution notes are required to resolve an incident.')
        return
      }
    }
    setBusy(incident._id)
    setError('')
    try {
      await api.patch(`/incidents/${incident._id}/status`, { status, ...(resolutionNotes ? { resolutionNotes: resolutionNotes.trim() } : {}) })
      await loadBoard(pagination.page)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
      setDragged('')
    }
  }

  if (loading) return <LoadingState label="Loading incident board…" />
  if (error && incidents.length === 0) return <ErrorState message={error} onRetry={() => { setLoading(true); loadBoard() }} />

  return (
    <div className="kanban-page">
      <div className="page-heading"><div><h2>Incident board</h2><p>Workflow view of incidents visible to your account.</p></div><Link className="button button-primary" to="/incidents/new">Create incident</Link></div>
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      {!canChangeStatus && <p className="kanban-permission-note">Status changes are available to Admins and assigned engineers.</p>}
      <div className="kanban-columns">
        {statuses.map((status) => {
          const records = incidents.filter((incident) => incident.status === status)
          return <section className="kanban-column" key={status} aria-label={`${status} incidents`}
            onDragOver={(event) => { if (canChangeStatus) event.preventDefault() }}
            onDrop={(event) => {
              event.preventDefault()
              const incident = incidents.find((item) => item._id === dragged)
              if (incident) changeStatus(incident, status)
            }}>
            <header><h3>{status}</h3><span>{records.length}</span></header>
            <div className="kanban-cards">
              {records.length === 0
                ? <EmptyState title={`No ${status.toLowerCase()} incidents`} message="Incidents move here when their status changes." />
                : records.map((incident) => <article className={`kanban-card${busy === incident._id ? ' kanban-card-busy' : ''}`} key={incident._id}
                  draggable={canChangeStatus && busy !== incident._id}
                  onDragStart={() => setDragged(incident._id)}
                  onDragEnd={() => setDragged('')}>
                  <div className="kanban-card-top"><span>{incident.incidentId}</span>{canChangeStatus && <GripVertical size={15} aria-hidden="true" />}</div>
                  <Link to={`/incidents/${incident._id}`} className="kanban-card-title">{incident.title}</Link>
                  <div className="kanban-card-meta"><PriorityBadge value={incident.priority} /><span className="kanban-category">{incident.category}</span></div>
                  <div className="kanban-card-info"><span><UserRound size={13} />{incident.assignedEngineer?.name || 'Unassigned'}</span><span><CalendarClock size={13} />{formatDateTime(incident.slaDeadline)}</span></div>
                  <div className="kanban-card-sla"><SlaBadge value={incident.slaStatus} /></div>
                  {canChangeStatus && <label className="kanban-status-control"><span>Move to</span><select aria-label={`Change ${incident.incidentId} status`} value={incident.status} disabled={busy === incident._id} onChange={(event) => changeStatus(incident, event.target.value)}>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label>}
                </article>)}
            </div>
          </section>
        })}
      </div>
      {pagination.pages > 1 && <div className="pagination kanban-pagination"><span>Showing {incidents.length} of {pagination.total} incidents · Page {pagination.page} of {pagination.pages}</span><div><button className="button button-secondary" disabled={pagination.page <= 1} onClick={() => { setLoading(true); loadBoard(pagination.page - 1) }}>Previous</button><button className="button button-secondary" disabled={pagination.page >= pagination.pages} onClick={() => { setLoading(true); loadBoard(pagination.page + 1) }}>Next</button></div></div>}
    </div>
  )
}
