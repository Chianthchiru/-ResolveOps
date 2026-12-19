import { useEffect, useState } from 'react'

function getRemaining(deadline) {
  const delta = new Date(deadline).getTime() - Date.now()
  if (!Number.isFinite(delta)) return 'Unavailable'
  if (delta <= 0) return 'Deadline passed'
  const totalMinutes = Math.floor(delta / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  return days > 0 ? `${days}d ${hours}h remaining` : `${hours}h ${minutes}m remaining`
}

export default function SlaCountdown({ deadline }) {
  const [remaining, setRemaining] = useState(() => getRemaining(deadline))

  useEffect(() => {
    const timer = window.setInterval(() => setRemaining(getRemaining(deadline)), 60000)
    return () => window.clearInterval(timer)
  }, [deadline])

  return <span>{remaining}</span>
}
