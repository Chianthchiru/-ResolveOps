import { useCallback, useEffect, useState } from 'react'
import { BookOpenCheck, Check, Search, Send } from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '../components/IncidentUi'
import { useAuth } from '../context/useAuth'
import api, { getApiError } from '../services/api'

const categories = ['Hardware', 'Software', 'Network', 'Security', 'Database', 'Access Management', 'Other']
const blankArticle = { title: '', category: '', problemDescription: '', troubleshooting: '', resolution: '', keywords: '', sourceIncident: '' }

export default function KnowledgeBasePage() {
  const { user } = useAuth()
  const [articles, setArticles] = useState([])
  const [resolvedIncidents, setResolvedIncidents] = useState([])
  const [form, setForm] = useState(blankArticle)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyArticle, setBusyArticle] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const canAuthor = ['Admin', 'IT Support Engineer'].includes(user.role)

  const loadArticles = useCallback(async (filters = {}) => {
    try {
      const { data } = await api.get('/knowledge/articles', { params: filters })
      setArticles(data.data.articles)
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/knowledge/articles')
      .then(({ data }) => { if (active) setArticles(data.data.articles) })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    if (canAuthor) {
      api.get('/incidents', { params: { status: 'Resolved', limit: 100 } })
        .then(({ data }) => { if (active) setResolvedIncidents(data.data.incidents) })
        .catch((requestError) => { if (active) setError(getApiError(requestError)) })
    }
    return () => { active = false }
  }, [canAuthor])

  async function createArticle(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const source = resolvedIncidents.find((incident) => incident._id === form.sourceIncident)
    try {
      const { data } = await api.post('/knowledge/articles', {
        ...form,
        category: source?.category || form.category,
        keywords: form.keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean),
      })
      setArticles((current) => [data.data.article, ...current])
      setForm(blankArticle)
      setNotice('Article saved as a draft. It must be submitted for review and approved before publication.')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function updateStatus(article, status) {
    setBusyArticle(article._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/knowledge/articles/${article._id}/status`, { status })
      setArticles((current) => current.map((item) => item._id === article._id ? data.data.article : item))
      setNotice(status === 'Published' ? 'Article published.' : 'Article submitted for review.')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusyArticle('')
    }
  }

  function applySearch(event) {
    event.preventDefault()
    setLoading(true)
    loadArticles({ ...(search.trim() ? { search: search.trim() } : {}), ...(category ? { category } : {}) })
  }

  if (loading) return <LoadingState label="Loading knowledge articles…" />
  if (error && articles.length === 0 && !canAuthor) return <ErrorState message={error} onRetry={() => { setLoading(true); loadArticles() }} />

  return (
    <div className="knowledge-page">
      <div className="page-heading"><div><h2>Knowledge base</h2><p>Reviewed solutions grounded in resolved incidents, with published content visible to the team.</p></div></div>
      {notice && <div className="form-message form-success" role="status">{notice}</div>}
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      {canAuthor && <section className="card knowledge-author-card">
        <div className="card-heading"><div><h3><BookOpenCheck size={17} /> Create an article draft</h3><p>Use a resolved incident, then submit for review. Incident text is not copied automatically.</p></div></div>
        {resolvedIncidents.length === 0
          ? <EmptyState title="No resolved source incidents" message="Only resolved incidents visible to your account can be used as article sources." />
          : <form onSubmit={createArticle} className="knowledge-form">
            <label className="field"><span>Resolved source incident</span><select required value={form.sourceIncident} onChange={(event) => {
              const selected = resolvedIncidents.find((incident) => incident._id === event.target.value)
              setForm((current) => ({ ...current, sourceIncident: event.target.value, category: selected?.category || '' }))
            }}><option value="">Select a resolved incident</option>{resolvedIncidents.map((incident) => <option key={incident._id} value={incident._id}>{incident.incidentId} · {incident.title}</option>)}</select></label>
            <label className="field"><span>Title</span><input required minLength={5} maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
            <label className="field"><span>Category <em>From source incident</em></span><select required disabled={!form.sourceIncident} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="field"><span>Problem description</span><textarea required minLength={10} maxLength={5000} rows={3} value={form.problemDescription} onChange={(event) => setForm({ ...form, problemDescription: event.target.value })} /></label>
            <label className="field"><span>Troubleshooting procedure</span><textarea required minLength={10} maxLength={10000} rows={4} value={form.troubleshooting} onChange={(event) => setForm({ ...form, troubleshooting: event.target.value })} /></label>
            <label className="field"><span>Resolution</span><textarea required minLength={5} maxLength={5000} rows={3} value={form.resolution} onChange={(event) => setForm({ ...form, resolution: event.target.value })} /></label>
            <label className="field"><span>Keywords <em>Comma separated</em></span><input value={form.keywords} onChange={(event) => setForm({ ...form, keywords: event.target.value })} placeholder="VPN, remote access" /></label>
            <p className="knowledge-safety-note">Avoid customer names, email addresses, phone numbers, passwords, tokens, or other confidential data. Automated checks reject common contact/secret patterns; review content before saving.</p>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving draft…' : 'Save draft'}</button>
          </form>}
      </section>}
      <form className="card knowledge-search" onSubmit={applySearch}>
        <label className="search-field"><span className="sr-only">Search published articles</span><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search solutions, procedures, keywords" /></label>
        <label className="filter-field"><span className="sr-only">Filter category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <button className="button button-primary" type="submit">Search</button>
      </form>
      <section className="knowledge-results">
        <div className="card-heading"><div><h3>Articles</h3><p>Published articles plus drafts visible to your role.</p></div></div>
        {articles.length === 0
          ? <EmptyState title="No matching articles" message="Published solutions appear here after an administrator reviews and publishes a draft." />
          : <div className="knowledge-article-list">{articles.map((article) => <article className="card knowledge-article" key={article._id}>
            <div className="knowledge-article-heading"><div><span className={`article-status article-${article.status.toLowerCase().replace(' ', '-')}`}>{article.status}</span><h3>{article.title}</h3><p>{article.category} · Source {article.sourceIncident?.incidentId || 'incident reference'}</p></div></div>
            <div className="knowledge-article-content">
              <div><strong>Problem</strong><p>{article.problemDescription}</p></div>
              <div><strong>Troubleshooting</strong><p>{article.troubleshooting}</p></div>
              <div><strong>Resolution</strong><p>{article.resolution}</p></div>
            </div>
            {article.keywords?.length > 0 && <div className="article-keywords">{article.keywords.map((keyword) => <span key={keyword}>{keyword}</span>)}</div>}
            <div className="article-actions">
              {article.status === 'Draft' && <button className="button button-secondary" disabled={busyArticle === article._id} onClick={() => updateStatus(article, 'In Review')}><Send size={14} />Submit for review</button>}
              {user.role === 'Admin' && article.status === 'In Review' && <button className="button button-primary" disabled={busyArticle === article._id} onClick={() => updateStatus(article, 'Published')}><Check size={14} />Approve and publish</button>}
              {article.status === 'Published' && article.publishedAt && <span className="article-published-date">Published {new Date(article.publishedAt).toLocaleDateString()}</span>}
            </div>
          </article>)}</div>}
      </section>
    </div>
  )
}
