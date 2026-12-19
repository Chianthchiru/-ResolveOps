import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Eye, FilterX, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { EmptyState, ErrorState, LoadingState, PriorityBadge, SlaBadge, StatusBadge } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'
import { formatDate } from '../utils/format'

const categories = ['Hardware', 'Software', 'Network', 'Security', 'Database', 'Access Management', 'Other']
const priorities = ['P1', 'P2', 'P3', 'P4']
const statuses = ['Open', 'In Progress', 'Resolved', 'Closed']
const sortFields = [
  ['createdAt', 'Created'],
  ['updatedAt', 'Updated'],
  ['priority', 'Priority'],
  ['status', 'Status'],
  ['slaDeadline', 'SLA deadline'],
  ['title', 'Title'],
]

function incidentPerson(person) {
  return person?.name || '—'
}

export default function IncidentListPage({ assignedOnly = false }) {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [form, setForm] = useState({
    search: searchParams.get('search') || '',
    status: searchParams.get('status') || '',
    category: searchParams.get('category') || '',
    priority: searchParams.get('priority') || '',
    sort: searchParams.get('sort') || 'createdAt',
    order: searchParams.get('order') || 'desc',
  })
  const [incidents, setIncidents] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadIncidents = useCallback(async () => {
    try {
      const { data } = await api.get('/incidents', { params: Object.fromEntries(searchParams.entries()) })
      setIncidents(data.data.incidents)
      setPagination(data.data.pagination)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [searchParams])

  useEffect(() => {
    let active = true
    api.get('/incidents', { params: Object.fromEntries(searchParams.entries()) })
      .then(({ data }) => {
        if (!active) return
        setIncidents(data.data.incidents)
        setPagination(data.data.pagination)
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [searchParams])

  function applyFilters(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(form)) {
      if (value) next.set(key, value)
    }
    next.set('page', '1')
    next.set('limit', '20')
    setSearchParams(next)
  }

  function resetFilters() {
    setLoading(true)
    setError('')
    setForm({ search: '', status: '', category: '', priority: '', sort: 'createdAt', order: 'desc' })
    setSearchParams({ page: '1', limit: '20' })
  }

  function changePage(page) {
    setLoading(true)
    setError('')
    const next = new URLSearchParams(searchParams)
    next.set('page', String(page))
    setSearchParams(next)
  }

  function toggleSort(sort) {
    setLoading(true)
    setError('')
    const nextOrder = form.sort === sort && form.order === 'asc' ? 'desc' : 'asc'
    setForm((current) => ({ ...current, sort, order: nextOrder }))
    const next = new URLSearchParams(searchParams)
    next.set('sort', sort)
    next.set('order', nextOrder)
    next.set('page', '1')
    setSearchParams(next)
  }

  const sortLabel = (sort) => {
    if (form.sort !== sort) return null
    return form.order === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />
  }
  const heading = assignedOnly || user.role === 'IT Support Engineer'
    ? 'Assigned Incidents'
    : user.role === 'Admin'
      ? 'All Incidents'
      : 'My Incidents'

  return (
    <div className="incidents-page">
      <div className="page-heading">
        <div><h2>{heading}</h2><p>{user.role === 'IT Support Engineer' ? 'Incidents assigned to your engineering queue.' : 'Search and review incidents visible to your account.'}</p></div>
        <Link className="button button-primary" to="/incidents/new">Create incident</Link>
      </div>
      <form className="card filter-panel" onSubmit={applyFilters}>
        <label className="search-field"><span className="sr-only">Search incidents</span><Search size={17} /><input value={form.search} onChange={(event) => setForm({ ...form, search: event.target.value })} placeholder="Search by ID, title or description" /></label>
        <label className="filter-field"><span className="sr-only">Filter by priority</span><select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option value="">All priorities</option>{priorities.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="filter-field"><span className="sr-only">Filter by category</span><select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="">All categories</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="filter-field"><span className="sr-only">Filter by status</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label>
        <button className="button button-primary filter-submit" type="submit"><Search size={16} />Apply</button>
        <button className="button button-quiet reset-filter" type="button" onClick={resetFilters}><FilterX size={16} />Reset</button>
        <label className="sort-field"><span>Sort by</span><select value={form.sort} onChange={(event) => {
          const sort = event.target.value
          setLoading(true)
          setError('')
          setForm((current) => ({ ...current, sort }))
          const next = new URLSearchParams(searchParams)
          next.set('sort', sort)
          next.set('page', '1')
          setSearchParams(next)
        }}>{sortFields.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="icon-button sort-direction" type="button" aria-label={`Sort ${form.order === 'asc' ? 'descending' : 'ascending'}`} onClick={() => toggleSort(form.sort)}>{form.order === 'asc' ? <ArrowUp size={17} /> : <ArrowDown size={17} />}</button>
      </form>
      <section className="card incident-table-card">
        <div className="table-heading"><div><h3>Incidents</h3><span>{pagination.total} total records</span></div></div>
        {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={() => { setLoading(true); setError(''); loadIncidents() }} /> : incidents.length === 0
          ? <EmptyState title="No incidents found" message="Try adjusting your filters, or create an incident to get started." action={<Link className="button button-primary" to="/incidents/new">Create incident</Link>} />
          : <div className="table-scroll"><table className="incident-table">
            <thead><tr>
              <th><button onClick={() => toggleSort('title')}>Incident{sortLabel('title')}</button></th>
              <th>Priority</th><th>Status</th><th>Reporter</th><th>Assignee</th><th>SLA</th>
              <th><button onClick={() => toggleSort('createdAt')}>Created{sortLabel('createdAt')}</button></th><th><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>{incidents.map((incident) => (
              <tr key={incident._id}>
                <td><Link className="incident-title-link" to={`/incidents/${incident._id}`}><strong>{incident.title}</strong><small>{incident.incidentId} · {incident.category}</small></Link></td>
                <td><PriorityBadge value={incident.priority} /></td>
                <td><StatusBadge value={incident.status} /></td>
                <td>{incidentPerson(incident.reporter)}</td>
                <td>{incidentPerson(incident.assignedEngineer)}</td>
                <td><SlaBadge value={incident.slaStatus} /></td>
                <td>{formatDate(incident.createdAt)}</td>
                <td><Link className="icon-button table-action" to={`/incidents/${incident._id}`} aria-label={`View ${incident.incidentId}`}><Eye size={17} /></Link></td>
              </tr>
            ))}</tbody>
          </table></div>}
        {!loading && !error && pagination.pages > 0 && (
          <div className="pagination">
            <span>Page {pagination.page} of {pagination.pages}</span>
            <div><button className="icon-button" disabled={pagination.page <= 1} onClick={() => changePage(pagination.page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><button className="icon-button" disabled={pagination.page >= pagination.pages} onClick={() => changePage(pagination.page + 1)} aria-label="Next page"><ChevronRight size={18} /></button></div>
          </div>
        )}
      </section>
    </div>
  )
}
