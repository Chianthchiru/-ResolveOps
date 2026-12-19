import { AlertCircle, CheckCircle2, Clock3, Inbox, LoaderCircle, ShieldAlert } from 'lucide-react'

const priorityClasses = { P1: 'priority-p1', P2: 'priority-p2', P3: 'priority-p3', P4: 'priority-p4' }
const statusClasses = {
  Open: 'status-open',
  'In Progress': 'status-progress',
  Resolved: 'status-resolved',
  Closed: 'status-closed',
}
const slaClasses = {
  'Within SLA': 'sla-within',
  'Approaching Deadline': 'sla-approaching',
  Breached: 'sla-breached',
  Resolved: 'sla-resolved',
}

export function PriorityBadge({ value }) {
  return <span className={`badge priority-badge ${priorityClasses[value] || ''}`}>{value}</span>
}

export function StatusBadge({ value }) {
  return <span className={`badge status-badge ${statusClasses[value] || ''}`}>{value}</span>
}

export function SlaBadge({ value }) {
  const Icon = value === 'Breached' ? ShieldAlert : value === 'Approaching Deadline' ? Clock3 : value === 'Resolved' ? CheckCircle2 : CheckCircle2
  return <span className={`badge sla-badge ${slaClasses[value] || ''}`}><Icon size={14} />{value || 'Unknown'}</span>
}

export function LoadingState({ label = 'Loading incidents…' }) {
  return <div className="loading-state" role="status"><LoaderCircle className="spin" size={22} />{label}</div>
}

export function ErrorState({ message, onRetry }) {
  return <div className="empty-state error-state"><AlertCircle size={28} /><h3>We couldn’t load this data</h3><p>{message}</p>{onRetry && <button className="button button-secondary" onClick={onRetry}>Try again</button>}</div>
}

export function EmptyState({ title = 'Nothing here yet', message = 'There are no records to show.', action }) {
  return <div className="empty-state"><Inbox size={30} /><h3>{title}</h3><p>{message}</p>{action}</div>
}
