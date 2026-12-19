import { ShieldCheck } from 'lucide-react'

export default function Brand({ compact = false }) {
  return (
    <div className={`brand${compact ? ' brand-compact' : ''}`}>
      <span className="brand-mark"><ShieldCheck size={22} strokeWidth={2.2} /></span>
      <span className="brand-copy">
        <strong>ResolveOps</strong>
        {!compact && <small>Intelligent IT Incident and Service Management Platform</small>}
      </span>
    </div>
  )
}
