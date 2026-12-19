import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, Clock3, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState, PriorityBadge, StatusBadge } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'
import { formatDateTime } from '../utils/format'

const riskOrder = ['Breached', 'High Risk', 'Attention Required', 'On Track']

export default function SlaRiskPage() {
  const [incidents, setIncidents] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [calculation, setCalculation] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadRisks = useCallback(async (page = 1) => {
    try {
      const { data } = await api.get('/sla/risks', { params: { page, limit: 100 } })
      setIncidents(data.data.incidents)
      setPagination(data.data.pagination)
      setCalculation(data.data.calculation)
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/sla/risks', { params: { page: 1, limit: 100 } })
      .then(({ data }) => {
        if (!active) return
        setIncidents(data.data.incidents)
        setPagination(data.data.pagination)
        setCalculation(data.data.calculation)
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  if (loading) return <LoadingState label="Assessing active SLA risk…" />
  if (error && incidents.length === 0) return <ErrorState message={error} onRetry={() => { setLoading(true); loadRisks() }} />

  const counts = Object.fromEntries(riskOrder.map((level) => [level, incidents.filter((incident) => incident.risk.level === level).length]))
  const sorted = [...incidents].sort((a, b) => riskOrder.indexOf(a.risk.level) - riskOrder.indexOf(b.risk.level) || new Date(a.slaDeadline) - new Date(b.slaDeadline))

  return (
    <div className="sla-risk-page">
      <div className="page-heading"><div><h2>Proactive SLA monitor</h2><p>Deterministic operational risk indicators from active incidents; not trained predictions.</p></div></div>
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      <section className="risk-summary" aria-label="SLA risk counts on this page">
        {riskOrder.map((level) => <article className={`risk-summary-card risk-${level.toLowerCase().replaceAll(' ', '-')}`} key={level}>
          <span>{level}</span><strong>{counts[level]}</strong>
        </article>)}
      </section>
      <p className="risk-denominator">Showing {incidents.length} of {pagination.total} active incidents; summary counts apply to this page.</p>
      <section className="card risk-list-card">
        <div className="table-heading"><div><h3>Active incidents</h3><span>Resolved and closed incidents are excluded</span></div></div>
        {incidents.length === 0
          ? <EmptyState title="No active incidents" message="Active incidents visible to your account will be monitored here." />
          : <div className="risk-list">{sorted.map((incident) => <article className="risk-row" key={incident._id}>
            <div className="risk-row-main">
              <span className={`risk-level risk-${incident.risk.level.toLowerCase().replaceAll(' ', '-')}`}>
                {incident.risk.level === 'Breached' || incident.risk.level === 'High Risk' ? <ShieldAlert size={14} /> : incident.risk.level === 'Attention Required' ? <AlertTriangle size={14} /> : <Clock3 size={14} />}
                {incident.risk.level}
              </span>
              <Link to={`/incidents/${incident._id}`} className="risk-incident-link"><strong>{incident.incidentId} · {incident.title}</strong><small>{incident.category} · {incident.assignedEngineer?.name || 'Unassigned'}</small></Link>
              <div className="risk-row-badges"><PriorityBadge value={incident.priority} /><StatusBadge value={incident.status} /></div>
            </div>
            <div className="risk-progress" role="img" aria-label={`${incident.risk.consumedPercent}% of SLA duration consumed`}>
              <span style={{ width: `${incident.risk.consumedPercent}%` }} />
            </div>
            <div className="risk-row-details">
              <span>{incident.risk.consumedPercent}% consumed · {incident.risk.score} risk points</span>
              <span>Deadline {formatDateTime(incident.slaDeadline)}</span>
              <ul>{incident.risk.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
              <p><strong>Recommended action:</strong> {incident.risk.action}</p>
              <Link className="text-link" to={`/incidents/${incident._id}`}>Review incident <ArrowRight size={14} /></Link>
            </div>
          </article>)}</div>}
        {pagination.pages > 1 && <div className="pagination">
          <span>Page {pagination.page} of {pagination.pages}</span>
          <div><button className="button button-secondary" disabled={pagination.page <= 1} onClick={() => { setLoading(true); loadRisks(pagination.page - 1) }}>Previous</button><button className="button button-secondary" disabled={pagination.page >= pagination.pages} onClick={() => { setLoading(true); loadRisks(pagination.page + 1) }}>Next</button></div>
        </div>}
      </section>
      <p className="risk-calculation">{calculation}</p>
    </div>
  )
}
