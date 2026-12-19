import { useEffect, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { ErrorState, LoadingState } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'

const categories = ['Hardware', 'Software', 'Network', 'Security', 'Database', 'Access Management', 'Other']
const priorities = ['P1', 'P2', 'P3', 'P4']
const statuses = ['Open', 'In Progress', 'Resolved', 'Closed']

function getDefaultRange() {
  const end = new Date()
  const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000)
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), category: '', priority: '', status: '' }
}

function Metric({ label, value, note }) {
  return <article className="stat-card report-metric"><div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong>{note && <small className="stat-note">{note}</small>}</div></article>
}

function Distribution({ title, data, keyName }) {
  return <section className="card report-distribution"><h3>{title}</h3>{data.length ? <div>{data.map((item) => <span key={item[keyName]}><strong>{item[keyName]}</strong><b>{item.count}</b></span>)}</div> : <p>No matching data.</p>}</section>
}

export default function ReportsPage() {
  const [filters, setFilters] = useState(getDefaultRange)
  const [applied, setApplied] = useState(getDefaultRange)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/reports/summary', { params: applied })
      .then(({ data }) => { if (active) setSummary(data.data) })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [applied])

  function applyFilters(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    setApplied({ ...filters })
  }

  async function downloadCsv(path, filename, kind) {
    setExporting(kind)
    setError('')
    try {
      const { data } = await api.get(path, { params: applied, responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setExporting('')
    }
  }

  if (loading && !summary) return <LoadingState label="Preparing operational report…" />
  if (error && !summary) return <ErrorState message={error} onRetry={() => { setLoading(true); setApplied({ ...filters }) }} />

  return (
    <div className="reports-page">
      <div className="page-heading"><div><h2>Operational reports</h2><p>Administrator-only report data and exports from the incidents collection.</p></div><div className="report-export-actions">
        <button className="button button-secondary" type="button" disabled={Boolean(exporting) || !summary} onClick={() => downloadCsv('/reports/summary.csv', 'resolveops-operational-statistics.csv', 'summary')}>{exporting === 'summary' ? 'Preparing…' : <><Download size={16} />Export statistics</>}</button>
        <button className="button button-primary" type="button" disabled={Boolean(exporting) || !summary} onClick={() => downloadCsv('/reports/incidents.csv', 'resolveops-incidents.csv', 'incidents')}>{exporting === 'incidents' ? 'Preparing…' : <><Download size={16} />Export incidents</>}</button>
      </div></div>
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      <form className="card report-filters" onSubmit={applyFilters}>
        <label className="field"><span>From</span><input type="date" value={filters.from} max={filters.to} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></label>
        <label className="field"><span>To</span><input type="date" value={filters.to} min={filters.from} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></label>
        <label className="field"><span>Category</span><select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}><option value="">All categories</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="field"><span>Priority</span><select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">All priorities</option>{priorities.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="field"><span>Status</span><select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label>
        <button className="button button-secondary" disabled={loading}><FileText size={15} />Apply filters</button>
      </form>
      {loading && <div className="dashboard-refreshing" role="status">Updating report…</div>}
      {summary && <>
        <section className="stats-grid report-metrics">
          <Metric label="Incidents" value={summary.total} />
          <Metric label="Active" value={summary.active} />
          <Metric label="Resolved" value={summary.resolved} />
          <Metric label="Critical (P1)" value={summary.critical} />
          <Metric label="SLA compliance" value={summary.slaCompliancePercent == null ? '—' : `${summary.slaCompliancePercent}%`} note={`${summary.slaComplianceNumerator} / ${summary.slaComplianceDenominator}`} />
          <Metric label="Mean time to resolution" value={summary.meanTimeToResolutionMs == null ? '—' : `${(summary.meanTimeToResolutionMs / 3600000).toFixed(1)} hr`} note={summary.meanTimeToResolutionMs == null ? 'Insufficient resolved data' : 'Average elapsed creation to resolvedAt'} />
        </section>
        <p className="report-definition">{summary.slaComplianceDefinition} {summary.mttrDefinition}</p>
        <section className="report-distributions">
          <Distribution title="Priority" data={summary.priorityDistribution} keyName="priority" />
          <Distribution title="Status" data={summary.statusDistribution} keyName="status" />
          <Distribution title="Category" data={summary.categoryDistribution} keyName="category" />
        </section>
      </>}
      <p className="report-export-note">CSV includes up to 5,000 matching incidents; personal emails are omitted, and spreadsheet formula prefixes in user-controlled fields are neutralized.</p>
    </div>
  )
}
