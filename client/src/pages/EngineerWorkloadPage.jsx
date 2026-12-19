import { useCallback, useEffect, useState } from 'react'
import { LoaderCircle, Save, UsersRound } from 'lucide-react'
import { ErrorState, LoadingState } from '../components/IncidentUi'
import api, { getApiError } from '../services/api'

const specializations = ['Hardware', 'Endpoint Support', 'Software', 'Applications', 'Network', 'Security', 'Database', 'Access Management', 'Identity and Access']

export default function EngineerWorkloadPage() {
  const [engineers, setEngineers] = useState([])
  const [values, setValues] = useState({})
  const [busy, setBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadEngineers = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/engineers')
      setEngineers(data.data.engineers)
      setValues(Object.fromEntries(data.data.engineers.map((engineer) => [engineer._id, engineer.specializations || []])))
      setError('')
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/admin/engineers')
      .then(({ data }) => {
        if (!active) return
        setEngineers(data.data.engineers)
        setValues(Object.fromEntries(data.data.engineers.map((engineer) => [engineer._id, engineer.specializations || []])))
      })
      .catch((requestError) => { if (active) setError(getApiError(requestError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function toggle(engineerId, specialization) {
    setValues((current) => {
      const existing = current[engineerId] || []
      return {
        ...current,
        [engineerId]: existing.includes(specialization)
          ? existing.filter((value) => value !== specialization)
          : [...existing, specialization],
      }
    })
  }

  async function save(engineer) {
    setBusy(engineer._id)
    setNotice('')
    setError('')
    try {
      const { data } = await api.patch(`/admin/engineers/${engineer._id}/specializations`, { specializations: values[engineer._id] || [] })
      setEngineers((current) => current.map((item) => item._id === engineer._id ? {
        ...data.data.engineer,
        activeWorkload: item.activeWorkload,
        criticalWorkload: item.criticalWorkload,
      } : item))
      setNotice(`Specializations saved for ${engineer.name}.`)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy('')
    }
  }

  if (loading) return <LoadingState label="Loading engineer directory…" />
  if (error && engineers.length === 0) return <ErrorState message={error} onRetry={() => { setLoading(true); loadEngineers() }} />

  return (
    <div>
      <div className="page-heading"><div><h2>Engineer workload and specializations</h2><p>Review current active/critical workload and maintain support areas used in assignment recommendations.</p></div></div>
      {notice && <div className="form-message form-success" role="status">{notice}</div>}
      {error && <div className="form-message form-error" role="alert">{error}</div>}
      {engineers.length === 0
        ? <section className="card empty-state"><UsersRound size={30} /><h3>No engineers available</h3><p>Eligible accounts must have the IT Support Engineer role.</p></section>
        : <div className="engineer-directory">{engineers.map((engineer) => <article className="card engineer-card" key={engineer._id}>
          <div className="card-heading"><div><h3>{engineer.name}</h3><p>{engineer.email} · {engineer.activeWorkload} active · {engineer.criticalWorkload} critical</p></div></div>
          <fieldset className="specialization-options"><legend>Specializations</legend>{specializations.map((specialization) => <label key={specialization}>
            <input type="checkbox" checked={(values[engineer._id] || []).includes(specialization)} onChange={() => toggle(engineer._id, specialization)} />
            {specialization}
          </label>)}</fieldset>
          <button className="button button-primary" type="button" disabled={busy === engineer._id} onClick={() => save(engineer)}>
            {busy === engineer._id ? <><LoaderCircle size={15} className="spin" />Saving…</> : <><Save size={15} />Save specializations</>}
          </button>
        </article>)}</div>}
    </div>
  )
}
