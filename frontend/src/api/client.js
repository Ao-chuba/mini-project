const API_BASE = import.meta.env.VITE_API_URL || '/api'

export function getStoredToken() {
  return localStorage.getItem('auth_token')
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem('auth_token', token)
  } else {
    localStorage.removeItem('auth_token')
  }
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken()
  const headers = { ...(options.headers || {}) }

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (response.status === 204) {
    return null
  }

  const contentType = response.headers.get('content-type') || ''
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.detail || data.message)) ||
      (typeof data === 'string' && data) ||
      `Request failed with status ${response.status}`
    const error = new Error(Array.isArray(message) ? message.map((m) => m.msg).join(', ') : message)
    error.status = response.status
    throw error
  }

  return data
}

export const authApi = {
  register: (email, password) =>
    apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  login: (email, password) =>
    apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
}

export const profileApi = {
  get: () => apiRequest('/profile'),
  update: (payload) =>
    apiRequest('/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAccount: () =>
    apiRequest('/profile', {
      method: 'DELETE',
    }),
}

export const foodsApi = {
  search: (query = '', limit = 30) => {
    const params = new URLSearchParams({ q: query, limit: String(limit) })
    return apiRequest(`/foods?${params.toString()}`)
  },
}

export const mealsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.start_date) qs.set('start_date', params.start_date)
    if (params.end_date) qs.set('end_date', params.end_date)
    if (params.limit) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest(`/meals${suffix}`)
  },
  create: (payload) =>
    apiRequest('/meals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  remove: (mealId) =>
    apiRequest(`/meals/${mealId}`, {
      method: 'DELETE',
    }),
  recognize: (file) => {
    const formData = new FormData()
    formData.append('file', file)
    return apiRequest('/meals/recognize', {
      method: 'POST',
      body: formData,
    })
  },
}

export const activitiesApi = {
  types: () => apiRequest('/activities/types'),
  list: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.start_date) qs.set('start_date', params.start_date)
    if (params.end_date) qs.set('end_date', params.end_date)
    if (params.limit) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest(`/activities${suffix}`)
  },
  create: (payload) =>
    apiRequest('/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  remove: (activityId) =>
    apiRequest(`/activities/${activityId}`, {
      method: 'DELETE',
    }),
}

export const dashboardApi = {
  get: (range = 'day') => apiRequest(`/dashboard?range=${encodeURIComponent(range)}`),
}
