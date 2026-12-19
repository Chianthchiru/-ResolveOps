import { useEffect, useState } from 'react'
import { ArrowLeft, Info, Plus, Sparkles } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { getApiError } from '../services/api'
import api from '../services/api'
import { PriorityBadge, StatusBadge } from '../components/IncidentUi'

const categories = ['Hardware', 'Software', 'Network', 'Security', 'Database', 'Access Management', 'Other']
const levels = ['Low', 'Medium', 'High']
const priorityMatrix = {
  High: { Low: 'P3', Medium: 'P2', High: 'P1' },
  Medium: { Low: 'P4', Medium: 'P3', High: 'P2' },
  Low: { Low: 'P4', Medium: 'P4', High: 'P3' },
}

export default function IncidentCreatePage() {
  const [form, setForm] = useState({ title: '', description: '', category: 'Software', impact: 'Medium', urgency: 'Medium' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [assistant, setAssistant] = useState(null)
  const [duplicates, setDuplicates] = useState([])
  const [knowledgeSuggestions, setKnowledgeSuggestions] = useState([])
  const [knowledgeError, setKnowledgeError] = useState('')
  const [knowledgeLoading, setKnowledgeLoading] = useState(false)
  const [intelligenceError, setIntelligenceError] = useState('')
  const [intelligenceLoading, setIntelligenceLoading] = useState(false)
  const [reviewedDuplicates, setReviewedDuplicates] = useState(false)
  const navigate = useNavigate()
  const previewPriority = priorityMatrix[form.impact][form.urgency]

  useEffect(() => {
    const textLength = form.title.trim().length + form.description.trim().length
    if (textLength < 12) return undefined

    let active = true
    const timer = window.setTimeout(async () => {
      setIntelligenceLoading(true)
      setKnowledgeLoading(true)
      setIntelligenceError('')
      setReviewedDuplicates(false)
      try {
        const payload = { title: form.title, description: form.description }
        const [analysis, duplicateResponse] = await Promise.all([
          api.post('/intelligence/analyze', payload),
          api.post('/intelligence/duplicates', payload),
        ])
        if (!active) return
        setAssistant(analysis.data.data)
        setDuplicates(duplicateResponse.data.data.duplicates)
        api.post('/knowledge/recommendations', payload)
          .then(({ data }) => { if (active) setKnowledgeSuggestions(data.data.articles) })
          .catch((requestError) => { if (active) setKnowledgeError(getApiError(requestError)) })
          .finally(() => { if (active) setKnowledgeLoading(false) })
      } catch (requestError) {
        if (active) {
          setIntelligenceError(getApiError(requestError))
          setKnowledgeError('Incident review could not complete, so published solutions were not checked.')
          setKnowledgeLoading(false)
        }
      } finally {
        if (active) setIntelligenceLoading(false)
      }
    }, 500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [form.title, form.description])

  function update(event) {
    setReviewedDuplicates(false)
    setAssistant(null)
    setDuplicates([])
    setKnowledgeSuggestions([])
    setKnowledgeError('')
    setKnowledgeLoading(false)
    setIntelligenceError('')
    setIntelligenceLoading(false)
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function applyRecommendations() {
    if (!assistant?.recommendations) return
    setForm((current) => ({
      ...current,
      ...Object.fromEntries(['category', 'impact', 'urgency'].filter((field) => assistant.recommendations[field]).map((field) => [field, assistant.recommendations[field]])),
    }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (form.title.trim().length < 3 || form.title.trim().length > 200) {
      setError('Title must be between 3 and 200 characters.')
      return
    }
    if (form.description.trim().length < 1 || form.description.trim().length > 10000) {
      setError('Description must be between 1 and 10,000 characters.')
      return
    }
    if (form.title.trim().length + form.description.trim().length >= 12
      && (intelligenceLoading || intelligenceError || !assistant)) {
      setError(intelligenceError || 'Wait for the incident review to finish before submitting.')
      return
    }
    if (duplicates.length && !reviewedDuplicates) {
      setError('Review the similar incidents before creating a new incident.')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post('/incidents', { ...form, title: form.title.trim(), description: form.description.trim() })
      setSuccess(`Incident ${data.data.incident.incidentId} created successfully.`)
      navigate(`/incidents/${data.data.incident._id}`, { replace: true, state: { created: true, notice: `Incident ${data.data.incident.incidentId} created successfully.` } })
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="create-page">
      <div className="page-heading">
        <div><Link className="back-link" to="/incidents"><ArrowLeft size={16} />Back to incidents</Link><h2>Report an incident</h2><p>Share the details so the right team can get to work.</p></div>
      </div>
      <form className="card incident-form-card" onSubmit={submit} noValidate>
        <div className="form-section-title"><span className="form-step">01</span><div><h3>Incident details</h3><p>Describe what happened and where you need help.</p></div></div>
        <label className="field"><span>Incident title <em>Required</em></span><input name="title" value={form.title} onChange={update} placeholder="Briefly summarize the issue" maxLength={200} required /><small>{form.title.length}/200 characters</small></label>
        <label className="field"><span>Description <em>Required</em></span><textarea name="description" value={form.description} onChange={update} placeholder="Include what happened, who is affected, and any steps already tried." rows={6} maxLength={10000} required /><small>{form.description.length}/10,000 characters</small></label>
        <section className="intelligence-panel" id="assistant" tabIndex="-1" aria-live="polite">
          <div className="card-heading"><div><h3><Sparkles size={16} /> Incident Assistant</h3><p>Explainable rule-based guidance; not generative AI or a trained model.</p></div>{intelligenceLoading && <span className="intelligence-loading">Analyzing…</span>}</div>
          {intelligenceError && <p className="form-message form-error" role="alert">{intelligenceError}</p>}
          {assistant && <>
            {!assistant.reliable && <p className="intelligence-clarification">{assistant.clarification}</p>}
            {assistant.reliable && <>
              <div className="intelligence-recommendations">
                {assistant.recommendations.category && <span>Category <strong>{assistant.recommendations.category}</strong></span>}
                {assistant.recommendations.impact && <span>Impact <strong>{assistant.recommendations.impact}</strong></span>}
                {assistant.recommendations.urgency && <span>Urgency <strong>{assistant.recommendations.urgency}</strong></span>}
                {assistant.recommendations.priority && <span>Priority <PriorityBadge value={assistant.recommendations.priority} /></span>}
                {assistant.recommendations.specialization && <span>Suggested team <strong>{assistant.recommendations.specialization}</strong></span>}
              </div>
              <button className="button button-secondary" type="button" onClick={applyRecommendations}>Use supported recommendations</button>
              <div className="intelligence-reasons"><strong>Why</strong><ul>{assistant.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
              {assistant.troubleshooting?.length > 0 && <div className="intelligence-reasons"><strong>Suggested checks</strong><ul>{assistant.troubleshooting.map((step) => <li key={step}>{step}</li>)}</ul></div>}
            </>}
          </>}
          {!assistant && !intelligenceLoading && !intelligenceError && <p className="intelligence-clarification">Add a little more detail to get evidence-based guidance.</p>}
          <div className="duplicate-review">
            <strong>Similar incidents</strong>
            {duplicates.length === 0 && !intelligenceLoading && <p>No likely duplicates found in the incidents you can access.</p>}
            {duplicates.map((item) => <article key={item._id} className="duplicate-row">
              <div><Link to={`/incidents/${item._id}`}>{item.incidentId} · {item.title}</Link><small>{item.category} · {item.assignedEngineer?.name || 'Unassigned'} · {item.similarity}% text similarity</small></div>
              <span><PriorityBadge value={item.priority} /> <StatusBadge value={item.status} /></span>
            </article>)}
            {duplicates.length > 0 && <label className="duplicate-ack"><input type="checkbox" checked={reviewedDuplicates} onChange={(event) => setReviewedDuplicates(event.target.checked)} /> I reviewed these incidents and still need to create a separate incident.</label>}
          </div>
          <div className="duplicate-review">
            <strong>Related published solutions</strong>
            {knowledgeError && <p role="status">Knowledge suggestions are unavailable: {knowledgeError}</p>}
            {!knowledgeError && knowledgeLoading && <p>Searching published articles…</p>}
            {!knowledgeError && knowledgeSuggestions.length === 0 && !knowledgeLoading && !intelligenceLoading && <p>No related published articles found.</p>}
            {knowledgeSuggestions.map((article) => <article className="duplicate-row" key={article._id}>
              <div><Link to="/knowledge">{article.title}</Link><small>{article.category} · {article.similarity}% text similarity</small><span>{article.resolution}</span></div>
            </article>)}
          </div>
        </section>
        <label className="field"><span>Category <em>Required</em></span><select name="category" value={form.category} onChange={update}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
        <div className="form-section-title form-section-spaced"><span className="form-step">02</span><div><h3>Impact and urgency</h3><p>These details help calculate the incident priority.</p></div></div>
        <div className="two-fields">
          <label className="field"><span>Impact <em>Required</em></span><select name="impact" value={form.impact} onChange={update}>{levels.map((level) => <option key={level}>{level}</option>)}</select><small>How many users or services are affected?</small></label>
          <label className="field"><span>Urgency <em>Required</em></span><select name="urgency" value={form.urgency} onChange={update}>{levels.map((level) => <option key={level}>{level}</option>)}</select><small>How quickly does the issue need attention?</small></label>
        </div>
        <div className="priority-preview"><Info size={17} /><span>Priority preview <strong>{previewPriority}</strong><small>Based on the published impact/urgency matrix. The server calculates the authoritative priority.</small></span></div>
        {error && <div className="form-message form-error" role="alert">{error}</div>}
        {success && <div className="form-message form-success" role="status">{success}</div>}
        <div className="form-actions"><Link className="button button-secondary" to="/incidents">Cancel</Link><button className="button button-primary" type="submit" disabled={loading}>{loading ? <><span className="spinner" />Submitting…</> : <><Plus size={17} />Submit incident</>}</button></div>
      </form>
    </div>
  )
}
