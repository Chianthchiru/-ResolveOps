import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, LoaderCircle, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState, PriorityBadge } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'

export default function AssignmentRecommendationsPage() {
  const [incidents, setIncidents] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [selectedId, setSelectedId] = useState('')
  const [recommendations, setRecommendations] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadIncidents = useCallback(async (page = 1) => {
    try {
      const { data } = await api.get('/incidents', { params: { page, limit: 100, sort: 'priority', order: 'asc' } })
      const unassigned = data.data.incidents.filter((incident) => !incident.assignedEngineer && ['Open', 'In Progress'].includes(incident.status))
      setIncidents(unassigned)
      setPagination(data.data.pagination)
      setSelectedId((current) => unassigned.some((incident) => incident._id === current) ? current : unassigned[0]?._id || '')
      setRecommendations(null)
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/incidents', { params: { page: 1, limit: 100, sort: 'priority', order: 'asc' } })
      .then(({ data }) => {
        if (!active) return
        const unassigned = data.data.incidents.filter((incident) => !incident.assignedEngineer && ['Open', 'In Progress'].includes(incident.status))
        setIncidents(unassigned)
        setPagination(data.data.pagination)
        setSelectedId(unassigned[0]?._id || '')
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const incident = incidents.find((item) => item._id === selectedId)

  async function getRecommendations() {
    if (!incident) return
    setBusy('recommend')
    setError('')
    setNotice('')
    try {
      const { data } = await api.get(`/admin/incidents/${incident._id}/assignment-recommendations`)
      setRecommendations(data.data.recommendations)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
    }
  }

  async function approve(recommendation) {
    const name = recommendation.engineer.name
    if (!window.confirm(`Assign ${incident.incidentId} to ${name}?`)) return
    setBusy(recommendation.engineer._id)
    setError('')
    setNotice('')
    try {
      await api.patch(`/incidents/${incident._id}/assign`, { assignedEngineer: recommendation.engineer._id })
      setNotice(`${incident.incidentId} assigned to ${name}.`)
      await loadIncidents(pagination.page)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
    }
  }

  if (loading) return <LoadingState label="Loading unassigned incidents…" />
  if (error && incidents.length === 0) return <ErrorState message={error} onRetry={() => { setLoading(true); loadIncidents(pagination.page) }} />

  return (
    <div className="assignment-page">
      <div className="page-heading"><div><h2>Assignment recommendations</h2><p>Review transparent workload and specialization scores; assignments require your approval.</p></div></div>
      {notice && <div className="form-message form-success" role="status">{notice}</div>}
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      {incidents.length === 0
        ? <section className="card"><EmptyState title="No unassigned active incidents" message="New Open or In Progress incidents will appear when they are not assigned." action={<Link className="button button-secondary" to="/incidents">Review all incidents</Link>} /></section>
        : <section className="card assignment-queue-card">
          <label className="field"><span>Unassigned incident</span><select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setRecommendations(null) }}>{incidents.map((item) => <option key={item._id} value={item._id}>{item.incidentId} · {item.title}</option>)}</select></label>
          {incident && <div className="assignment-target">
            <div><PriorityBadge value={incident.priority} /><strong>{incident.category}</strong><span>{incident.status}</span></div>
            <p>{incident.description}</p>
            <Link className="text-link" to={`/incidents/${incident._id}`}>View incident details</Link>
          </div>}
          <button className="button button-primary" disabled={!incident || busy !== ''} onClick={getRecommendations}>
            {busy === 'recommend' ? <><LoaderCircle size={15} className="spin" />Scoring engineers…</> : <><Sparkles size={15} />{recommendations ? 'Refresh recommendations' : 'Get recommendations'}</>}
          </button>
          {recommendations && (recommendations.length
            ? <div className="recommendation-list">{recommendations.map((item) => <article className="recommendation-row" key={item.engineer._id}>
              <div><strong>{item.engineer.name}</strong><span>Score {item.score}/100 · {item.activeWorkload} active · {item.criticalWorkload} critical</span><small>{item.engineer.specializations?.join(', ') || 'No specializations listed'}</small><ul>{item.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
              <button className="button button-primary" disabled={busy !== ''} onClick={() => approve(item)}><CheckCircle2 size={14} />Approve assignment</button>
            </article>)}</div>
            : <EmptyState title="No eligible engineers" message="There are no IT Support Engineer accounts available to assign." />)}
          {pagination.pages > 1 && <div className="pagination"><span>Incident page {pagination.page} of {pagination.pages} · 100 records per page before status filtering</span><div>
            <button className="button button-secondary" disabled={pagination.page <= 1} onClick={() => { setLoading(true); loadIncidents(pagination.page - 1) }}>Previous</button>
            <button className="button button-secondary" disabled={pagination.page >= pagination.pages} onClick={() => { setLoading(true); loadIncidents(pagination.page + 1) }}>Next</button>
          </div></div>}
        </section>}
    </div>
  )
}
