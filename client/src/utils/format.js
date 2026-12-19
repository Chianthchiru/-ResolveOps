export function formatDate(value, options = {}) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...options }).format(date)
}

export function formatDateTime(value) {
  return formatDate(value, { timeStyle: 'short' })
}
