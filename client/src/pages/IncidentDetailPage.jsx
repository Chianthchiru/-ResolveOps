import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Clock3, Pencil, Send, Shield, Trash2, UserRound } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { EmptyState, ErrorState, LoadingState, PriorityBadge, SlaBadge, StatusBadge } from '../components/IncidentUi'
import SlaCountdown from '../components/SlaCountdown'
import api, { getApiError } from '../services/api'
import { formatDateTime } from '../utils/format'

const categories = ['Hardware', 'Software', 'Network', 'Security', 'Database', 'Access Management', 'Other']
const levels = ['Low', 'Medium', 'High']
const statuses = ['Open', 'In Progress', 'Resolved', 'Closed']

function activityLabel(item) {
  const labels = {
    created: 'Incident created',
    assigned: 'Incident assigned',
    status_changed: 'Status updated',
    commented: 'Comment added',
    priority_changed: 'Priority updated',
    resolved: 'Incident resolved',
  }
  return labels[item.type] || item.type
}

export default function IncidentDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [incident, setIncident] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [comment, setComment] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [actionError, setActionError] = useState('')
  const [editForm, setEditForm] = useState({})
  const [nextStatus, setNextStatus] = useState('')
  const [resolutionNotes, setResolutionNotes] = useState('')
  const [statusBusy, setStatusBusy] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [recommendations, setRecommendations] = useState(null)
  const [recommendationBusy, setRecommendationBusy] = useState(false)
  const [assignmentBusy, setAssignmentBusy] = useState('')
  const isAdmin = user.role === 'Admin'
  const isEngineer = user.role === 'IT Support Engineer'

  const loadIncident = useCallback(async () => {
    try {
      const { data } = await api.get(`/incidents/${id}`)
      setIncident(data.data.incident)
      setNextStatus(data.data.incident.status)
      setResolutionNotes(data.data.incident.resolutionNotes || '')
      setEditForm({
        title: data.data.incident.title,
        description: data.data.incident.description,
        category: data.data.incident.category,
        impact: data.data.incident.impact,
        urgency: data.data.incident.urgency,
      })
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    let active = true
    api.get(`/incidents/${id}`)
      .then(({ data }) => {
        if (!active) return
        const record = data.data.incident
        setIncident(record)
        setNextStatus(record.status)
        setResolutionNotes(record.resolutionNotes || '')
        setEditForm({
          title: record.title,
          description: record.description,
          category: record.category,
          impact: record.impact,
          urgency: record.urgency,
        })
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function saveIncident(event) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    setSaving(true)
    try {
      const fields = isAdmin
        ? ['title', 'description', 'category', 'impact', 'urgency']
        : ['title', 'description']
      const changes = Object.fromEntries(fields.filter((key) => editForm[key] !== incident[key]).map((key) => [key, editForm[key]]))
      if (Object.keys(changes).length) await api.patch(`/incidents/${id}`, changes)
      setEditing(false)
      setNotice('Incident details updated.')
      await loadIncident()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function updateStatus(event) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    if (nextStatus === 'Resolved' && !resolutionNotes.trim()) {
      setActionError('Resolution notes are required to resolve an incident.')
      return
    }
    setStatusBusy(true)
    try {
      await api.patch(`/incidents/${id}/status`, { status: nextStatus, ...(resolutionNotes ? { resolutionNotes } : {}) })
      setNotice('Incident status updated.')
      await loadIncident()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setStatusBusy(false)
    }
  }

  async function addComment(event) {
    event.preventDefault()
    setActionError('')
    setNotice('')
    if (!comment.trim()) {
      setActionError('Enter a comment before posting.')
      return
    }
    setCommentBusy(true)
    try {
      await api.post(`/incidents/${id}/comments`, { body: comment.trim() })
      setComment('')
      setNotice('Comment added.')
      await loadIncident()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setCommentBusy(false)
    }
  }

  async function deleteIncident() {
    if (!window.confirm(`Delete ${incident.incidentId}? This action cannot be undone.`)) return
    setDeleteBusy(true)
    setActionError('')
    try {
      await api.delete(`/incidents/${id}`)
      navigate('/incidents', { replace: true, state: { notice: `${incident.incidentId} was deleted.` } })
    } catch (requestError) {
      setActionError(getApiError(requestError))
      setDeleteBusy(false)
    }
  }

  async function loadRecommendations() {
    setRecommendationBusy(true)
    setActionError('')
    try {
      const { data } = await api.get(`/admin/incidents/${id}/assignment-recommendations`)
      setRecommendations(data.data.recommendations)
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setRecommendationBusy(false)
    }
  }

  async function assignEngineer(recommendation) {
    const name = recommendation.engineer.name
    if (!window.confirm(`Assign ${incident.incidentId} to ${name}?`)) return
    setAssignmentBusy(recommendation.engineer._id)
    setActionError('')
    try {
      await api.patch(`/incidents/${id}/assign`, { assignedEngineer: recommendation.engineer._id })
      setNotice(`Incident assigned to ${name}.`)
      await loadIncident()
      await loadRecommendations()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally {
      setAssignmentBusy('')
    }
  }

  if (loading) return <LoadingState label="Loading incident details…" />
  if (error) return <ErrorState message={error} onRetry={() => { setLoading(true); setError(''); loadIncident() }} />
  if (!incident) return null

  const canEdit = isAdmin || isEngineer
  const canChangeStatus = isAdmin || isEngineer
  const events = [...(incident.activity || [])].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))

  return (
    <div className="incident-detail-page">
      <div className="detail-back-row"><Link className="back-link" to="/incidents"><ArrowLeft size={16} />Back to incidents</Link></div>
      <section className="card detail-hero">
        <div className="detail-title-area">
          <div className="detail-eyebrow"><span>{incident.incidentId}</span><span className="detail-divider" />{incident.category}</div>
          {editing
            ? <input className="detail-title-input" aria-label="Incident title" maxLength={200} value={editForm.title} onChange={(event) => setEditForm({ ...editForm, title: event.target.value })} />
            : <h2>{incident.title}</h2>}
          <div className="detail-badges"><PriorityBadge value={incident.priority} /><StatusBadge value={incident.status} /></div>
        </div>
        <div className="detail-actions">
          {canEdit && !editing && <button className="button button-secondary" onClick={() => setEditing(true)}><Pencil size={16} />Edit details</button>}
          {isAdmin && <button className="button button-danger-outline" onClick={deleteIncident} disabled={deleteBusy}><Trash2 size={16} />{deleteBusy ? 'Deleting…' : 'Delete'}</button>}
        </div>
      </section>
      {notice && <div className="form-message form-success" role="status">{notice}</div>}
      {actionError && <div className="form-message form-error" role="alert">{actionError}</div>}
      <div className="detail-grid">
        <div className="detail-main-column">
          <section className="card detail-content-card">
            <div className="card-heading"><div><h3>Description</h3><p>Reported issue and impact context.</p></div></div>
            {editing
              ? <form onSubmit={saveIncident} className="edit-incident-form">
                <label className="field"><span>Description</span><textarea rows={7} maxLength={10000} value={editForm.description} onChange={(event) => setEditForm({ ...editForm, description: event.target.value })} /></label>
                {isAdmin && <div className="two-fields">
                  <label className="field"><span>Category</span><select value={editForm.category} onChange={(event) => setEditForm({ ...editForm, category: event.target.value })}>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label className="field"><span>Impact</span><select value={editForm.impact} onChange={(event) => setEditForm({ ...editForm, impact: event.target.value })}>{levels.map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label className="field"><span>Urgency</span><select value={editForm.urgency} onChange={(event) => setEditForm({ ...editForm, urgency: event.target.value })}>{levels.map((value) => <option key={value}>{value}</option>)}</select></label>
                </div>}
                <div className="form-actions"><button className="button button-secondary" type="button" onClick={() => { setEditing(false); setEditForm({ ...editForm, title: incident.title, description: incident.description, category: incident.category, impact: incident.impact, urgency: incident.urgency }) }}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
              </form>
              : <p className="incident-description">{incident.description}</p>}
          </section>
          {canChangeStatus && (
            <section className="card status-action-card">
              <div className="card-heading"><div><h3>Update status</h3><p>Keep the incident lifecycle current.</p></div></div>
              <form className="status-update-form" onSubmit={updateStatus}>
                <label className="field"><span>Status</span><select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
                {nextStatus === 'Resolved' && <label className="field"><span>Resolution notes <em>Required to resolve</em></span><textarea maxLength={5000} rows={3} value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} placeholder="Describe how the issue was resolved." /></label>}
                <button className="button button-primary" type="submit" disabled={statusBusy || nextStatus === incident.status}>{statusBusy ? 'Updating…' : 'Update status'}</button>
              </form>
            </section>
          )}
          <section className="card comments-card">
            <div className="card-heading"><div><h3>Comments</h3><p>Conversation between incident participants.</p></div><span className="count-pill">{incident.comments?.length || 0}</span></div>
            {incident.comments?.length
              ? <div className="comments-list">{incident.comments.map((item) => (
                <article className="comment-item" key={item._id || `${item.createdAt}-${item.body}`}>
                  <div className="avatar avatar-light">{item.author?.name?.slice(0, 1).toUpperCase() || <UserRound size={15} />}</div>
                  <div className="comment-content"><div><strong>{item.author?.name || 'Team member'}</strong><time>{formatDateTime(item.createdAt)}</time></div><p>{item.body}</p></div>
                </article>
              ))}</div>
              : <EmptyState title="No comments yet" message="Start a conversation about this incident." />}
            <form className="comment-form" onSubmit={addComment}><label className="sr-only" htmlFor="incident-comment">Add a comment</label><textarea id="incident-comment" rows={3} maxLength={5000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Write a comment…" /><button className="button button-primary" disabled={commentBusy || !comment.trim()}>{commentBusy ? 'Posting…' : <><Send size={15} />Post comment</>}</button></form>
          </section>
        </div>
        <aside className="detail-side-column">
          <section className="card sla-card">
            <div className="card-heading"><div><h3>Service level</h3><p>Live status from incident service.</p></div><Shield size={18} /></div>
            <SlaBadge value={incident.slaStatus} />
            <div className="sla-deadline"><span><Clock3 size={16} />Deadline</span><strong>{formatDateTime(incident.slaDeadline)}</strong></div>
            <div className="sla-countdown"><span>Time remaining</span><strong>{incident.status === 'Resolved' || incident.status === 'Closed' ? 'Stopped — resolved' : <SlaCountdown deadline={incident.slaDeadline} />}</strong></div>
          </section>
          <section className="card properties-card">
            <div className="card-heading"><div><h3>Incident details</h3></div></div>
            <dl className="properties-list">
              <div><dt>Category</dt><dd>{incident.category}</dd></div>
              <div><dt>Priority</dt><dd><PriorityBadge value={incident.priority} /></dd></div>
              <div><dt>Impact</dt><dd>{incident.impact}</dd></div>
              <div><dt>Urgency</dt><dd>{incident.urgency}</dd></div>
              <div><dt>Reporter</dt><dd>{incident.reporter?.name || '—'}</dd></div>
              <div><dt>Assigned engineer</dt><dd>{incident.assignedEngineer?.name || 'Unassigned'}</dd></div>
              <div><dt>Created</dt><dd>{formatDateTime(incident.createdAt)}</dd></div>
              <div><dt>Last updated</dt><dd>{formatDateTime(incident.updatedAt)}</dd></div>
              {incident.resolvedAt && <div><dt>Resolved</dt><dd>{formatDateTime(incident.resolvedAt)}</dd></div>}
            </dl>
          </section>
          {isAdmin && <section className="card assignment-recommendations-card">
            <div className="card-heading"><div><h3>Assignment recommendations</h3><p>Review workload and reasons before approving.</p></div></div>
            <button className="button button-secondary" type="button" onClick={loadRecommendations} disabled={recommendationBusy}>
              {recommendationBusy ? 'Calculating…' : recommendations ? 'Refresh recommendations' : 'Get recommendations'}
            </button>
            {recommendations && (recommendations.length
              ? <div className="recommendation-list">{recommendations.map((item) => <article className="recommendation-row" key={item.engineer._id}>
                <div><strong>{item.engineer.name}</strong><span>Score {item.score}/100 · {item.activeWorkload} active · {item.criticalWorkload} critical</span><small>{(item.engineer.specializations || []).join(', ') || 'No specializations listed'}</small><ul>{item.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
                <button className="button button-primary" type="button" disabled={assignmentBusy === item.engineer._id || incident.assignedEngineer?._id === item.engineer._id} onClick={() => assignEngineer(item)}>
                  {assignmentBusy === item.engineer._id ? 'Assigning…' : incident.assignedEngineer?._id === item.engineer._id ? 'Assigned' : 'Approve'}
                </button>
              </article>)}</div>
              : <EmptyState title="No eligible engineers" message="Create or enable an IT Support Engineer account before assigning." />)}
          </section>}
          {incident.resolutionNotes && <section className="card resolution-card"><div className="card-heading"><div><h3>Resolution notes</h3></div></div><p>{incident.resolutionNotes}</p></section>}
          <section className="card timeline-card">
            <div className="card-heading"><div><h3>Activity history</h3><p>Incident timeline</p></div></div>
            {events.length === 0 ? <EmptyState title="No history" /> : <div className="timeline">{events.map((item, index) => (
              <div className="timeline-item" key={`${item.type}-${item.createdAt}-${index}`}><span className="timeline-marker" /><div><strong>{activityLabel(item)}</strong><p>{item.details || '—'}</p><small>{item.actor?.name || 'Team member'} · {formatDateTime(item.createdAt)}</small></div></div>
            ))}</div>}
          </section>
        </aside>
      </div>
    </div>
  )
}
