import { useEffect, useState } from 'react'
import { Activity, AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Clock3, Plus, ShieldCheck, TicketCheck } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import {
  Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { EmptyState, ErrorState, LoadingState } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'
import { formatDateTime } from '../utils/format'

const PRIORITY_COLORS = { P1: '#dc4d59', P2: '#ed8b35', P3: '#e2b33f', P4: '#64748b' }
const STATUS_COLORS = { Open: '#5877df', 'In Progress': '#d49b28', Resolved: '#29976a', Closed: '#64748b' }
const CATEGORY_COLOR = '#5c6fd6'

function getDefaultRange() {
  const end = new Date()
  const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000)
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) }
}

function StatCard({ label, value, icon: Icon, tone, note }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={19} /></div>
      <div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong>{note && <small className="stat-note">{note}</small>}</div>
    </article>
  )
}

function DistributionChart({ title, data, nameKey, colors, emptyMessage }) {
  return (
    <section className="card chart-card">
      <div className="card-heading"><div><h3>{title}</h3><p>Distribution across visible incidents</p></div></div>
      {data.length === 0
        ? <EmptyState title="No incident data" message={emptyMessage} />
        : <div className="chart-body">
          <ResponsiveContainer width="100%" height={235}>
            <PieChart>
              <Pie data={data} dataKey="count" nameKey={nameKey} innerRadius={56} outerRadius={84} paddingAngle={3}>
                {data.map((entry, index) => <Cell key={`${entry[nameKey]}-${index}`} fill={colors[entry[nameKey]] || CATEGORY_COLOR} />)}
              </Pie>
              <Tooltip formatter={(value, name) => [value, name]} />
            </PieChart>
          </ResponsiveContainer>
          <div className="chart-legend">
            {data.map((entry) => (
              <span key={entry[nameKey]}><i style={{ backgroundColor: colors[entry[nameKey]] || CATEGORY_COLOR }} />{entry[nameKey]} <strong>{entry.count}</strong></span>
            ))}
          </div>
        </div>}
    </section>
  )
}

function TrendChart({ data }) {
  return <section className="card chart-card trend-card">
    <div className="card-heading"><div><h3>Incident trend</h3><p>New incidents created per UTC day.</p></div></div>
    {data.length === 0
      ? <EmptyState title="No incidents in this period" message="Try a wider date range to view the trend." />
      : <div className="trend-chart">
        <ResponsiveContainer width="100%" height={245}>
          <LineChart data={data} margin={{ top: 10, right: 12, bottom: 4, left: -18 }}>
            <XAxis dataKey="_id" tick={{ fontSize: 9, fill: '#8995a8' }} tickFormatter={(value) => value.slice(5)} minTickGap={22} />
            <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: '#8995a8' }} />
            <Tooltip labelFormatter={(value) => `UTC ${value}`} />
            <Line type="monotone" dataKey="count" name="Incidents" stroke="#586bd0" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>}
  </section>
}

function durationLabel(value) {
  if (value == null) return '—'
  if (value < 3600000) return `${Math.round(value / 60000)} min`
  return `${(value / 3600000).toFixed(1)} hr`
}

export default function DashboardPage() {
  const location = useLocation()
  const [summary, setSummary] = useState(null)
  const [range, setRange] = useState(getDefaultRange)
  const [appliedRange, setAppliedRange] = useState(getDefaultRange)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.get('/dashboard/summary', { params: appliedRange })
      .then(({ data }) => { if (active) setSummary(data.data) })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [appliedRange])

  function applyRange(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    setAppliedRange({ ...range })
  }

  if (loading && !summary) return <LoadingState label="Loading your command center…" />
  if (error && !summary) return <ErrorState message={error} onRetry={() => { setLoading(true); setAppliedRange({ ...range }) }} />
  if (!summary) return null

  const recent = summary.recentActivity || []
  const compliance = summary.slaComplianceRate == null ? '—' : `${summary.slaComplianceRate}%`
  const complianceNote = summary.slaComplianceDenominator
    ? `${summary.slaComplianceNumerator} / ${summary.slaComplianceDenominator} incidents compliant`
    : 'No incidents in range'
  const highRisk = summary.highRiskIncidents || []

  return (
    <div className="dashboard-page">
      <div className="page-heading">
        <div><h2>IT operations command center</h2><p>Database-derived operational health for incidents visible to your account.</p></div>
        <Link className="button button-primary" to="/incidents/new"><Plus size={17} />Create incident</Link>
      </div>
      {location.state?.notice && <div className="form-message form-success" role="status">{location.state.notice}</div>}
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      <form className="card dashboard-date-filter" onSubmit={applyRange}>
        <div><strong>Reporting period</strong><small>Metrics are calculated within the selected incident creation dates.</small></div>
        <label className="field"><span>From</span><input type="date" value={range.from} max={range.to} onChange={(event) => setRange({ ...range, from: event.target.value })} /></label>
        <label className="field"><span>To</span><input type="date" value={range.to} min={range.from} onChange={(event) => setRange({ ...range, to: event.target.value })} /></label>
        <button className="button button-secondary" disabled={loading}>Apply dates</button>
      </form>
      {loading && <div className="dashboard-refreshing" role="status">Updating metrics…</div>}
      <section className="stats-grid" aria-label="Incident statistics">
        <StatCard label="Total incidents" value={summary.totalIncidents ?? 0} icon={TicketCheck} tone="tone-blue" />
        <StatCard label="Active incidents" value={summary.activeIncidents ?? 0} icon={Activity} tone="tone-indigo" />
        <StatCard label="Critical (P1)" value={summary.criticalIncidents ?? 0} icon={AlertCircle} tone="tone-red" />
        <StatCard label="Resolved" value={summary.resolvedIncidents ?? 0} icon={CheckCircle2} tone="tone-green" />
        <StatCard label="SLA compliance" value={compliance} icon={ShieldCheck} tone="tone-green" note={complianceNote} />
        <StatCard label="Mean time to resolution" value={summary.mttrSampleSize ? durationLabel(summary.meanTimeToResolutionMs) : '—'} icon={Clock3} tone="tone-slate" note={summary.mttrSampleSize ? `${summary.mttrSampleSize} resolved incidents` : 'Insufficient resolved data'} />
        <StatCard label="SLA breaches" value={summary.slaBreaches ?? 0} icon={AlertTriangle} tone="tone-red" />
      </section>
      <section className="charts-grid">
        <DistributionChart title="Priority distribution" data={summary.priorityDistribution || []} nameKey="priority" colors={PRIORITY_COLORS} emptyMessage="New incidents will appear here as they are reported." />
        <DistributionChart title="Status distribution" data={summary.statusDistribution || []} nameKey="status" colors={STATUS_COLORS} emptyMessage="There are no incidents in your view yet." />
        <DistributionChart title="Category distribution" data={summary.categoryDistribution || []} nameKey="category" colors={{}} emptyMessage="Category activity appears when incidents are available." />
        <TrendChart data={summary.trend || []} />
      </section>
      <section className="card activity-card high-risk-card">
        <div className="card-heading"><div><h3>High-risk incidents</h3><p>Highest-risk active incidents from the nearest 200 SLA deadlines.</p></div><Link className="text-link" to="/sla-monitor">Open SLA monitor <ArrowRight size={14} /></Link></div>
        {highRisk.length === 0
          ? <EmptyState title="No high-risk active incidents" message="The current evaluated incident set has no High Risk or Breached classifications." />
          : <div className="activity-list">{highRisk.map((incident) => <div className="activity-row" key={incident._id}>
            <span className={`risk-level risk-${incident.risk.level.toLowerCase().replaceAll(' ', '-')}`}>{incident.risk.level}</span>
            <div className="activity-description"><strong>{incident.incidentId} · {incident.title}</strong><span>{incident.risk.action}</span></div>
            <Link className="text-link" to={`/incidents/${incident._id}`}>Review</Link>
          </div>)}</div>}
      </section>
      {summary.engineerWorkload && <section className="card activity-card">
        <div className="card-heading"><div><h3>Engineer workload</h3><p>{summary.engineerWorkload.activeIncidentTotal} active incidents in the selected range.</p></div><Link className="text-link" to="/engineers">Manage specializations <ArrowRight size={14} /></Link></div>
        {summary.engineerWorkload.engineers.length === 0
          ? <EmptyState title="No assigned workload" message="Unassigned incidents remain visible in the incident and SLA views." />
          : <div className="workload-list">{summary.engineerWorkload.engineers.map((engineer) => <div className="workload-row" key={engineer.engineerId}><strong>{engineer.name}</strong><span>{engineer.active} active</span><span>{engineer.critical} critical</span></div>)}</div>}
      </section>}
      <section className="card activity-card">
        <div className="card-heading">
          <div><h3>Recent activity</h3><p>The latest changes across incidents you can access.</p></div>
          <Link className="text-link" to="/incidents">View incidents <ArrowRight size={15} /></Link>
        </div>
        {recent.length === 0
          ? <EmptyState title="No recent activity" message="Activity appears as incidents are created and updated in this period." />
          : <div className="activity-list">
            {recent.map((item, index) => (
              <div className="activity-row" key={`${item.incidentId}-${item.timestamp}-${index}`}>
                <span className="activity-dot" />
                <div className="activity-description"><strong>{item.details || item.type}</strong><span>{item.actor?.name || 'A team member'} · {item.incidentId} · {item.title}</span></div>
                <time>{formatDateTime(item.timestamp)}</time>
              </div>
            ))}
          </div>}
      </section>
    </div>
  )
}
