import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('resolveops_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem('resolveops_token')) {
      window.dispatchEvent(new Event('resolveops:unauthorized'))
    }
    return Promise.reject(error)
  },
)

export function getApiError(error) {
  if (!error.response) return 'Unable to reach ResolveOps. Check your connection and try again.'
  return error.response.data?.message || 'Something went wrong. Please try again.'
}

export default api
